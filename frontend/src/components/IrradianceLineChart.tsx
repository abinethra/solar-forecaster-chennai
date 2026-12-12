import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { MonthlyPoint } from '../types/forecast';

interface IrradianceLineChartProps {
  monthly: MonthlyPoint[];
}

interface ChartDatum extends MonthlyPoint {
  band: [number, number];
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ChartDatum }>;
}

function IrradianceTooltip({ active, payload }: CustomTooltipProps) {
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
        Irradiance: <span className="font-semibold">{item.irradiance.toFixed(2)}</span> kWh/m²/day
      </p>
      <p className="text-[#C9B38F] tabular-nums">
        90% band: {item.lower.toFixed(2)} – {item.upper.toFixed(2)}
      </p>
      <p className="text-[#C9B38F] tabular-nums mt-0.5">
        Est. generation: {item.generation_kwh.toLocaleString('en-IN')} kWh
      </p>
    </div>
  );
}

export function IrradianceLineChart({ monthly }: IrradianceLineChartProps) {
  const chartData: ChartDatum[] = monthly.map((item) => ({
    ...item,
    band: [item.lower, item.upper],
  }));

  const hasMonsoonSpan =
    monthly.some((m) => m.month === 'Oct') && monthly.some((m) => m.month === 'Dec');

  return (
    <section id="monsoon-dip" className="solar-card p-5 sm:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#FBEFD9]">
            12-month solar irradiance forecast
          </h2>
          <p className="text-xs text-[#C9B38F] mt-0.5">
            Monthly mean GHI (kWh/m²/day) with 90% prediction interval
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-[#C9B38F] shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-[#FFD27A] inline-block" />
            Forecast GHI
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2.5 rounded-xs bg-[#F5B642]/25 border border-[#F5B642]/40 inline-block" />
            90% interval
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-2.5 rounded-xs bg-[#64748B]/35 border border-[#64748B]/60 inline-block" />
            NE monsoon
          </span>
        </div>
      </div>

      <div className="w-full h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={chartData}
            margin={{ top: 14, right: 16, left: -8, bottom: 4 }}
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
              domain={['auto', 'auto']}
              stroke="#C9B38F"
              tick={{ fill: '#C9B38F', fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              unit=" kWh"
              width={64}
            />
            <Tooltip content={<IrradianceTooltip />} />

            {hasMonsoonSpan && (
              <ReferenceArea
                x1="Oct"
                x2="Dec"
                fill="#64748B"
                fillOpacity={0.22}
                stroke="#64748B"
                strokeOpacity={0.45}
                strokeDasharray="3 3"
                label={{
                  value: 'NE monsoon dip',
                  position: 'insideTop',
                  fill: '#C9B38F',
                  fontSize: 11,
                  fontWeight: 600,
                }}
              />
            )}

            <Area
              type="monotone"
              dataKey="band"
              stroke="none"
              fill="#F5B642"
              fillOpacity={0.18}
              isAnimationActive={false}
            />

            <Line
              type="monotone"
              dataKey="irradiance"
              stroke="#FFD27A"
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: '#F5B642', stroke: '#0B0603', strokeWidth: 1.5 }}
              activeDot={{ r: 5.5, fill: '#FFD27A', stroke: '#0B0603', strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
