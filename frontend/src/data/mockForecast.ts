import { StaticForecastPayload, StaticMonthlyForecast } from '../types/forecast';

const CHENNAI_XGBOOST_MONTHLY: StaticMonthlyForecast[] = [
  { month: 'Jan', days: 31, temp_c: 25.1, irradiance: 5.16, lower: 4.52, upper: 5.8, is_monsoon: false },
  { month: 'Feb', days: 28, temp_c: 26.4, irradiance: 5.86, lower: 5.2, upper: 6.52, is_monsoon: false },
  { month: 'Mar', days: 31, temp_c: 28.6, irradiance: 6.43, lower: 5.75, upper: 7.11, is_monsoon: false },
  { month: 'Apr', days: 30, temp_c: 30.8, irradiance: 6.5, lower: 5.8, upper: 7.2, is_monsoon: false },
  { month: 'May', days: 31, temp_c: 32.1, irradiance: 6.22, lower: 5.46, upper: 6.98, is_monsoon: false },
  { month: 'Jun', days: 30, temp_c: 31.4, irradiance: 5.4, lower: 4.62, upper: 6.18, is_monsoon: false },
  { month: 'Jul', days: 31, temp_c: 30.4, irradiance: 5.06, lower: 4.3, upper: 5.82, is_monsoon: false },
  { month: 'Aug', days: 31, temp_c: 29.9, irradiance: 5.14, lower: 4.39, upper: 5.89, is_monsoon: false },
  { month: 'Sep', days: 30, temp_c: 29.4, irradiance: 5.19, lower: 4.46, upper: 5.92, is_monsoon: false },
  { month: 'Oct', days: 31, temp_c: 27.9, irradiance: 4.33, lower: 3.49, upper: 5.17, is_monsoon: true },
  { month: 'Nov', days: 30, temp_c: 26.2, irradiance: 3.72, lower: 2.84, upper: 4.6, is_monsoon: true },
  { month: 'Dec', days: 31, temp_c: 25.0, irradiance: 4.1, lower: 3.32, upper: 4.88, is_monsoon: true },
];

const CHENNAI_PROPHET_MONTHLY: StaticMonthlyForecast[] = CHENNAI_XGBOOST_MONTHLY.map(
  (item) => ({
    ...item,
    irradiance: Number((item.irradiance + 0.05).toFixed(2)),
    lower: Number((item.lower + 0.04).toFixed(2)),
    upper: Number((item.upper + 0.06).toFixed(2)),
  })
);

export function buildMockStaticForecast(): StaticForecastPayload {
  return {
    generated_at: '2026-12-11',
    monthly: CHENNAI_XGBOOST_MONTHLY,
    forecasts: {
      xgboost: CHENNAI_XGBOOST_MONTHLY,
      prophet: CHENNAI_PROPHET_MONTHLY,
    },
    next_7_days: [
      { date: '2026-12-12', xgboost_ghi: 4.08, prophet_ghi: 4.15, prophet_lower_90: 3.12, prophet_upper_90: 5.18 },
      { date: '2026-12-13', xgboost_ghi: 4.14, prophet_ghi: 4.18, prophet_lower_90: 3.14, prophet_upper_90: 5.22 },
      { date: '2026-12-14', xgboost_ghi: 4.21, prophet_ghi: 4.22, prophet_lower_90: 3.18, prophet_upper_90: 5.26 },
      { date: '2026-12-15', xgboost_ghi: 4.19, prophet_ghi: 4.26, prophet_lower_90: 3.2, prophet_upper_90: 5.32 },
      { date: '2026-12-16', xgboost_ghi: 4.27, prophet_ghi: 4.3, prophet_lower_90: 3.24, prophet_upper_90: 5.36 },
      { date: '2026-12-17', xgboost_ghi: 4.32, prophet_ghi: 4.34, prophet_lower_90: 3.28, prophet_upper_90: 5.4 },
      { date: '2026-12-18', xgboost_ghi: 4.35, prophet_ghi: 4.38, prophet_lower_90: 3.31, prophet_upper_90: 5.45 },
    ],
    models: {
      holdout: [
        { name: 'xgboost', mae: 0.56, rmse: 0.78, mape: 13.4, r2: 0.54 },
        { name: 'prophet', mae: 0.61, rmse: 0.84, mape: 14.8, r2: 0.47 },
        { name: 'monthly_climatology', mae: 0.64, rmse: 0.88, mape: 15.6, r2: 0.42 },
        { name: 'seasonal_naive', mae: 0.89, rmse: 1.19, mape: 21.1, r2: -0.06 },
      ],
      walk_forward: [
        { name: 'xgboost', mae: 0.58, rmse: 0.8, mape: 13.9, r2: 0.52 },
        { name: 'prophet', mae: 0.62, rmse: 0.85, mape: 15.1, r2: 0.45 },
        { name: 'monthly_climatology', mae: 0.65, rmse: 0.89, mape: 15.8, r2: 0.41 },
        { name: 'seasonal_naive', mae: 0.91, rmse: 1.22, mape: 21.6, r2: -0.08 },
      ],
    },
  };
}
