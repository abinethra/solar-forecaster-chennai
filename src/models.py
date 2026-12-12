"""Solar irradiance forecasting models with fit(), predict(), and disk persistence."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from prophet import Prophet
from prophet.serialize import model_from_json, model_to_json
from xgboost import XGBRegressor

from src.config import MODELS_DIR, TARGET_COL
from src.features import FEATURE_COLS


class SeasonalNaiveModel:
    """Predict daily GHI using the observation from the same date one year prior."""

    def __init__(self) -> None:
        self.history: pd.Series = pd.Series(dtype=float)
        self.fallback_mean: float = 0.0

    def fit(self, train_df: pd.DataFrame) -> SeasonalNaiveModel:
        """Store historical target series indexed by date."""
        series = train_df[TARGET_COL].copy()
        series.index = pd.to_datetime(series.index)
        self.history = series.sort_index()
        self.fallback_mean = float(self.history.mean())
        return self

    def predict(self, df: pd.DataFrame) -> pd.DataFrame:
        """Predict GHI for target dates by stepping back in 1-year increments."""
        target_dates = pd.to_datetime(df.index)
        max_hist_date = self.history.index.max()
        preds: list[float] = []

        for dt in target_dates:
            lookup = dt - pd.DateOffset(years=1)
            while lookup > max_hist_date:
                lookup = lookup - pd.DateOffset(years=1)

            if lookup in self.history.index and pd.notna(self.history.loc[lookup]):
                preds.append(float(self.history.loc[lookup]))
            else:
                same_doy = self.history[
                    (self.history.index.month == dt.month) & (self.history.index.day == dt.day)
                ]
                if not same_doy.empty:
                    preds.append(float(same_doy.iloc[-1]))
                else:
                    preds.append(self.fallback_mean)

        return pd.DataFrame({"prediction": preds}, index=target_dates)


class MonthlyClimatologyModel:
    """Predict daily GHI using the historical training mean for each calendar month."""

    def __init__(self) -> None:
        self.monthly_means: dict[int, float] = {}
        self.fallback_mean: float = 0.0

    def fit(self, train_df: pd.DataFrame) -> MonthlyClimatologyModel:
        """Compute mean target GHI per calendar month (1-12)."""
        dates = pd.to_datetime(train_df.index)
        grouped = train_df[TARGET_COL].groupby(dates.month).mean()
        self.monthly_means = {int(m): float(val) for m, val in grouped.items()}
        self.fallback_mean = float(train_df[TARGET_COL].mean())
        return self

    def predict(self, df: pd.DataFrame) -> pd.DataFrame:
        """Map each date's month to its historical climatology mean."""
        dates = pd.to_datetime(df.index)
        preds = [self.monthly_means.get(int(m), self.fallback_mean) for m in dates.month]
        return pd.DataFrame({"prediction": preds}, index=dates)


class ProphetSolarModel:
    """Prophet time-series model with yearly seasonality and 90% prediction intervals."""

    def __init__(self, interval_width: float = 0.90) -> None:
        self.interval_width = interval_width
        self.model: Prophet | None = None

    def fit(self, train_df: pd.DataFrame) -> ProphetSolarModel:
        """Fit Prophet on daily irradiance history."""
        prophet_df = pd.DataFrame(
            {
                "ds": pd.to_datetime(train_df.index),
                "y": train_df[TARGET_COL].to_numpy(dtype=float),
            }
        )
        self.model = Prophet(
            yearly_seasonality=True,
            weekly_seasonality=False,
            daily_seasonality=False,
            interval_width=self.interval_width,
            changepoint_prior_scale=0.05,
        )
        self.model.fit(prophet_df)
        return self

    def predict(self, df: pd.DataFrame) -> pd.DataFrame:
        """Predict point forecast and 90% lower/upper bounds for df.index dates."""
        if self.model is None:
            raise RuntimeError("ProphetSolarModel must be fitted before calling predict().")

        dates = pd.to_datetime(df.index)
        future_df = pd.DataFrame({"ds": dates})
        forecast = self.model.predict(future_df)

        return pd.DataFrame(
            {
                "prediction": np.clip(forecast["yhat"].to_numpy(), 0.0, None),
                "lower_90": np.clip(forecast["yhat_lower"].to_numpy(), 0.0, None),
                "upper_90": np.clip(forecast["yhat_upper"].to_numpy(), 0.0, None),
            },
            index=dates,
        )


class XGBoostSolarModel:
    """XGBoost regressor trained on lag, rolling, cyclical, and monsoon features."""

    def __init__(self, feature_cols: list[str] | None = None) -> None:
        self.feature_cols: list[str] = feature_cols or FEATURE_COLS
        self.model: XGBRegressor = XGBRegressor(
            n_estimators=350,
            learning_rate=0.04,
            max_depth=5,
            subsample=0.85,
            colsample_bytree=0.85,
            random_state=42,
        )
        self.recent_ghi: list[float] = []
        self.recent_clrsky: float = 6.0
        self.doy_clrsky: dict[int, float] = {}

    def fit(self, train_df: pd.DataFrame) -> XGBoostSolarModel:
        """Fit XGBRegressor and cache trailing values for recursive future forecasting."""
        X_train = train_df[self.feature_cols]
        y_train = train_df[TARGET_COL].to_numpy(dtype=float)
        self.model.fit(X_train, y_train)

        ordered = train_df.sort_index()
        self.recent_ghi = ordered[TARGET_COL].tail(35).astype(float).tolist()
        if "CLRSKY_SFC_SW_DWN" in ordered.columns:
            self.recent_clrsky = float(ordered["CLRSKY_SFC_SW_DWN"].iloc[-1])
            doy_means = ordered.groupby(pd.to_datetime(ordered.index).dayofyear)[
                "CLRSKY_SFC_SW_DWN"
            ].mean()
            self.doy_clrsky = {int(k): float(v) for k, v in doy_means.items()}
        return self

    def predict(self, df: pd.DataFrame) -> pd.DataFrame:
        """Predict directly if lag features exist, or recursively for future dates."""
        dates = pd.to_datetime(df.index)
        has_all_features = all(col in df.columns for col in self.feature_cols)
        if has_all_features and not df[self.feature_cols].isna().any().any():
            preds = np.clip(self.model.predict(df[self.feature_cols]), 0.0, None)
            return pd.DataFrame({"prediction": preds}, index=dates)

        ghi_buffer = list(self.recent_ghi)
        prev_clrsky = self.recent_clrsky
        preds: list[float] = []

        for dt in dates:
            month = dt.month
            doy = dt.dayofyear
            prev_ghi = ghi_buffer[-1]
            clr_ratio = float(np.clip(prev_ghi / max(prev_clrsky, 1e-6), 0.0, 1.2))

            row = {
                "month_sin": float(np.sin(2.0 * np.pi * month / 12.0)),
                "month_cos": float(np.cos(2.0 * np.pi * month / 12.0)),
                "doy_sin": float(np.sin(2.0 * np.pi * doy / 365.25)),
                "doy_cos": float(np.cos(2.0 * np.pi * doy / 365.25)),
                "ne_monsoon": int(month in (10, 11, 12)),
                "ghi_lag_1": float(ghi_buffer[-1]),
                "ghi_lag_7": float(ghi_buffer[-7]),
                "ghi_lag_30": float(ghi_buffer[-30]),
                "ghi_roll_mean_7": float(np.mean(ghi_buffer[-7:])),
                "ghi_roll_mean_30": float(np.mean(ghi_buffer[-30:])),
                "clear_sky_ratio": clr_ratio,
            }
            X_step = pd.DataFrame([row])[self.feature_cols]
            pred_val = float(np.clip(self.model.predict(X_step)[0], 0.0, None))
            preds.append(pred_val)
            ghi_buffer.append(pred_val)
            prev_clrsky = self.doy_clrsky.get(doy, prev_clrsky)

        return pd.DataFrame({"prediction": preds}, index=dates)


def save_models(models: dict[str, Any], models_dir: Path = MODELS_DIR) -> dict[str, str]:
    """Persist all trained models to models/ and return file paths."""
    models_dir.mkdir(parents=True, exist_ok=True)
    saved_paths: dict[str, str] = {}

    for name, model in models.items():
        if isinstance(model, ProphetSolarModel):
            if model.model is None:
                raise RuntimeError("Cannot save unfitted ProphetSolarModel.")
            path = models_dir / f"{name}.json"
            path.write_text(model_to_json(model.model), encoding="utf-8")
            saved_paths[name] = str(path)
        else:
            path = models_dir / f"{name}.joblib"
            joblib.dump(model, path)
            saved_paths[name] = str(path)

    return saved_paths


def load_models(models_dir: Path = MODELS_DIR) -> dict[str, Any]:
    """Load saved baseline, Prophet, and XGBoost models from models/."""
    prophet_wrapper = ProphetSolarModel(interval_width=0.90)
    prophet_wrapper.model = model_from_json((models_dir / "prophet.json").read_text(encoding="utf-8"))

    return {
        "seasonal_naive": joblib.load(models_dir / "seasonal_naive.joblib"),
        "monthly_climatology": joblib.load(models_dir / "monthly_climatology.joblib"),
        "prophet": prophet_wrapper,
        "xgboost": joblib.load(models_dir / "xgboost.joblib"),
    }


def train_all_models(
    train_df: pd.DataFrame,
    models_dir: Path = MODELS_DIR,
) -> dict[str, Any]:
    """Fit all four models on train_df, save to models/, and return fitted instances."""
    models: dict[str, Any] = {
        "seasonal_naive": SeasonalNaiveModel().fit(train_df),
        "monthly_climatology": MonthlyClimatologyModel().fit(train_df),
        "prophet": ProphetSolarModel(interval_width=0.90).fit(train_df),
        "xgboost": XGBoostSolarModel().fit(train_df),
    }
    save_models(models, models_dir=models_dir)
    return models
