"""Pure solar PV energy yield, financial savings, and carbon offset calculations."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

CHENNAI_OPTIMAL_TILT_DEG: float = 13.0827
REFERENCE_STC_EFFICIENCY: float = 0.20
TEMP_COEFF_PER_C: float = -0.004


def daily_energy_kwh(
    irradiance_kwh_m2: float,
    capacity_kw: float,
    efficiency: float = 0.20,
    losses: float = 0.14,
    temp_c: float = 30.0,
    tilt_deg: float = 13.0,
) -> float:
    """Estimate daily PV output (kWh) with -0.4%/C derating above 25 C and loss-based PR."""
    if irradiance_kwh_m2 <= 0.0 or capacity_kw <= 0.0 or efficiency <= 0.0:
        return 0.0

    performance_ratio = float(np.clip(1.0 - losses, 0.0, 1.0))
    efficiency_factor = efficiency / REFERENCE_STC_EFFICIENCY

    excess_temp = max(0.0, temp_c - 25.0)
    temp_factor = max(0.0, 1.0 + TEMP_COEFF_PER_C * excess_temp)

    tilt_delta = tilt_deg - CHENNAI_OPTIMAL_TILT_DEG
    tilt_factor = max(0.75, 1.0 - 0.00012 * (tilt_delta ** 2))

    energy = (
        irradiance_kwh_m2
        * capacity_kw
        * efficiency_factor
        * performance_ratio
        * temp_factor
        * tilt_factor
    )
    return round(float(energy), 4)


def monthly_generation(
    forecast_df: pd.DataFrame,
    system_params: dict[str, float],
) -> pd.DataFrame:
    """Aggregate daily or monthly irradiance forecasts into monthly PV generation (kWh)."""
    capacity_kw = float(system_params.get("capacity_kw", 5.0))
    efficiency = float(system_params.get("efficiency", 0.20))
    losses = float(system_params.get("losses", 0.14))
    default_temp_c = float(system_params.get("temp_c", 30.0))
    tilt_deg = float(system_params.get("tilt_deg", CHENNAI_OPTIMAL_TILT_DEG))

    df = forecast_df.copy()

    if "month" in df.columns and "mean_ghi_kwh_m2" in df.columns:
        rows: list[dict[str, Any]] = []
        for _, row in df.iterrows():
            month_label = str(row["month"])
            try:
                days = int(pd.Period(month_label, freq="M").days_in_month)
            except Exception:
                days = 30
            temp_val = float(row["T2M"]) if "T2M" in df.columns else default_temp_c
            daily_kwh = daily_energy_kwh(
                irradiance_kwh_m2=float(row["mean_ghi_kwh_m2"]),
                capacity_kw=capacity_kw,
                efficiency=efficiency,
                losses=losses,
                temp_c=temp_val,
                tilt_deg=tilt_deg,
            )
            rows.append(
                {
                    "month": month_label,
                    "days": days,
                    "mean_ghi_kwh_m2": round(float(row["mean_ghi_kwh_m2"]), 3),
                    "mean_daily_kwh": round(daily_kwh, 3),
                    "monthly_kwh": round(daily_kwh * days, 2),
                }
            )
        return pd.DataFrame(rows)

    if "date" in df.columns:
        df["date"] = pd.to_datetime(df["date"])
        df = df.set_index("date")
    df.index = pd.to_datetime(df.index)

    ghi_col = next(
        col for col in ["predicted_ghi", "xgboost_ghi", "prophet_ghi", "ALLSKY_SFC_SW_DWN"]
        if col in df.columns
    )
    temp_series = df["T2M"] if "T2M" in df.columns else pd.Series(default_temp_c, index=df.index)

    df["daily_kwh"] = [
        daily_energy_kwh(
            irradiance_kwh_m2=float(ghi),
            capacity_kw=capacity_kw,
            efficiency=efficiency,
            losses=losses,
            temp_c=float(temp),
            tilt_deg=tilt_deg,
        )
        for ghi, temp in zip(df[ghi_col], temp_series)
    ]
    df["month"] = df.index.to_period("M").astype(str)

    grouped = (
        df.groupby("month", as_index=False)
        .agg(
            days=("daily_kwh", "count"),
            mean_ghi_kwh_m2=(ghi_col, "mean"),
            mean_daily_kwh=("daily_kwh", "mean"),
            monthly_kwh=("daily_kwh", "sum"),
        )
    )
    grouped["mean_ghi_kwh_m2"] = grouped["mean_ghi_kwh_m2"].round(3)
    grouped["mean_daily_kwh"] = grouped["mean_daily_kwh"].round(3)
    grouped["monthly_kwh"] = grouped["monthly_kwh"].round(2)
    return grouped


def savings(
    annual_kwh: float,
    tariff_per_kwh: float = 8.0,
    install_cost: float = 250000.0,
) -> dict[str, float]:
    """Compute annual, 10-year, and 25-year electricity bill savings and simple ROI."""
    clean_kwh = max(0.0, annual_kwh)
    clean_tariff = max(0.0, tariff_per_kwh)
    clean_cost = max(0.0, install_cost)

    annual_savings = clean_kwh * clean_tariff
    roi_pct = (annual_savings / clean_cost * 100.0) if clean_cost > 0.0 else 0.0

    return {
        "annual_savings": round(annual_savings, 2),
        "monthly_avg_savings": round(annual_savings / 12.0, 2),
        "ten_year_net_savings": round(annual_savings * 10.0 - clean_cost, 2),
        "twenty_five_year_net_savings": round(annual_savings * 25.0 - clean_cost, 2),
        "simple_roi_pct": round(roi_pct, 2),
    }


def payback_years(
    annual_kwh: float,
    tariff_per_kwh: float = 8.0,
    install_cost: float = 250000.0,
) -> float:
    """Calculate simple payback period in years for a PV installation."""
    if install_cost <= 0.0:
        return 0.0
    annual_savings = max(0.0, annual_kwh) * max(0.0, tariff_per_kwh)
    if annual_savings <= 0.0:
        return float("inf")
    return round(install_cost / annual_savings, 2)


def co2_avoided_kg(annual_kwh: float, grid_factor: float = 0.82) -> float:
    """Estimate annual CO2 emissions avoided (kg) using the grid emission factor."""
    return round(max(0.0, annual_kwh) * max(0.0, grid_factor), 2)


def best_months(
    monthly_df: pd.DataFrame,
    low_threshold_ratio: float = 0.85,
) -> dict[str, Any]:
    """Rank months by PV generation and flag low-generation months below mean * ratio."""
    if monthly_df.empty:
        return {
            "ranked_months": [],
            "top_months": [],
            "low_months": [],
            "threshold_kwh": 0.0,
        }

    mean_kwh = float(monthly_df["monthly_kwh"].mean())
    threshold_kwh = mean_kwh * low_threshold_ratio

    sorted_df = monthly_df.sort_values("monthly_kwh", ascending=False).reset_index(drop=True)
    ranked_months: list[dict[str, Any]] = []
    low_months: list[str] = []

    for idx, row in sorted_df.iterrows():
        month_name = str(row["month"])
        kwh_val = float(row["monthly_kwh"])
        is_low = kwh_val < threshold_kwh
        if is_low:
            low_months.append(month_name)
        ranked_months.append(
            {
                "rank": int(idx + 1),
                "month": month_name,
                "monthly_kwh": round(kwh_val, 2),
                "is_low_month": is_low,
            }
        )

    return {
        "ranked_months": ranked_months,
        "top_months": [item["month"] for item in ranked_months[:3]],
        "low_months": low_months,
        "threshold_kwh": round(threshold_kwh, 2),
    }
