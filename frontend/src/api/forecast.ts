import {
  bestMonths,
  co2AvoidedKg,
  monthlyGeneration,
  paybackYears,
  savings,
} from '../lib/energy';
import {
  ForecastResponse,
  MonthlyPoint,
  StaticFetchResult,
  StaticForecastPayload,
  StaticMonthlyForecast,
  SystemParams,
} from '../types/forecast';

const INSTALL_COST_PER_KW_INR = 50000;

export async function fetchStaticForecast(
  signal?: AbortSignal
): Promise<StaticFetchResult> {
  const url = `${import.meta.env.BASE_URL}forecast.json`;
  const response = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal,
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch ${url} (HTTP ${response.status})`);
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType && !contentType.includes('application/json')) {
    throw new Error(`Expected JSON from ${url}, received "${contentType}"`);
  }

  let payload: StaticForecastPayload;
  try {
    payload = (await response.json()) as StaticForecastPayload;
  } catch {
    throw new Error(`Invalid JSON received from ${url}`);
  }

  if (
    !payload ||
    typeof payload.generated_at !== 'string' ||
    !Array.isArray(payload.monthly) ||
    payload.monthly.length === 0 ||
    !payload.models ||
    !Array.isArray(payload.models.holdout)
  ) {
    throw new Error(`Invalid forecast payload structure in ${url}`);
  }

  return {
    payload,
    source: 'static',
    errorMessage: null,
  };
}

export function computeDashboardForecast(
  staticPayload: StaticForecastPayload,
  params: SystemParams,
  evalSplit: 'holdout' | 'walk_forward' = 'holdout'
): ForecastResponse {
  const safeCapacity =
    Number.isFinite(params.capacity_kw) && params.capacity_kw > 0
      ? params.capacity_kw
      : 5;
  const safeEfficiency =
    Number.isFinite(params.efficiency) && params.efficiency > 0
      ? params.efficiency
      : 20;
  const safeLosses =
    Number.isFinite(params.losses) && params.losses >= 0 && params.losses < 100
      ? params.losses
      : 14;
  const safeTilt =
    Number.isFinite(params.tilt) && params.tilt >= 0 && params.tilt <= 90
      ? params.tilt
      : 13;
  const safeTariff =
    Number.isFinite(params.tariff) && params.tariff >= 0 ? params.tariff : 6.5;

  const modelForecastRows: StaticMonthlyForecast[] =
    staticPayload.forecasts?.[params.model] ?? staticPayload.monthly;

  const effFraction = safeEfficiency > 1 ? safeEfficiency / 100 : safeEfficiency;
  const lossFraction = safeLosses > 1 ? safeLosses / 100 : safeLosses;

  const genRows = monthlyGeneration(modelForecastRows, {
    capacityKw: safeCapacity,
    efficiency: effFraction,
    losses: lossFraction,
    tiltDeg: safeTilt,
  });

  const monthly: MonthlyPoint[] = modelForecastRows.map((row, idx) => ({
    month: row.month,
    irradiance: Number(row.irradiance.toFixed(3)),
    lower: Number(row.lower.toFixed(3)),
    upper: Number(row.upper.toFixed(3)),
    generation_kwh: genRows[idx]?.monthlyKwh ?? 0,
    is_monsoon: row.is_monsoon,
  }));

  const ranking = bestMonths(genRows);
  const ghiByMonth = new Map(monthly.map((m) => [m.month, m.irradiance]));

  const yearlyKwh = Number(
    genRows.reduce((sum, item) => sum + item.monthlyKwh, 0).toFixed(2)
  );
  const installCostInr = safeCapacity * INSTALL_COST_PER_KW_INR;
  const fin = savings(yearlyKwh, safeTariff, installCostInr);
  const payback = paybackYears(yearlyKwh, safeTariff, installCostInr);
  const co2Tonnes = Number((co2AvoidedKg(yearlyKwh) / 1000).toFixed(2));

  const bestIrrEntry = monthly.reduce((best, cur) =>
    cur.irradiance > best.irradiance ? cur : best
  );

  const monthOrder = new Map(monthly.map((m, idx) => [m.month, idx]));
  const lowMonthsSorted = [...ranking.lowMonths].sort(
    (a, b) => (monthOrder.get(a) ?? 99) - (monthOrder.get(b) ?? 99)
  );

  const models =
    evalSplit === 'walk_forward' && staticPayload.models.walk_forward?.length
      ? staticPayload.models.walk_forward
      : staticPayload.models.holdout;

  return {
    kpis: {
      yearly_kwh: yearlyKwh,
      best_month: bestIrrEntry.month,
      best_month_irradiance: bestIrrEntry.irradiance,
      yearly_savings_inr: fin.annualSavings,
      payback_years: Number.isFinite(payback) ? payback : 0,
      co2_tonnes: co2Tonnes,
    },
    monthly,
    best_months: ranking.rankedMonths.map((item) => ({
      rank: item.rank,
      month: item.month,
      irradiance: ghiByMonth.get(item.month) ?? 0,
    })),
    low_months: lowMonthsSorted,
    models,
  };
}
