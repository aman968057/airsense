import { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { HourlyDataPoint } from '../types/airSense';
import { getAqiCategory } from '../utils/aqi';

interface ForecastPanelProps {
  hourly24h: HourlyDataPoint[];
  currentUsAqi: number;
  activeHourIndex: number;
  onSelectHour?: (hourIndex: number) => void;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: HourlyDataPoint }>;
}

function ForecastTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  const cat = getAqiCategory(point.usAqi);

  return (
    <div className="rounded-lg border border-white/15 bg-[#0B111C]/95 px-3 py-2 text-xs shadow-xl backdrop-blur-md">
      <div className="font-mono text-[11px] text-slate-400">
        +{point.index}h · {point.fullTimeLabel}
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="font-mono text-sm font-bold tabular-nums" style={{ color: cat.color }}>
          AQI {point.usAqi}
        </span>
        <span className="text-slate-200">{cat.shortLabel}</span>
      </div>
      <div className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
        PM2.5 {point.pm25.toFixed(1)} µg/m³ · Wind {point.windSpeedKmh.toFixed(1)} km/h
      </div>
    </div>
  );
}

export function ForecastPanel({
  hourly24h,
  currentUsAqi,
  activeHourIndex,
  onSelectHour,
}: ForecastPanelProps) {
  const { bestHour, worstHour } = useMemo(() => {
    if (!hourly24h.length) {
      return { bestHour: null, worstHour: null };
    }
    let best = hourly24h[0];
    let worst = hourly24h[0];
    for (const point of hourly24h) {
      if (point.usAqi < best.usAqi) best = point;
      if (point.usAqi > worst.usAqi) worst = point;
    }
    return { bestHour: best, worstHour: worst };
  }, [hourly24h]);

  const currentCategory = getAqiCategory(currentUsAqi);
  const activePoint = hourly24h[activeHourIndex];

  if (!hourly24h.length || !bestHour || !worstHour) {
    return null;
  }

  const bestCat = getAqiCategory(bestHour.usAqi);
  const worstCat = getAqiCategory(worstHour.usAqi);

  return (
    <section
      aria-label="24-hour forecast and health advice"
      className="border-t border-white/10 pt-4 space-y-3.5"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-display text-sm font-semibold text-slate-100">
          24-Hour AQI Forecast
        </h2>
        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
          US AQI trend
        </span>
      </div>

      {/* 24-hour AQI line chart */}
      <div className="rounded-xl border border-white/10 bg-white/[0.03] px-2 pt-3 pb-1">
        <div className="h-[168px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={hourly24h}
              margin={{ top: 6, right: 10, left: -16, bottom: 2 }}
              onClick={(state) => {
                if (state && typeof state.activeTooltipIndex === 'number' && onSelectHour) {
                  onSelectHour(state.activeTooltipIndex);
                }
              }}
            >
              <CartesianGrid
                stroke="rgba(255, 255, 255, 0.06)"
                vertical={false}
              />
              <XAxis
                dataKey="hourLabel"
                stroke="rgba(148, 163, 184, 0.5)"
                tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                interval={5}
              />
              <YAxis
                stroke="rgba(148, 163, 184, 0.5)"
                tick={{ fill: '#94A3B8', fontSize: 10, fontFamily: 'JetBrains Mono' }}
                tickLine={false}
                axisLine={false}
                domain={['dataMin - 10', 'dataMax + 15']}
              />
              <Tooltip content={<ForecastTooltip />} />
              {activePoint && (
                <ReferenceLine
                  x={activePoint.hourLabel}
                  stroke="#22D3EE"
                  strokeDasharray="3 3"
                  strokeOpacity={0.75}
                />
              )}
              <Line
                type="monotone"
                dataKey="usAqi"
                stroke="#22D3EE"
                strokeWidth={2.25}
                dot={false}
                activeDot={{ r: 4, fill: '#22D3EE', stroke: '#070B12', strokeWidth: 2 }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Best & worst times to go outside */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onSelectHour?.(bestHour.index)}
          className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-cyan-400"
        >
          <div className="text-[11px] font-medium text-emerald-400">
            Best time outside
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-mono text-base font-semibold text-slate-100 tabular-nums">
              {bestHour.hourLabel}
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums" style={{ color: bestCat.color }}>
              AQI {bestHour.usAqi}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">{bestCat.shortLabel}</div>
        </button>

        <button
          type="button"
          onClick={() => onSelectHour?.(worstHour.index)}
          className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-cyan-400"
        >
          <div className="text-[11px] font-medium text-rose-400">
            Worst time outside
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="font-mono text-base font-semibold text-slate-100 tabular-nums">
              {worstHour.hourLabel}
            </span>
            <span className="font-mono text-xs font-semibold tabular-nums" style={{ color: worstCat.color }}>
              AQI {worstHour.usAqi}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400">{worstCat.shortLabel}</div>
        </button>
      </div>

      {/* One-line health advice */}
      <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
        <p className="text-xs leading-relaxed text-slate-200">
          <span className="font-semibold" style={{ color: currentCategory.color }}>
            Health advice:{' '}
          </span>
          {currentCategory.healthAdvice}
        </p>
      </div>
    </section>
  );
}
