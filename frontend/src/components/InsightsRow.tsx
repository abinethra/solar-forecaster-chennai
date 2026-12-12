import {
  BestMonthEntry,
  ForecastModelId,
  ModelMetric,
  MonthlyPoint,
} from '../types/forecast';

interface InsightsRowProps {
  bestMonths: BestMonthEntry[];
  lowMonths: string[];
  monthly: MonthlyPoint[];
  models: ModelMetric[];
  activeModel: ForecastModelId;
  evalSplit: 'holdout' | 'walk_forward';
  onEvalSplitChange: (split: 'holdout' | 'walk_forward') => void;
}

const MODEL_LABELS: Record<string, string> = {
  xgboost: 'XGBoost (Lag Features)',
  prophet: 'Prophet (Seasonal)',
  monthly_climatology: 'Monthly Climatology',
  seasonal_naive: 'Seasonal Naive',
};

export function InsightsRow({
  bestMonths,
  lowMonths,
  monthly,
  models,
  activeModel,
  evalSplit,
  onEvalSplitChange,
}: InsightsRowProps) {
  const topThree = bestMonths.slice(0, 3);
  const generationByMonth = new Map(monthly.map((m) => [m.month, m.generation_kwh]));

  return (
    <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
      <div id="best-months" className="solar-card p-5 sm:p-6 flex flex-col justify-between">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#FBEFD9]">
            Best months
          </h2>
          <p className="text-xs text-[#C9B38F] mt-0.5">
            Highest solar yield periods and monsoon slowdown window
          </p>

          <div className="mt-4 divide-y divide-[rgba(245,182,66,0.14)]">
            {topThree.map((entry) => {
              const genKwh = generationByMonth.get(entry.month);
              return (
                <div
                  key={entry.month}
                  className="py-3 flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-display text-sm font-bold text-[#FFD27A] tabular-nums w-6">
                      0{entry.rank}.
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-[#FBEFD9]">
                        {entry.month}
                      </p>
                      <p className="text-xs text-[#C9B38F] tabular-nums">
                        {entry.irradiance.toFixed(2)} kWh/m²/day
                      </p>
                    </div>
                  </div>
                  {genKwh !== undefined && (
                    <span className="text-sm font-semibold text-[#FFD27A] tabular-nums">
                      {genKwh.toLocaleString('en-IN')} kWh
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-[rgba(245,182,66,0.14)]">
          <p className="text-xs font-medium text-[#C9B38F]">
            Low-output months (NE Monsoon)
          </p>
          <p className="text-sm text-[#94A3B8] font-medium mt-1">
            {lowMonths.length > 0 ? lowMonths.join(' · ') : 'None flagged'}
          </p>
        </div>
      </div>

      <div id="model-check" className="solar-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#FBEFD9]">
              Model check
            </h2>
            <p className="text-xs text-[#C9B38F] mt-0.5">
              {evalSplit === 'holdout'
                ? 'Holdout validation (2023+ daily GHI)'
                : 'Walk-forward validation (2020+)'}
            </p>
          </div>

          <div
            role="group"
            aria-label="Evaluation split"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0B0603]/70 border border-[rgba(245,182,66,0.2)]"
          >
            <button
              type="button"
              onClick={() => onEvalSplitChange('holdout')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                evalSplit === 'holdout'
                  ? 'bg-[#F5B642] text-[#0B0603]'
                  : 'text-[#C9B38F] hover:text-[#FBEFD9]'
              }`}
            >
              Holdout
            </button>
            <button
              type="button"
              onClick={() => onEvalSplitChange('walk_forward')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                evalSplit === 'walk_forward'
                  ? 'bg-[#F5B642] text-[#0B0603]'
                  : 'text-[#C9B38F] hover:text-[#FBEFD9]'
              }`}
            >
              Walk-forward
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[rgba(245,182,66,0.18)] text-xs text-[#C9B38F]">
                <th className="py-2 pr-3 font-medium">Model</th>
                <th className="py-2 px-2 font-medium text-right">MAE</th>
                <th className="py-2 px-2 font-medium text-right">RMSE</th>
                <th className="py-2 pl-2 font-medium text-right">R²</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgba(245,182,66,0.1)] text-sm">
              {models.map((item) => {
                const isActive = item.name.toLowerCase() === activeModel;
                const displayName = MODEL_LABELS[item.name] ?? item.name;
                return (
                  <tr
                    key={item.name}
                    className={
                      isActive ? 'text-[#FFD27A] font-medium' : 'text-[#FBEFD9]'
                    }
                  >
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      {displayName}
                      {isActive && (
                        <span className="ml-2 text-xs text-[#F5B642]">(active)</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      {item.mae.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-2 text-right tabular-nums">
                      {item.rmse.toFixed(2)}
                    </td>
                    <td className="py-2.5 pl-2 text-right tabular-nums">
                      {item.r2.toFixed(2)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
