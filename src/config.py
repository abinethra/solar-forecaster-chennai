"""Configuration constants and paths for the Chennai solar forecaster."""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path

PROJECT_ROOT: Path = Path(__file__).resolve().parent.parent
RAW_DATA_DIR: Path = PROJECT_ROOT / "data" / "raw"
PROCESSED_DATA_DIR: Path = PROJECT_ROOT / "data" / "processed"
MODELS_DIR: Path = PROJECT_ROOT / "models"

RAW_DATA_PATH: Path = RAW_DATA_DIR / "chennai_nasa_power.csv"
CLEAN_DATA_PATH: Path = PROCESSED_DATA_DIR / "chennai_clean.parquet"
PROCESSED_DATA_PATH: Path = PROCESSED_DATA_DIR / "chennai_solar_features.parquet"

CHENNAI_LAT: float = 13.0827
CHENNAI_LON: float = 80.2707

NASA_POWER_URL: str = "https://power.larc.nasa.gov/api/temporal/daily/point"
DEFAULT_START_DATE: str = "20010101"
DEFAULT_END_DATE: str = (date.today() - timedelta(days=1)).strftime("%Y%m%d")

NASA_PARAMETERS: list[str] = [
    "ALLSKY_SFC_SW_DWN",
    "CLRSKY_SFC_SW_DWN",
    "ALLSKY_KT",
    "T2M",
    "RH2M",
    "WS10M",
    "PRECTOTCORR",
    "CLOUD_AMT",
]

TARGET_COL: str = "ALLSKY_SFC_SW_DWN"
