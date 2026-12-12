"""Feature engineering for Chennai daily solar irradiance forecasting."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from src.config import CLEAN_DATA_PATH, PROCESSED_DATA_DIR, TARGET_COL

FEATURES_DATA_PATH: Path = PROCESSED_DATA_DIR / "chennai_features.parquet"

FEATURE_COLS: list[str] = [
    "month_sin",
    "month_cos",
    "doy_sin",
    "doy_cos",
    "ne_monsoon",
    "ghi_lag_1",
    "ghi_lag_7",
    "ghi_lag_30",
    "ghi_roll_mean_7",
    "ghi_roll_mean_30",
    "clear_sky_ratio",
]


def build_features(df: pd.DataFrame) -> pd.DataFrame:
    """Add cyclical calendar, lag, rolling, lagged clear-sky ratio, and NE-monsoon features."""
    feat = df.copy()
    if "date" in feat.columns:
        feat["date"] = pd.to_datetime(feat["date"])
        feat = feat.set_index("date")
    feat.index = pd.to_datetime(feat.index)
    feat = feat.sort_index()

    month = feat.index.month
    doy = feat.index.dayofyear

    feat["month"] = month
    feat["day_of_year"] = doy
    feat["month_sin"] = np.sin(2.0 * np.pi * month / 12.0)
    feat["month_cos"] = np.cos(2.0 * np.pi * month / 12.0)
    feat["doy_sin"] = np.sin(2.0 * np.pi * doy / 365.25)
    feat["doy_cos"] = np.cos(2.0 * np.pi * doy / 365.25)
    feat["ne_monsoon"] = month.isin([10, 11, 12]).astype(int)

    shifted_ghi = feat[TARGET_COL].shift(1)
    feat["ghi_lag_1"] = shifted_ghi
    feat["ghi_lag_7"] = feat[TARGET_COL].shift(7)
    feat["ghi_lag_30"] = feat[TARGET_COL].shift(30)
    feat["ghi_roll_mean_7"] = shifted_ghi.rolling(window=7, min_periods=7).mean()
    feat["ghi_roll_mean_30"] = shifted_ghi.rolling(window=30, min_periods=30).mean()

    prev_clrsky = feat["CLRSKY_SFC_SW_DWN"].shift(1).replace(0.0, np.nan)
    feat["clear_sky_ratio"] = (shifted_ghi / prev_clrsky).clip(lower=0.0, upper=1.2)

    return feat.dropna(subset=FEATURE_COLS + [TARGET_COL])


def load_and_build_features(
    clean_path: Path = CLEAN_DATA_PATH,
    output_path: Path = FEATURES_DATA_PATH,
) -> pd.DataFrame:
    """Load cleaned Parquet, engineer features, save Parquet, and return DataFrame."""
    clean_df = pd.read_parquet(clean_path)
    feat_df = build_features(clean_df)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    feat_df.to_parquet(output_path, index=True)
    return feat_df
