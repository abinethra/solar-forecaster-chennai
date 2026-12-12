export type ForecastModelId = 'xgboost' | 'prophet';

export interface SystemParams {
  capacity_kw: number;
  efficiency: number;
  tilt: number;
  losses: number;
  tariff: number;
  model: ForecastModelId;
}

export interface ForecastKpis {
  yearly_kwh: number;
  best_month: string;
  best_month_irradiance: number;
  yearly_savings_inr: number;
  payback_years: number;
  co2_tonnes: number;
}

export interface MonthlyPoint {
  month: string;
  irradiance: number;
  lower: number;
  upper: number;
  generation_kwh: number;
  is_monsoon: boolean;
}

export interface BestMonthEntry {
  rank: number;
  month: string;
  irradiance: number;
}

export interface ModelMetric {
  name: string;
  mae: number;
  rmse: number;
  mape: number;
  r2: number;
}

export interface ForecastResponse {
  kpis: ForecastKpis;
  monthly: MonthlyPoint[];
  best_months: BestMonthEntry[];
  low_months: string[];
  models: ModelMetric[];
}

export interface ForecastFetchResult {
  data: ForecastResponse;
  source: 'live' | 'mock';
  errorMessage: string | null;
}
