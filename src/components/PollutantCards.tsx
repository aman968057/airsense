import { Wind } from 'lucide-react';
import { CurrentConditions } from '../types/airSense';
import { formatCompassDirection, getAqiCategory } from '../utils/aqi';

interface PollutantCardsProps {
  current: CurrentConditions;
  timezoneAbbreviation: string;
  dataSource?: 'WAQI' | 'Open-Meteo';
}

export function PollutantCards({
  current,
  timezoneAbbreviation,
  dataSource = 'Open-Meteo',
}: PollutantCardsProps) {
  const category = getAqiCategory(current.usAqi);
  const windFromCompass = formatCompassDirection(current.windDirectionDeg);
  const driftToDeg = (current.windDirectionDeg + 180) % 360;
  const driftToCompass = formatCompassDirection(driftToDeg);

  const pollutants = [
    {
      id: 'pm25',
      label: 'PM2.5',
      sublabel: 'Fine particles',
      value: current.pm25.toFixed(1),
      unit: 'µg/m³',
    },
    {
      id: 'pm10',
      label: 'PM10',
      sublabel: 'Coarse dust',
      value: current.pm10.toFixed(1),
      unit: 'µg/m³',
    },
    {
      id: 'no2',
      label: 'NO₂',
      sublabel: 'Nitrogen dioxide',
      value: current.no2.toFixed(1),
      unit: 'µg/m³',
    },
  ];

  return (
    <section aria-label="Current Air Quality" className="space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-400">US Air Quality Index</p>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span
              className="font-mono text-4xl font-bold tracking-tight tabular-nums"
              style={{ color: category.color }}
            >
              {current.usAqi}
            </span>
            <span className="text-sm font-semibold text-slate-100">{category.label}</span>
          </div>
        </div>

        <div className="text-right">
          <div className="inline-flex items-center gap-1.5 text-xs text-slate-400">
            <Wind className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            <span className="font-mono tabular-nums text-slate-200">
              {current.windSpeedKmh.toFixed(1)} km/h
            </span>
          </div>
          <p className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
            From {windFromCompass} ({current.windDirectionDeg}°) · Drift {driftToCompass}
          </p>
        </div>
      </div>

      {/* Pollutant grid: single-elevation hairline cards */}
      <div className="grid grid-cols-3 gap-2.5">
        {pollutants.map((item) => (
          <div
            key={item.id}
            className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 transition-colors hover:bg-white/[0.05]"
          >
            <div className="text-xs font-medium text-slate-300">{item.label}</div>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="font-mono text-lg font-semibold text-slate-50 tabular-nums">
                {item.value}
              </span>
              <span className="font-mono text-[10px] text-slate-400">{item.unit}</span>
            </div>
            <div className="mt-0.5 truncate text-[11px] text-slate-400">{item.sublabel}</div>
          </div>
        ))}
      </div>

      <p className="text-[11px] text-slate-400 font-mono tabular-nums">
        Updated {current.time.split('T')[1]?.slice(0, 5) || current.time} {timezoneAbbreviation} ·{' '}
        {dataSource === 'WAQI' ? 'WAQI Station + Open-Meteo' : 'Open-Meteo'}
      </p>
    </section>
  );
}
