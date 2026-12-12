import React from 'react';
import { ForecastModelId, SystemParams } from '../types/forecast';

interface SystemSidebarProps {
  params: SystemParams;
  isLoading: boolean;
  onChange: (next: SystemParams) => void;
  onSubmit: (event: React.FormEvent) => void;
  onReset: () => void;
}

export const DEFAULT_SYSTEM_PARAMS: SystemParams = {
  capacity_kw: 5,
  efficiency: 20,
  tilt: 13,
  losses: 14,
  tariff: 6.5,
  model: 'xgboost',
};

export function SystemSidebar({
  params,
  isLoading,
  onChange,
  onSubmit,
  onReset,
}: SystemSidebarProps) {
  const updateNumber = (key: keyof Omit<SystemParams, 'model'>, rawValue: string) => {
    const parsed = Number(rawValue);
    if (Number.isNaN(parsed)) {
      return;
    }
    onChange({ ...params, [key]: parsed });
  };

  return (
    <aside
      aria-label="PV system configuration"
      className="w-full lg:w-[300px] shrink-0"
    >
      <form onSubmit={onSubmit} className="solar-card p-5 space-y-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-[#FBEFD9]">
            Your system
          </h2>
          <button
            type="button"
            onClick={onReset}
            className="text-xs text-[#C9B38F] hover:text-[#FFD27A] underline-offset-4 hover:underline transition-colors cursor-pointer"
          >
            Reset defaults
          </button>
        </div>

        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="capacity-kw"
              className="block text-xs font-medium text-[#C9B38F] mb-1.5"
            >
              Panel capacity (kW)
            </label>
            <input
              id="capacity-kw"
              name="capacity_kw"
              type="number"
              min={0.5}
              max={500}
              step={0.5}
              required
              value={params.capacity_kw}
              onChange={(e) => updateNumber('capacity_kw', e.target.value)}
              className="w-full rounded-xl bg-[#0B0603]/85 border border-[rgba(245,182,66,0.28)] px-3 py-2 text-sm text-[#FBEFD9] tabular-nums focus:outline-none focus:border-[#F5B642] focus:ring-2 focus:ring-[#F5B642]/30"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="efficiency-pct"
                className="block text-xs font-medium text-[#C9B38F] mb-1.5"
              >
                Efficiency (%)
              </label>
              <input
                id="efficiency-pct"
                name="efficiency"
                type="number"
                min={5}
                max={35}
                step={0.5}
                required
                value={params.efficiency}
                onChange={(e) => updateNumber('efficiency', e.target.value)}
                className="w-full rounded-xl bg-[#0B0603]/85 border border-[rgba(245,182,66,0.28)] px-3 py-2 text-sm text-[#FBEFD9] tabular-nums focus:outline-none focus:border-[#F5B642] focus:ring-2 focus:ring-[#F5B642]/30"
              />
            </div>

            <div>
              <label
                htmlFor="tilt-deg"
                className="block text-xs font-medium text-[#C9B38F] mb-1.5"
              >
                Tilt (deg)
              </label>
              <input
                id="tilt-deg"
                name="tilt"
                type="number"
                min={0}
                max={90}
                step={1}
                required
                value={params.tilt}
                onChange={(e) => updateNumber('tilt', e.target.value)}
                className="w-full rounded-xl bg-[#0B0603]/85 border border-[rgba(245,182,66,0.28)] px-3 py-2 text-sm text-[#FBEFD9] tabular-nums focus:outline-none focus:border-[#F5B642] focus:ring-2 focus:ring-[#F5B642]/30"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="losses-pct"
                className="block text-xs font-medium text-[#C9B38F] mb-1.5"
              >
                Losses (%)
              </label>
              <input
                id="losses-pct"
                name="losses"
                type="number"
                min={0}
                max={60}
                step={1}
                required
                value={params.losses}
                onChange={(e) => updateNumber('losses', e.target.value)}
                className="w-full rounded-xl bg-[#0B0603]/85 border border-[rgba(245,182,66,0.28)] px-3 py-2 text-sm text-[#FBEFD9] tabular-nums focus:outline-none focus:border-[#F5B642] focus:ring-2 focus:ring-[#F5B642]/30"
              />
            </div>

            <div>
              <label
                htmlFor="tariff-rs"
                className="block text-xs font-medium text-[#C9B38F] mb-1.5"
              >
                Tariff (Rs/unit)
              </label>
              <input
                id="tariff-rs"
                name="tariff"
                type="number"
                min={0}
                max={50}
                step={0.1}
                required
                value={params.tariff}
                onChange={(e) => updateNumber('tariff', e.target.value)}
                className="w-full rounded-xl bg-[#0B0603]/85 border border-[rgba(245,182,66,0.28)] px-3 py-2 text-sm text-[#FBEFD9] tabular-nums focus:outline-none focus:border-[#F5B642] focus:ring-2 focus:ring-[#F5B642]/30"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="forecast-model"
              className="block text-xs font-medium text-[#C9B38F] mb-1.5"
            >
              Forecast model
            </label>
            <select
              id="forecast-model"
              name="model"
              value={params.model}
              onChange={(e) =>
                onChange({ ...params, model: e.target.value as ForecastModelId })
              }
              className="w-full rounded-xl bg-[#0B0603]/85 border border-[rgba(245,182,66,0.28)] px-3 py-2 text-sm text-[#FBEFD9] focus:outline-none focus:border-[#F5B642] focus:ring-2 focus:ring-[#F5B642]/30"
            >
              <option value="xgboost">XGBoost (Lag Features)</option>
              <option value="prophet">Prophet (Seasonal + 90% CI)</option>
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={isLoading}
          className="w-full rounded-xl bg-[#F5B642] hover:bg-[#FFD27A] text-[#0B0603] font-semibold text-sm py-2.5 px-4 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait focus:outline-none focus:ring-2 focus:ring-[#FFD27A]/60"
        >
          {isLoading ? 'Running forecast...' : 'Run forecast'}
        </button>

        <p className="text-xs text-[#C9B38F] leading-relaxed">
          Optimal fixed tilt for Chennai (13.08° N) is ~13°, with thermal derating of -0.4%/°C above 25°C.
        </p>
      </form>
    </aside>
  );
}
