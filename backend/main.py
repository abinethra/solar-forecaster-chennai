"""FastAPI backend serving Chennai solar forecasts and PV energy estimates."""

from __future__ import annotations

import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal

import numpy as np
import pandas as pd
from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware

PROJECT_ROOT: Path = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.config import CLEAN_DATA_PATH, MODELS_DIR, TARGET_COL
from src.energy import (
    best_months,
    co2_avoided_kg,
    monthly_generation,
    payback_years,
    savings,
)
from src.evaluate import evaluate_holdout, forecast_next_12_months
from src.features import build_features
from src.models import XGBoostSolarModel, load_models

INSTALL_COST_PER_KW_INR: float = 50000.0
MONSOON_MONTH_NUMS: set[int] = {10, 11, 12}


def _build_xgboost_12m_forecast(
    feat_df: pd.DataFrame,
    xgb_model: XGBoostSolarModel,
    holdout_rmse: float,
) -> pd.DataFrame:
    """Forecast the next 12 months of monthly mean GHI with XGBoost and a 90% band."""
    full_xgb = XGBoostSolarModel().fit(feat_df) if xgb_model is None else xgb_model
    last_date = pd.to_datetime(feat_df.index.max())
    future_dates = pd.date_range(last_date + pd.Timedelta(days=1), periods=370, freq="D")

    daily_fc = full_xgb.predict(pd.DataFrame(index=future_dates))
    daily_fc["month"] = daily_fc.index.to_period("M").astype(str)

    monthly_fc = (
        daily_fc.groupby("month", as_index=False)["prediction"]
        .mean()
        .head(12)
        .rename(columns={"prediction": "mean_ghi_kwh_m2"})
    )
    # Approximate 90% monthly interval from daily holdout RMSE (~1.645 * RMSE / sqrt(days))
    half_width = 1.645 * holdout_rmse / np.sqrt(30.0)
    monthly_fc["lower_90"] = np.clip(monthly_fc["mean_ghi_kwh_m2"] - half_width, 0.0, None)
    monthly_fc["upper_90"] = monthly_fc["mean_ghi_kwh_m2"] + half_width
    return monthly_fc.round(3)


def _load_startup_cache() -> dict[str, Any]:
    """Load processed data, trained models, evaluation metrics, and 12m forecasts."""
    clean_df = pd.read_parquet(CLEAN_DATA_PATH)
    clean_df.index = pd.to_datetime(clean_df.index)
    feat_df = build_features(clean_df)

    eval_csv = MODELS_DIR / "evaluation_results.csv"
    if eval_csv.exists() and (MODELS_DIR / "prophet.json").exists() and (MODELS_DIR / "xgboost.joblib").exists():
        eval_df = pd.read_csv(eval_csv)
        holdout_df = eval_df[eval_df["Evaluation"].str.contains("Holdout", na=False)]
        if holdout_df.empty:
            holdout_df = eval_df
        models = load_models(MODELS_DIR)
    else:
        holdout_df = evaluate_holdout(feat_df, train_end="2022-12-31", models_dir=MODELS_DIR)
        models = load_models(MODELS_DIR)

    # Monthly mean ambient temperature climatology (1..12) for PV derating
    monthly_temps = {
        int(m): float(val)
        for m, val in clean_df["T2M"].groupby(clean_df.index.month).mean().items()
    }

    xgb_row = holdout_df[holdout_df["Model"] == "xgboost"]
    xgb_rmse = float(xgb_row["RMSE"].iloc[0]) if not xgb_row.empty else 0.75

    # Refit XGBoost on full history for future 12-month forecast and cache both forecasts
    full_xgb = XGBoostSolarModel().fit(feat_df)
    forecasts: dict[str, pd.DataFrame] = {
        "prophet": forecast_next_12_months(feat_df),
        "xgboost": _build_xgboost_12m_forecast(feat_df, full_xgb, holdout_rmse=xgb_rmse),
    }

    models_summary: list[dict[str, Any]] = [
        {
            "name": str(row["Model"]),
            "mae": float(row["MAE"]),
            "rmse": float(row["RMSE"]),
            "mape": float(row["MAPE (%)"]),
            "r2": float(row["R2"]),
        }
        for _, row in holdout_df.iterrows()
    ]

    return {
        "models": models,
        "forecasts": forecasts,
        "monthly_temps": monthly_temps,
        "models_summary": models_summary,
        "data_end_date": str(feat_df.index.max().date()),
        "historical_mean_ghi": round(float(clean_df[TARGET_COL].mean()), 3),
    }


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Populate in-memory model and forecast cache on application startup."""
    app.state.cache = _load_startup_cache()
    yield
    app.state.cache.clear()


app = FastAPI(
    title="Chennai Solar Potential Forecaster API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, Any]:
    """Return service health and cached model metadata."""
    cache: dict[str, Any] = app.state.cache
    return {
        "status": "ok",
        "cached_models": list(cache["models"].keys()),
        "data_end_date": cache["data_end_date"],
    }


@app.get("/api/forecast")
def get_forecast(
    capacity_kw: float = Query(5.0, gt=0.0, le=500.0),
    efficiency: float = Query(20.0, gt=0.0, le=100.0),
    tilt: float = Query(13.0, ge=0.0, le=90.0),
    losses: float = Query(14.0, ge=0.0, lt=100.0),
    tariff: float = Query(6.5, ge=0.0, le=100.0),
    model: Literal["xgboost", "prophet"] = Query("xgboost"),
) -> dict[str, Any]:
    """Return 12-month solar forecast, PV generation KPIs, and model metrics."""
    cache: dict[str, Any] = app.state.cache
    fc_df: pd.DataFrame = cache["forecasts"][model].copy()
    monthly_temps: dict[int, float] = cache["monthly_temps"]

    # Attach monthly climatological temperatures for PV thermal derating
    periods = pd.PeriodIndex(fc_df["month"], freq="M")
    fc_df["T2M"] = [monthly_temps.get(int(p.month), 30.0) for p in periods]

    eff_fraction = efficiency / 100.0 if efficiency > 1.0 else efficiency
    loss_fraction = losses / 100.0 if losses > 1.0 else losses

    gen_df = monthly_generation(
        fc_df,
        system_params={
            "capacity_kw": capacity_kw,
            "efficiency": eff_fraction,
            "losses": loss_fraction,
            "tilt_deg": tilt,
        },
    )

    monthly_rows: list[dict[str, Any]] = []
    short_month_to_ghi: dict[str, float] = {}
    gen_for_ranking = gen_df.copy()
    short_months: list[str] = []

    for idx, row in fc_df.iterrows():
        period = pd.Period(str(row["month"]), freq="M")
        short_name = period.strftime("%b")
        short_months.append(short_name)

        irr = round(float(row["mean_ghi_kwh_m2"]), 3)
        short_month_to_ghi[short_name] = irr

        monthly_rows.append(
            {
                "month": short_name,
                "irradiance": irr,
                "lower": round(float(row["lower_90"]), 3),
                "upper": round(float(row["upper_90"]), 3),
                "generation_kwh": round(float(gen_df.loc[idx, "monthly_kwh"]), 2),
                "is_monsoon": int(period.month) in MONSOON_MONTH_NUMS,
            }
        )

    gen_for_ranking["month"] = short_months
    ranking = best_months(gen_for_ranking)

    yearly_kwh = round(float(gen_df["monthly_kwh"].sum()), 2)
    install_cost_inr = capacity_kw * INSTALL_COST_PER_KW_INR
    fin = savings(yearly_kwh, tariff_per_kwh=tariff, install_cost=install_cost_inr)
    payback = payback_years(yearly_kwh, tariff_per_kwh=tariff, install_cost=install_cost_inr)
    co2_tonnes = round(co2_avoided_kg(yearly_kwh) / 1000.0, 2)

    best_entry = max(monthly_rows, key=lambda item: item["irradiance"])

    best_months_list = [
        {
            "rank": item["rank"],
            "month": item["month"],
            "irradiance": short_month_to_ghi[item["month"]],
        }
        for item in ranking["ranked_months"]
    ]

    # Order low months chronologically (Jan -> Dec)
    month_order = {m["month"]: i for i, m in enumerate(monthly_rows)}
    low_months_sorted = sorted(ranking["low_months"], key=lambda m: month_order.get(m, 99))

    return {
        "kpis": {
            "yearly_kwh": yearly_kwh,
            "best_month": best_entry["month"],
            "best_month_irradiance": best_entry["irradiance"],
            "yearly_savings_inr": fin["annual_savings"],
            "payback_years": payback,
            "co2_tonnes": co2_tonnes,
        },
        "monthly": monthly_rows,
        "best_months": best_months_list,
        "low_months": low_months_sorted,
        "models": cache["models_summary"],
    }