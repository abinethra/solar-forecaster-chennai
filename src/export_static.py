"""Export static 12-month, 7-day, and model evaluation data to frontend/public/forecast.json."""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from src.config import CLEAN_DATA_PATH, MODELS_DIR, PROJECT_ROOT
from src.evaluate import (
    evaluate_holdout,
    forecast_next_7_days,
    forecast_next_12_months,
    walk_forward_validation,
)
from src.features import build_features
from src.models import XGBoostSolarModel

STATIC_EXPORT_PATH: Path = PROJECT_ROOT / "frontend" / "public" / "forecast.json"
MONSOON_MONTHS: set[int] = {10, 11, 12}


def _format_monthly_rows(
    fc_df: pd.DataFrame,
    monthly_temps: dict[int, float],
) -> list[dict[str, Any]]:
    """Convert a 12-month YYYY-MM forecast DataFrame to static JSON entries."""
    rows: list[dict[str, Any]] = []
    for _, row in fc_df.iterrows():
        period = pd.Period(str(row["month"]), freq="M")
        month_num = int(period.month)
        rows.append(
            {
                "month": period.strftime("%b"),
                "days": int(period.days_in_month),
                "temp_c": round(monthly_temps.get(month_num, 30.0), 2),
                "irradiance": round(float(row["mean_ghi_kwh_m2"]), 3),
                "lower": round(float(row["lower_90"]), 3),
                "upper": round(float(row["upper_90"]), 3),
                "is_monsoon": month_num in MONSOON_MONTHS,
            }
        )
    return rows


def _forecast_xgboost_12m(feat_df: pd.DataFrame, holdout_rmse: float) -> pd.DataFrame:
    """Forecast the next 12 months of monthly mean GHI with XGBoost and a 90% band."""
    full_xgb = XGBoostSolarModel().fit(feat_df)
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
    half_width = 1.645 * holdout_rmse / np.sqrt(30.0)
    monthly_fc["lower_90"] = np.clip(monthly_fc["mean_ghi_kwh_m2"] - half_width, 0.0, None)
    monthly_fc["upper_90"] = monthly_fc["mean_ghi_kwh_m2"] + half_width
    return monthly_fc.round(3)


def _format_metrics(df: pd.DataFrame) -> list[dict[str, Any]]:
    """Serialize evaluation DataFrame rows to metric dictionaries."""
    return [
        {
            "name": str(row["Model"]),
            "mae": float(row["MAE"]),
            "rmse": float(row["RMSE"]),
            "mape": float(row["MAPE (%)"]),
            "r2": float(row["R2"]),
        }
        for _, row in df.iterrows()
    ]


def export_static_forecast(
    clean_path: Path = CLEAN_DATA_PATH,
    output_path: Path = STATIC_EXPORT_PATH,
) -> dict[str, Any]:
    """Run the forecasting pipeline and write static JSON for the browser frontend."""
    clean_df = pd.read_parquet(clean_path)
    clean_df.index = pd.to_datetime(clean_df.index)
    feat_df = build_features(clean_df)

    holdout_df = evaluate_holdout(feat_df, train_end="2022-12-31", models_dir=MODELS_DIR)
    wf_df = walk_forward_validation(feat_df, start_val_year=2020)

    monthly_temps = {
        int(m): float(val)
        for m, val in clean_df["T2M"].groupby(clean_df.index.month).mean().items()
    }

    xgb_row = holdout_df[holdout_df["Model"] == "xgboost"]
    xgb_rmse = float(xgb_row["RMSE"].iloc[0]) if not xgb_row.empty else 0.75

    xgb_12m = _format_monthly_rows(_forecast_xgboost_12m(feat_df, xgb_rmse), monthly_temps)
    prophet_12m = _format_monthly_rows(forecast_next_12_months(feat_df), monthly_temps)
    next_7d = forecast_next_7_days(feat_df).to_dict(orient="records")

    payload: dict[str, Any] = {
        "generated_at": date.today().isoformat(),
        "monthly": xgb_12m,
        "forecasts": {
            "xgboost": xgb_12m,
            "prophet": prophet_12m,
        },
        "next_7_days": next_7d,
        "models": {
            "holdout": _format_metrics(holdout_df),
            "walk_forward": _format_metrics(wf_df),
        },
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return payload


def main() -> dict[str, Any]:
    """CLI entry point to generate frontend/public/forecast.json."""
    return export_static_forecast()


if __name__ == "__main__":
    main()
