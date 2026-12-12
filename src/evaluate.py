"""Evaluate solar forecasting models via time split, walk-forward CV, and future forecasts."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

from src.config import CLEAN_DATA_PATH, MODELS_DIR, TARGET_COL
from src.features import build_features
from src.models import (
    MonthlyClimatologyModel,
    ProphetSolarModel,
    SeasonalNaiveModel,
    XGBoostSolarModel,
    train_all_models,
)


def compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    """Compute MAE, RMSE, MAPE (%), and R2 regression metrics."""
    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred)))
    r2 = float(r2_score(y_true, y_pred))

    nonzero = y_true > 1e-6
    mape = float(np.mean(np.abs((y_true[nonzero] - y_pred[nonzero]) / y_true[nonzero])) * 100.0)

    return {
        "MAE": round(mae, 4),
        "RMSE": round(rmse, 4),
        "MAPE (%)": round(mape, 2),
        "R2": round(r2, 4),
    }


def split_train_test(
    df: pd.DataFrame,
    train_end: str = "2022-12-31",
) -> dict[str, pd.DataFrame]:
    """Split DataFrame chronologically: train up to train_end, test strictly after."""
    ordered = df.sort_index()
    cutoff = pd.Timestamp(train_end)
    train_df = ordered.loc[ordered.index <= cutoff].copy()
    test_df = ordered.loc[ordered.index > cutoff].copy()
    return {"train": train_df, "test": test_df}


def evaluate_holdout(
    df_features: pd.DataFrame,
    train_end: str = "2022-12-31",
    models_dir: Path = MODELS_DIR,
) -> pd.DataFrame:
    """Train models up to 2022, evaluate on 2023+, save models, and return metrics table."""
    splits = split_train_test(df_features, train_end=train_end)
    train_df, test_df = splits["train"], splits["test"]
    fitted_models = train_all_models(train_df, models_dir=models_dir)

    y_true = test_df[TARGET_COL].to_numpy(dtype=float)
    rows: list[dict[str, Any]] = []

    for name, model in fitted_models.items():
        pred_df = model.predict(test_df)
        metrics = compute_metrics(y_true, pred_df["prediction"].to_numpy(dtype=float))
        rows.append({"Model": name, "Evaluation": "Holdout (2023+)", **metrics})

    return pd.DataFrame(rows)


def walk_forward_validation(
    df_features: pd.DataFrame,
    start_val_year: int = 2020,
) -> pd.DataFrame:
    """Run expanding-window annual walk-forward validation across all four models."""
    ordered = df_features.sort_index()
    available_years = sorted(ordered.index.year.unique())
    val_years = [y for y in available_years if y >= start_val_year]

    model_factories = {
        "seasonal_naive": SeasonalNaiveModel,
        "monthly_climatology": MonthlyClimatologyModel,
        "prophet": lambda: ProphetSolarModel(interval_width=0.90),
        "xgboost": XGBoostSolarModel,
    }

    collected_true: dict[str, list[np.ndarray]] = {name: [] for name in model_factories}
    collected_pred: dict[str, list[np.ndarray]] = {name: [] for name in model_factories}

    for year in val_years:
        train_fold = ordered[ordered.index.year < year]
        val_fold = ordered[ordered.index.year == year]
        if len(train_fold) < 365 or val_fold.empty:
            continue

        y_val = val_fold[TARGET_COL].to_numpy(dtype=float)
        for name, factory in model_factories.items():
            model = factory().fit(train_fold)
            preds = model.predict(val_fold)["prediction"].to_numpy(dtype=float)
            collected_true[name].append(y_val)
            collected_pred[name].append(preds)

    rows: list[dict[str, Any]] = []
    for name in model_factories:
        y_all = np.concatenate(collected_true[name])
        p_all = np.concatenate(collected_pred[name])
        metrics = compute_metrics(y_all, p_all)
        rows.append({"Model": name, "Evaluation": f"Walk-Forward ({start_val_year}+)", **metrics})

    return pd.DataFrame(rows)


def forecast_next_12_months(df_features: pd.DataFrame) -> pd.DataFrame:
    """Fit Prophet on full history and forecast the next 12 months with a 90% interval."""
    full_prophet = ProphetSolarModel(interval_width=0.90).fit(df_features)
    last_date = pd.to_datetime(df_features.index.max())
    future_dates = pd.date_range(last_date + pd.Timedelta(days=1), periods=370, freq="D")

    daily_fc = full_prophet.predict(pd.DataFrame(index=future_dates))
    daily_fc["month"] = daily_fc.index.to_period("M").astype(str)

    monthly_fc = (
        daily_fc.groupby("month", as_index=False)[["prediction", "lower_90", "upper_90"]]
        .mean()
        .head(12)
        .rename(columns={"prediction": "mean_ghi_kwh_m2"})
    )
    return monthly_fc.round(3)


def forecast_next_7_days(df_features: pd.DataFrame) -> pd.DataFrame:
    """Fit XGBoost and Prophet on full history and forecast the next 7 days."""
    full_xgb = XGBoostSolarModel().fit(df_features)
    full_prophet = ProphetSolarModel(interval_width=0.90).fit(df_features)

    last_date = pd.to_datetime(df_features.index.max())
    future_dates = pd.date_range(last_date + pd.Timedelta(days=1), periods=7, freq="D")
    future_stub = pd.DataFrame(index=future_dates)

    xgb_fc = full_xgb.predict(future_stub)
    prophet_fc = full_prophet.predict(future_stub)

    return pd.DataFrame(
        {
            "date": future_dates.strftime("%Y-%m-%d"),
            "xgboost_ghi": np.round(xgb_fc["prediction"].to_numpy(), 3),
            "prophet_ghi": np.round(prophet_fc["prediction"].to_numpy(), 3),
            "prophet_lower_90": np.round(prophet_fc["lower_90"].to_numpy(), 3),
            "prophet_upper_90": np.round(prophet_fc["upper_90"].to_numpy(), 3),
        }
    )


def main() -> dict[str, pd.DataFrame]:
    """Run holdout + walk-forward evaluation, print comparison table, and return results."""
    clean_df = pd.read_parquet(CLEAN_DATA_PATH)
    feat_df = build_features(clean_df)

    holdout_df = evaluate_holdout(feat_df, train_end="2022-12-31")
    wf_df = walk_forward_validation(feat_df, start_val_year=2020)
    comparison_df = pd.concat([holdout_df, wf_df], ignore_index=True)

    comparison_df.to_csv(MODELS_DIR / "evaluation_results.csv", index=False)
    print("\n=== Model Comparison Table ===")
    print(comparison_df.to_string(index=False))

    fc_12m = forecast_next_12_months(feat_df)
    fc_7d = forecast_next_7_days(feat_df)
    return {"comparison": comparison_df, "next_12_months": fc_12m, "next_7_days": fc_7d}


if __name__ == "__main__":
    main()
