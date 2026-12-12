"""Fetch and cache daily NASA POWER solar and weather data for Chennai."""

from __future__ import annotations

import argparse
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

from src.config import (
    CHENNAI_LAT,
    CHENNAI_LON,
    DEFAULT_START_DATE,
    NASA_PARAMETERS,
    NASA_POWER_URL,
    RAW_DATA_PATH,
)


def _build_session(max_retries: int = 4, backoff_factor: float = 1.5) -> requests.Session:
    """Create a requests Session configured with retry backoff for transient HTTP errors."""
    retry_strategy = Retry(
        total=max_retries,
        connect=max_retries,
        read=max_retries,
        backoff_factor=backoff_factor,
        status_forcelist=[429, 500, 502, 503, 504],
        allowed_methods=["GET"],
    )
    adapter = HTTPAdapter(max_retries=retry_strategy)
    session = requests.Session()
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    return session


def fetch_nasa_power(
    lat: float = CHENNAI_LAT,
    lon: float = CHENNAI_LON,
    start_date: str = DEFAULT_START_DATE,
    end_date: str | None = None,
    parameters: list[str] = NASA_PARAMETERS,
    cache_path: Path = RAW_DATA_PATH,
    force: bool = False,
    timeout: int = 90,
    max_retries: int = 4,
) -> pd.DataFrame:
    """Download daily NASA POWER data or load from cache unless force=True."""
    if cache_path.exists() and not force:
        return pd.read_csv(cache_path, parse_dates=["date"])

    resolved_end = end_date or (date.today() - timedelta(days=1)).strftime("%Y%m%d")
    query_params: dict[str, Any] = {
        "parameters": ",".join(parameters),
        "community": "RE",
        "longitude": lon,
        "latitude": lat,
        "start": start_date,
        "end": resolved_end,
        "format": "JSON",
    }

    with _build_session(max_retries=max_retries) as session:
        response = session.get(NASA_POWER_URL, params=query_params, timeout=timeout)
        response.raise_for_status()
        payload: dict[str, Any] = response.json()

    param_dict: dict[str, dict[str, float]] = payload["properties"]["parameter"]
    df = pd.DataFrame(param_dict)
    df.index = pd.to_datetime(df.index, format="%Y%m%d")
    df.index.name = "date"
    df = df.sort_index().reset_index()
    df = df.replace(-999.0, np.nan)

    cache_path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(cache_path, index=False)
    return df


def main(force: bool | None = None) -> dict[str, Any]:
    """CLI entry point to fetch and cache Chennai NASA POWER daily data."""
    if force is None:
        parser = argparse.ArgumentParser(description="Fetch Chennai NASA POWER daily data.")
        parser.add_argument("--force", action="store_true", help="Re-download even if cached.")
        args = parser.parse_args()
        force = bool(args.force)

    already_cached = RAW_DATA_PATH.exists() and not force
    df = fetch_nasa_power(force=force)
    return {
        "cache_path": str(RAW_DATA_PATH),
        "used_cache": already_cached,
        "rows": int(len(df)),
        "start_date": str(df["date"].min().date()),
        "end_date": str(df["date"].max().date()),
    }


if __name__ == "__main__":
    main()
