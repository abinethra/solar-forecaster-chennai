import { ForecastKpis } from '../types/forecast';

interface KpiRowProps {
  kpis: ForecastKpis;
  isLoading: boolean;
}

export function KpiRow({ kpis, isLoading }: KpiRowProps) {
  const cards = [
    {
      label: 'Yearly output',
      value: `${kpis.yearly_kwh.toLocaleString('en-IN', {
        maximumFractionDigits: 0,
      })} kWh`,
      detail: '12-month projected PV yield',
      highlight: false,
    },
    {
      label: 'Best month',
      value: kpis.best_month,
      detail: `${kpis.best_month_irradiance.toFixed(2)} kWh/m²/day peak`,
      highlight: true,
    },
    {
      label: 'Yearly savings',
      value: `₹${kpis.yearly_savings_inr.toLocaleString('en-IN', {
        maximumFractionDigits: 0,
      })}`,
      detail: `Payback: ${kpis.payback_years.toFixed(1)} yrs`,
      highlight: false,
    },
    {
      label: 'CO₂ avoided',
      value: `${kpis.co2_tonnes.toFixed(2)} t`,
      detail: '0.82 kg CO₂/kWh grid offset',
      highlight: false,
    },
  ];

  return (
    <section
      aria-label="Solar forecast key metrics"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
    >
      {cards.map((card) => (
        <div
          key={card.label}
          className={`solar-card p-5 transition-opacity duration-200 ${
            isLoading ? 'opacity-65' : 'opacity-100'
          }`}
        >
          <p className="text-xs font-medium text-[#C9B38F]">{card.label}</p>
          <p
            className={`font-display text-2xl sm:text-[26px] font-bold mt-2 tabular-nums tracking-tight ${
              card.highlight ? 'text-[#FFD27A]' : 'text-[#FBEFD9]'
            }`}
          >
            {card.value}
          </p>
          <p className="text-xs text-[#C9B38F] mt-1.5 tabular-nums">{card.detail}</p>
        </div>
      ))}
    </section>
  );
}
