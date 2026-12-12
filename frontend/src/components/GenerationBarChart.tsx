import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MonthlyPoint } from '../types/forecast';

interface GenerationBarChartProps {
  monthly: MonthlyPoint[];
  peakMonths: string[];
}

interface BarTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: MonthlyPoint }>;
}

function GenerationTooltip({ active, payload }: BarTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  const item = payload[0].payload;
  return (
    <div className="rounded-xl bg-[#0B0603]/95 border border-[rgba(245,182,66,0.35)] px-3.5 py-2.5 text-xs shadow-xl">
      <p className="font-display font-semibold text-[#FFD27A] mb-1">
        {item.month} {item.is_monsoon ? '· NE Monsoon' : ''}
      </p>
      <p className="text-[#FBEFD9] tabular-nums">
        Generation:{' '}
        <span className="font-semibold">
          {item.generation_kwh.toLocaleString('en-IN')} kWh
        </span>
      </p>
      <p className="text-[#C9B38F] tabular-nums">
        Mean GHI: {item.irradiance.toFixed(2)} kWh/m²/day
      </p>
    </div>
  );
}

export function GenerationBarChart({ monthly, peakMonths }: GenerationBarChartProps) {
  const peakSet = new Set(peakMonths.slice(0, 3));

  const getBarColor = (item: MonthlyPoint): string => {
    if (item.is_monsoon) {
      return '#64748B';
    }
    if (peakSet.has(item.month)) {
      return '#FFD27A';
    }
    return '#D98E1F';
  };

  return (
    <section id="monthly-generation" className="solar-card p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#FBEFD9]">
            Monthly PV energy generation
          </h2>
          <p className="text-xs text-[#C9B38F] mt-0.5">
            Estimated rooftop output (kWh) highlighting peak summer and monsoon months
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-[#C9B38F] shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#FFD27A] inline-block" />
            Peak (Top 3)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#D98E1F] inline-block" />
            Other months
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#64748B] inline-block" />
            NE monsoon
          </span>
        </div>
      </div>

      <div className="w-full h-[270px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={monthly}
            margin={{ top: 10, right: 16, left: -4, bottom: 4 }}
          >
            <CartesianGrid
              stroke="rgba(245, 182, 66, 0.12)"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="month"
              stroke="#C9B38F"
              tick={{ fill: '#C9B38F', fontSize: 12 }}
              axisLine={{ stroke: 'rgba(245, 182, 66, 0.2)' }}
              tickLine={false}
            />
            <YAxis
              stroke="#C9B38F"
              tick={{ fill: '#C9B38F', fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              width={56}
            />
            <Tooltip
              content={<GenerationTooltip />}
              cursor={{ fill: 'rgba(245, 182, 66, 0.08)' }}
            />
            <Bar dataKey="generation_kwh" radius={[6, 6, 0, 0]} isAnimationActive={false}>
              {monthly.map((entry) => (
                <Cell key={entry.month} fill={getBarColor(entry)} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
