import { StaticMonthlyForecast } from '../types/forecast';

export const CHENNAI_OPTIMAL_TILT_DEG = 13.0827;
export const REFERENCE_STC_EFFICIENCY = 0.2;
export const TEMP_COEFF_PER_C = -0.004;

const DEFAULT_MONTH_DAYS: Record<string, number> = {
  Jan: 31,
  Feb: 28,
  Mar: 31,
  Apr: 30,
  May: 31,
  Jun: 30,
  Jul: 31,
  Aug: 31,
  Sep: 30,
  Oct: 31,
  Nov: 30,
  Dec: 31,
};

export interface EnergySystemParams {
  capacityKw?: number;
  efficiency?: number;
  losses?: number;
  tempC?: number;
  tiltDeg?: number;
}

export interface MonthlyGenerationRow {
  month: string;
  days: number;
  meanGhiKwhM2: number;
  meanDailyKwh: number;
  monthlyKwh: number;
}

export interface SavingsSummary {
  annualSavings: number;
  monthlyAvgSavings: number;
  tenYearNetSavings: number;
  twentyFiveYearNetSavings: number;
  simpleRoiPct: number;
}

export interface RankedMonthItem {
  rank: number;
  month: string;
  monthlyKwh: number;
  isLowMonth: boolean;
}

export interface BestMonthsResult {
  rankedMonths: RankedMonthItem[];
  topMonths: string[];
  lowMonths: string[];
  thresholdKwh: number;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Estimate daily PV output (kWh) with -0.4%/C derating above 25 C and loss-based PR.
 * Matches src/energy.py: daily_energy_kwh.
 */
export function dailyEnergyKwh(
  irradianceKwhM2: number,
  capacityKw: number,
  efficiency = 0.2,
  losses = 0.14,
  tempC = 30.0,
  tiltDeg = 13.0
): number {
  if (irradianceKwhM2 <= 0 || capacityKw <= 0 || efficiency <= 0) {
    return 0;
  }

  const performanceRatio = Math.min(1, Math.max(0, 1 - losses));
  const efficiencyFactor = efficiency / REFERENCE_STC_EFFICIENCY;

  const excessTemp = Math.max(0, tempC - 25.0);
  const tempFactor = Math.max(0, 1 + TEMP_COEFF_PER_C * excessTemp);

  const tiltDelta = tiltDeg - CHENNAI_OPTIMAL_TILT_DEG;
  const tiltFactor = Math.max(0.75, 1 - 0.00012 * (tiltDelta * tiltDelta));

  const energy =
    irradianceKwhM2 *
    capacityKw *
    efficiencyFactor *
    performanceRatio *
    tempFactor *
    tiltFactor;

  return roundTo(energy, 4);
}

/**
 * Aggregate monthly irradiance forecasts into monthly PV generation (kWh).
 * Matches src/energy.py: monthly_generation.
 */
export function monthlyGeneration(
  forecastRows: StaticMonthlyForecast[],
  systemParams: EnergySystemParams
): MonthlyGenerationRow[] {
  const capacityKw = systemParams.capacityKw ?? 5.0;
  const efficiency = systemParams.efficiency ?? 0.2;
  const losses = systemParams.losses ?? 0.14;
  const defaultTempC = systemParams.tempC ?? 30.0;
  const tiltDeg = systemParams.tiltDeg ?? CHENNAI_OPTIMAL_TILT_DEG;

  return forecastRows.map((row) => {
    const days = row.days ?? DEFAULT_MONTH_DAYS[row.month] ?? 30;
    const tempVal = row.temp_c ?? defaultTempC;
    const dailyKwh = dailyEnergyKwh(
      row.irradiance,
      capacityKw,
      efficiency,
      losses,
      tempVal,
      tiltDeg
    );

    return {
      month: row.month,
      days,
      meanGhiKwhM2: roundTo(row.irradiance, 3),
      meanDailyKwh: roundTo(dailyKwh, 3),
      monthlyKwh: roundTo(dailyKwh * days, 2),
    };
  });
}

/**
 * Compute annual, 10-year, and 25-year electricity bill savings and simple ROI.
 * Matches src/energy.py: savings.
 */
export function savings(
  annualKwh: number,
  tariffPerKwh = 8.0,
  installCost = 250000.0
): SavingsSummary {
  const cleanKwh = Math.max(0, annualKwh);
  const cleanTariff = Math.max(0, tariffPerKwh);
  const cleanCost = Math.max(0, installCost);

  const annualSavings = cleanKwh * cleanTariff;
  const roiPct = cleanCost > 0 ? (annualSavings / cleanCost) * 100 : 0;

  return {
    annualSavings: roundTo(annualSavings, 2),
    monthlyAvgSavings: roundTo(annualSavings / 12, 2),
    tenYearNetSavings: roundTo(annualSavings * 10 - cleanCost, 2),
    twentyFiveYearNetSavings: roundTo(annualSavings * 25 - cleanCost, 2),
    simpleRoiPct: roundTo(roiPct, 2),
  };
}

/**
 * Calculate simple payback period in years for a PV installation.
 * Matches src/energy.py: payback_years.
 */
export function paybackYears(
  annualKwh: number,
  tariffPerKwh = 8.0,
  installCost = 250000.0
): number {
  if (installCost <= 0) {
    return 0;
  }
  const annualSavings = Math.max(0, annualKwh) * Math.max(0, tariffPerKwh);
  if (annualSavings <= 0) {
    return Infinity;
  }
  return roundTo(installCost / annualSavings, 2);
}

/**
 * Estimate annual CO2 emissions avoided (kg) using the grid emission factor.
 * Matches src/energy.py: co2_avoided_kg.
 */
export function co2AvoidedKg(annualKwh: number, gridFactor = 0.82): number {
  return roundTo(Math.max(0, annualKwh) * Math.max(0, gridFactor), 2);
}

/**
 * Rank months by PV generation and flag low-generation months below mean * ratio.
 * Matches src/energy.py: best_months.
 */
export function bestMonths(
  monthlyRows: MonthlyGenerationRow[],
  lowThresholdRatio = 0.85
): BestMonthsResult {
  if (monthlyRows.length === 0) {
    return {
      rankedMonths: [],
      topMonths: [],
      lowMonths: [],
      thresholdKwh: 0,
    };
  }

  const totalKwh = monthlyRows.reduce((sum, item) => sum + item.monthlyKwh, 0);
  const meanKwh = totalKwh / monthlyRows.length;
  const thresholdKwh = meanKwh * lowThresholdRatio;

  const sorted = [...monthlyRows].sort((a, b) => b.monthlyKwh - a.monthlyKwh);
  const lowMonths: string[] = [];

  const rankedMonths: RankedMonthItem[] = sorted.map((row, idx) => {
    const isLowMonth = row.monthlyKwh < thresholdKwh;
    if (isLowMonth) {
      lowMonths.push(row.month);
    }
    return {
      rank: idx + 1,
      month: row.month,
      monthlyKwh: roundTo(row.monthlyKwh, 2),
      isLowMonth,
    };
  });

  return {
    rankedMonths,
    topMonths: rankedMonths.slice(0, 3).map((item) => item.month),
    lowMonths,
    thresholdKwh: roundTo(thresholdKwh, 2),
  };
}
