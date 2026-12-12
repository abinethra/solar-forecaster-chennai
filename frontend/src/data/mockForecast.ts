import {
  ForecastFetchResult,
  ForecastResponse,
  MonthlyPoint,
  SystemParams,
} from '../types/forecast';

const API_BASE_URL = 'http://localhost:8000';

interface ChennaiMonthClimatology {
  month: string;
  days: number;
  irradiance: number;
  halfBand: number;
  tempC: number;
  isMonsoon: boolean;
}

const CHENNAI_BASELINE: ChennaiMonthClimatology[] = [
  { month: 'Jan', days: 31, irradiance: 5.18, halfBand: 0.42, tempC: 25.1, isMonsoon: false },
  { month: 'Feb', days: 28, irradiance: 5.88, halfBand: 0.44, tempC: 26.4, isMonsoon: false },
  { month: 'Mar', days: 31, irradiance: 6.45, halfBand: 0.46, tempC: 28.6, isMonsoon: false },
  { month: 'Apr', days: 30, irradiance: 6.52, halfBand: 0.48, tempC: 30.8, isMonsoon: false },
  { month: 'May', days: 31, irradiance: 6.24, halfBand: 0.54, tempC: 32.1, isMonsoon: false },
  { month: 'Jun', days: 30, irradiance: 5.42, halfBand: 0.58, tempC: 31.4, isMonsoon: false },
  { month: 'Jul', days: 31, irradiance: 5.08, halfBand: 0.56, tempC: 30.4, isMonsoon: false },
  { month: 'Aug', days: 31, irradiance: 5.16, halfBand: 0.55, tempC: 29.9, isMonsoon: false },
  { month: 'Sep', days: 30, irradiance: 5.21, halfBand: 0.52, tempC: 29.4, isMonsoon: false },
  { month: 'Oct', days: 31, irradiance: 4.35, halfBand: 0.64, tempC: 27.9, isMonsoon: true },
  { month: 'Nov', days: 30, irradiance: 3.74, halfBand: 0.68, tempC: 26.2, isMonsoon: true },
  { month: 'Dec', days: 31, irradiance: 4.12, halfBand: 0.58, tempC: 25.0, isMonsoon: true },
];

export function buildMockForecast(params: SystemParams): ForecastResponse {
  const modelBias = params.model === 'prophet' ? 0.04 : -0.02;
  const effFactor = Math.max(0.1, params.efficiency) / 20;
  const pr = Math.max(0.05, Math.min(1, 1 - params.losses / 100));
  const tiltDelta = params.tilt - 13.0827;
  const tiltFactor = Math.max(0.75, 1 - 0.00012 * tiltDelta * tiltDelta);

  const monthly: MonthlyPoint[] = CHENNAI_BASELINE.map((entry) => {
    const irr = Number(Math.max(0.5, entry.irradiance + modelBias).toFixed(2));
    const lower = Number(Math.max(0.4, irr - entry.halfBand).toFixed(2));
    const upper = Number((irr + entry.halfBand).toFixed(2));
    const tempDerate = Math.max(0.5, 1 - 0.004 * Math.max(0, entry.tempC - 25));
    const dailyKwh = irr * params.capacity_kw * effFactor * pr * tempDerate * tiltFactor;
    const generationKwh = Number((dailyKwh * entry.days).toFixed(1));

    return {
      month: entry.month,
      irradiance: irr,
      lower,
      upper,
      generation_kwh: generationKwh,
      is_monsoon: entry.isMonsoon,
    };
  });

  const yearlyKwh = Number(
    monthly.reduce((sum, item) => sum + item.generation_kwh, 0).toFixed(1)
  );
  const bestPoint = monthly.reduce((best, cur) =>
    cur.irradiance > best.irradiance ? cur : best
  );
  const installCostInr = params.capacity_kw * 50000;
  const yearlySavingsInr = Number((yearlyKwh * params.tariff).toFixed(0));
  const paybackYears =
    yearlySavingsInr > 0 ? Number((installCostInr / yearlySavingsInr).toFixed(1)) : 0;
  const co2Tonnes = Number(((yearlyKwh * 0.82) / 1000).toFixed(2));

  const ranked = [...monthly]
    .sort((a, b) => b.generation_kwh - a.generation_kwh)
    .map((item, idx) => ({
      rank: idx + 1,
      month: item.month,
      irradiance: item.irradiance,
    }));

  const meanGen = yearlyKwh / 12;
  const lowMonths = monthly
    .filter((item) => item.is_monsoon || item.generation_kwh < meanGen * 0.85)
    .map((item) => item.month);

  return {
    kpis: {
      yearly_kwh: yearlyKwh,
      best_month: bestPoint.month,
      best_month_irradiance: bestPoint.irradiance,
      yearly_savings_inr: yearlySavingsInr,
      payback_years: paybackYears,
      co2_tonnes: co2Tonnes,
    },
    monthly,
    best_months: ranked,
    low_months: lowMonths,
    models: [
      { name: 'xgboost', mae: 0.56, rmse: 0.78, mape: 13.4, r2: 0.54 },
      { name: 'prophet', mae: 0.61, rmse: 0.84, mape: 14.8, r2: 0.47 },
      { name: 'monthly_climatology', mae: 0.64, rmse: 0.88, mape: 15.6, r2: 0.42 },
      { name: 'seasonal_naive', mae: 0.89, rmse: 1.19, mape: 21.1, r2: -0.06 },
    ],
  };
}

export async function fetchForecastWithFallback(
  params: SystemParams,
  signal?: AbortSignal
): Promise<ForecastFetchResult> {
  const query = new URLSearchParams({
    capacity_kw: String(params.capacity_kw),
    efficiency: String(params.efficiency),
    tilt: String(params.tilt),
    losses: String(params.losses),
    tariff: String(params.tariff),
    model: params.model,
  });

  try {
    const response = await fetch(`${API_BASE_URL}/api/forecast?${query.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });

    if (!response.ok) {
      throw new Error(`API returned status ${response.status}`);
    }

    const payload = (await response.json()) as ForecastResponse;
    if (!payload?.kpis || !Array.isArray(payload.monthly)) {
      throw new Error('Unexpected response payload from forecast API');
    }

    return {
      data: payload,
      source: 'live',
      errorMessage: null,
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }

    const reason =
      error instanceof Error ? error.message : 'Unable to reach FastAPI backend';

    return {
      data: buildMockForecast(params),
      source: 'mock',
      errorMessage: `FastAPI backend unavailable (${reason}). Showing simulated Chennai baseline.`,
    };
  }
}
