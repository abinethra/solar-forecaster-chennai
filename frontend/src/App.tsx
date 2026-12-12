import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeDashboardForecast,
  fetchStaticForecast,
} from './api/forecast';
import { GenerationBarChart } from './components/GenerationBarChart';
import { InsightsRow } from './components/InsightsRow';
import { IrradianceLineChart } from './components/IrradianceLineChart';
import { KpiRow } from './components/KpiRow';
import { DEFAULT_SYSTEM_PARAMS, SystemSidebar } from './components/SystemSidebar';
import { buildMockStaticForecast } from './data/mockForecast';
import { StaticForecastPayload, SystemParams } from './types/forecast';

const NAV_LINKS = [
  { label: 'Forecast', href: '#forecast' },
  { label: 'Monsoon Dip', href: '#monsoon-dip' },
  { label: 'Best Months', href: '#best-months' },
  { label: 'Model Check', href: '#model-check' },
];

export default function App() {
  const [params, setParams] = useState<SystemParams>(DEFAULT_SYSTEM_PARAMS);
  const [evalSplit, setEvalSplit] = useState<'holdout' | 'walk_forward'>('holdout');
  const [staticPayload, setStaticPayload] = useState<StaticForecastPayload>(() =>
    buildMockStaticForecast()
  );
  const [source, setSource] = useState<'static' | 'sample'>('sample');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const abortRef = useRef<AbortController | null>(null);

  const loadStaticForecast = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    try {
      const result = await fetchStaticForecast(controller.signal);
      setStaticPayload(result.payload);
      setSource(result.source);
      setErrorMessage(result.errorMessage);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setStaticPayload(buildMockStaticForecast());
      setSource('sample');
      setErrorMessage(
        'Showing sample data — unable to fetch /forecast.json.'
      );
    } finally {
      if (!controller.signal.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadStaticForecast();
    return () => abortRef.current?.abort();
  }, [loadStaticForecast]);

  const forecast = useMemo(
    () => computeDashboardForecast(staticPayload, params, evalSplit),
    [staticPayload, params, evalSplit]
  );

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (source === 'sample') {
      void loadStaticForecast();
    }
  };

  const handleReset = () => {
    setParams(DEFAULT_SYSTEM_PARAMS);
  };

  const peakMonthNames = forecast.best_months.slice(0, 3).map((m) => m.month);

  return (
    <div className="min-h-screen bg-[#0B0603] text-[#FBEFD9] relative overflow-x-hidden">
      {/* Hero rayed-sun background fading cleanly into #0B0603 by ~600px down */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[600px] overflow-hidden"
      >
        <img
          src="/assets/aistudio/image_f9d933b7.png"
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center opacity-60"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,6,3,0.38) 0%, rgba(11,6,3,0.68) 56%, #0B0603 100%)',
          }}
        />
      </div>

      <div className="relative z-10 max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-12">
        {/* 1. Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 sm:gap-8 pb-6">
          <a
            href="#forecast"
            className="flex items-center gap-3 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B642] rounded-lg"
          >
            <img
              src="/assets/aistudio/image_7753c7ff.png"
              alt="SolarCast Chennai spiral sun logo"
              referrerPolicy="no-referrer"
              className="w-14 h-14 object-contain mix-blend-screen shrink-0"
            />
            <span className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#FBEFD9]">
              SolarCast <span className="text-[#F5B642]">Chennai</span>
            </span>
          </a>

          <nav
            aria-label="Dashboard sections"
            className="flex flex-wrap items-center gap-2 sm:gap-3"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="px-3 py-1.5 rounded-full text-xs font-medium text-[#C9B38F] hover:text-[#FFD27A] bg-[rgba(22,13,6,0.58)] border border-[rgba(245,182,66,0.2)] hover:border-[rgba(245,182,66,0.45)] transition-colors whitespace-nowrap shrink-0"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <span className="px-3.5 py-1.5 rounded-full text-xs font-medium text-[#FFD27A] bg-[rgba(22,13,6,0.74)] border border-[rgba(245,182,66,0.28)] whitespace-nowrap shrink-0">
            Data: NASA POWER
          </span>
        </header>

        {/* 2. Hero text */}
        <section className="pt-4 pb-8 sm:pt-8 sm:pb-10">
          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-[#FBEFD9] text-balance max-w-3xl leading-[1.12]">
            When does Chennai&apos;s sun pay off most?
          </h1>
          <p className="mt-3 text-sm sm:text-base text-[#C9B38F] max-w-2xl">
            12-month solar irradiance, rooftop PV generation, and monsoon timing for Chennai (13.08° N, 80.27° E).
          </p>
        </section>

        {/* Sample data banner shown when /forecast.json fetch fails */}
        {errorMessage && (
          <div
            role="status"
            className="mb-5 solar-card px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[#C9B38F]"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => void loadStaticForecast()}
              disabled={isLoading}
              className="px-3 py-1.5 rounded-lg bg-[rgba(245,182,66,0.14)] hover:bg-[rgba(245,182,66,0.24)] border border-[rgba(245,182,66,0.35)] text-[#FFD27A] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {isLoading ? 'Loading...' : 'Retry'}
            </button>
          </div>
        )}

        {/* 3 & 4. Main Layout: 300px Sidebar + Right Analytics Column */}
        <main
          id="forecast"
          className="flex flex-col lg:flex-row items-start gap-6"
        >
          <SystemSidebar
            params={params}
            isLoading={isLoading}
            onChange={setParams}
            onSubmit={handleSubmit}
            onReset={handleReset}
          />

          <div className="w-full min-w-0 flex-1 space-y-5">
            <KpiRow kpis={forecast.kpis} isLoading={isLoading} />
            <IrradianceLineChart monthly={forecast.monthly} />
            <GenerationBarChart
              monthly={forecast.monthly}
              peakMonths={peakMonthNames}
            />
            <InsightsRow
              bestMonths={forecast.best_months}
              lowMonths={forecast.low_months}
              monthly={forecast.monthly}
              models={forecast.models}
              activeModel={params.model}
              evalSplit={evalSplit}
              onEvalSplitChange={setEvalSplit}
            />
          </div>
        </main>

        {/* 5. Footer */}
        <footer className="mt-10 pt-6 border-t border-[rgba(245,182,66,0.16)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#C9B38F]">
          <p>NASA POWER is satellite-derived at ~0.5 degree resolution.</p>
          <p className="tabular-nums">
            {source === 'static'
              ? `Static forecast snapshot (${staticPayload.generated_at})`
              : `Sample fallback data (${staticPayload.generated_at})`}
          </p>
        </footer>
      </div>
    </div>
  );
}
