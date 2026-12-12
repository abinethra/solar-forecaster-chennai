"""Clean raw NASA POWER records, interpolate short gaps, and report data quality."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from src.config import CLEAN_DATA_PATH, RAW_DATA_PATH

PHYSICAL_BOUNDS: dict[str, tuple[float, float]] = {
    "ALLSKY_SFC_SW_DWN": (0.0, 12.0),
    "CLRSKY_SFC_SW_DWN": (0.0, 12.0),
    "ALLSKY_KT": (0.0, 1.0),
    "T2M": (5.0, 50.0),
    "RH2M": (0.0, 100.0),
    "WS10M": (0.0, 60.0),
    "PRECTOTCORR": (0.0, 600.0),
    "CLOUD_AMT": (0.0, 100.0),
}


def _interpolate_short_gaps(series: pd.Series, max_gap_days: int = 3) -> pd.Series:
    """Interpolate only contiguous NaN runs of length <= max_gap_days."""
    is_na = series.isna()
    if not is_na.any():
        return series

    group_ids = (~is_na).cumsum()
    gap_lengths = is_na.groupby(group_ids).transform("sum")
    interpolated = series.interpolate(method="time", limit_area="inside")
    return series.where(~(is_na & (gap_lengths <= max_gap_days)), interpolated)


def clean_solar_data(df: pd.DataFrame, max_gap_days: int = 3) -> pd.DataFrame:
    """Convert -999 to NaN, build a daily DatetimeIndex, and interpolate short gaps."""
    cleaned = df.copy()
    if "date" in cleaned.columns:
        cleaned["date"] = pd.to_datetime(cleaned["date"])
        cleaned = cleaned.sort_values("date").drop_duplicates(subset=["date"]).set_index("date")
    else:
        cleaned.index = pd.to_datetime(cleaned.index)
        cleaned = cleaned[~cleaned.index.duplicated(keep="first")].sort_index()

    full_index = pd.date_range(
        start=cleaned.index.min(),
        end=cleaned.index.max(),
        freq="D",
        name="date",
    )
    cleaned = cleaned.reindex(full_index)

    numeric_cols = cleaned.select_dtypes(include=[np.number]).columns
    cleaned[numeric_cols] = cleaned[numeric_cols].replace([-999, -999.0], np.nan)

    for col in numeric_cols:
        cleaned[col] = _interpolate_short_gaps(cleaned[col], max_gap_days=max_gap_days)

    return cleaned


def inspect_data_quality(df: pd.DataFrame) -> dict[str, Any]:
    """Return a report of remaining NaN gaps and physical/IQR outliers per column."""
    numeric_cols = df.select_dtypes(include=[np.number]).columns
    remaining_gaps: dict[str, int] = {}
    physical_outliers: dict[str, int] = {}
    iqr_outliers: dict[str, int] = {}

    for col in numeric_cols:
        series = df[col]
        remaining_gaps[col] = int(series.isna().sum())

        valid = series.dropna()
        if valid.empty:
            physical_outliers[col] = 0
            iqr_outliers[col] = 0
            continue

        if col in PHYSICAL_BOUNDS:
            low_bound, high_bound = PHYSICAL_BOUNDS[col]
            physical_outliers[col] = int(((valid < low_bound) | (valid > high_bound)).sum())
        else:
            physical_outliers[col] = 0

        q1 = float(valid.quantile(0.25))
        q3 = float(valid.quantile(0.75))
        iqr = q3 - q1
        iqr_low = q1 - 1.5 * iqr
        iqr_high = q3 + 1.5 * iqr
        iqr_outliers[col] = int(((valid < iqr_low) | (valid > iqr_high)).sum())

    return {
        "rows": int(len(df)),
        "start_date": str(df.index.min().date()),
        "end_date": str(df.index.max().date()),
        "remaining_gaps": remaining_gaps,
        "total_remaining_gaps": int(sum(remaining_gaps.values())),
        "physical_outliers": physical_outliers,
        "iqr_outliers": iqr_outliers,
    }


def save_clean_parquet(
    df: pd.DataFrame,
    output_path: Path = CLEAN_DATA_PATH,
) -> dict[str, str | int]:
    """Persist cleaned DatetimeIndex DataFrame to Parquet and return metadata."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(output_path, index=True)
    return {"output_path": str(output_path), "rows": int(len(df))}


def main(
    raw_path: Path = RAW_DATA_PATH,
    output_path: Path = CLEAN_DATA_PATH,
    max_gap_days: int = 3,
) -> dict[str, Any]:
    """Load raw CSV, clean records, save Parquet, and return the quality report."""
    raw_df = pd.read_csv(raw_path, parse_dates=["date"])
    cleaned_df = clean_solar_data(raw_df, max_gap_days=max_gap_days)
    quality_report = inspect_data_quality(cleaned_df)
    save_meta = save_clean_parquet(cleaned_df, output_path=output_path)
    return {**save_meta, **quality_report}


if __name__ == "__main__":
    main()
