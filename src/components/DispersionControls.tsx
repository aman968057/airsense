import { Pause, Play, RotateCcw } from 'lucide-react';
import { HourlyDataPoint } from '../types/airSense';
import { formatCompassDirection, getAqiCategory } from '../utils/aqi';
import { computeDispersionAtHour, getDriftBearing } from '../utils/dispersion';

interface DispersionControlsProps {
  originLat: number;
  originLon: number;
  hourly24h: HourlyDataPoint[];
  hourIndex: number;
  isPlaying: boolean;
  onChangeHour: (hour: number) => void;
  onTogglePlay: () => void;
  onReset: () => void;
}

export function DispersionControls({
  originLat,
  originLon,
  hourly24h,
  hourIndex,
  isPlaying,
  onChangeHour,
  onTogglePlay,
  onReset,
}: DispersionControlsProps) {
  const activeHour = hourly24h[hourIndex] ?? hourly24h[0];
  if (!activeHour) return null;

  const dispersion = computeDispersionAtHour(
    { lat: originLat, lon: originLon },
    hourly24h,
    hourIndex,
  );

  const driftDeg = getDriftBearing(activeHour.windDirectionDeg);
  const fromDir = formatCompassDirection(activeHour.windDirectionDeg);
  const toDir = formatCompassDirection(driftDeg);
  const aqiCat = getAqiCategory(activeHour.usAqi);

  return (
    <section
      aria-label="Dispersion predictor"
      className="border-t border-white/10 pt-4 space-y-3"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-display text-sm font-semibold text-slate-100">
          Dispersion Predictor
        </h2>
        <span className="text-[11px] font-medium text-slate-400">
          Simplified estimate
        </span>
      </div>

      {/* Slider + Play/Reset controls */}
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause dispersion animation' : 'Play dispersion animation'}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-500/15 px-3 text-xs font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/25 focus-visible:outline-2 focus-visible:outline-cyan-400 whitespace-nowrap"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Animate</span>
                </>
              )}
            </button>

            {hourIndex > 0 && (
              <button
                type="button"
                onClick={onReset}
                aria-label="Reset dispersion timeline to now"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 whitespace-nowrap"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Now</span>
              </button>
            )}
          </div>

          <div className="text-right font-mono text-xs tabular-nums">
            <span className="font-semibold text-cyan-300">+{hourIndex}h</span>
            <span className="mx-1.5 text-slate-500">·</span>
            <span className="text-slate-200">{activeHour.hourLabel}</span>
          </div>
        </div>

        <div>
          <input
            type="range"
            min={0}
            max={Math.max(0, hourly24h.length - 1)}
            step={1}
            value={hourIndex}
            onChange={(e) => onChangeHour(Number(e.target.value))}
            aria-label="24-hour pollution drift slider"
            className="airsense-slider w-full"
          />
          <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-400 tabular-nums">
            <span>Now</span>
            <span>+6h</span>
            <span>+12h</span>
            <span>+18h</span>
            <span>+23h</span>
          </div>
        </div>

        {/* Telemetry strip for active forecast hour */}
        <div className="grid grid-cols-3 gap-2 border-t border-white/10 pt-2.5 text-xs">
          <div>
            <div className="text-[11px] text-slate-400">Wind Drift</div>
            <div className="mt-0.5 font-mono font-medium text-slate-100 tabular-nums">
              {fromDir} → {toDir}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Speed</div>
            <div className="mt-0.5 font-mono font-medium text-slate-100 tabular-nums">
              {activeHour.windSpeedKmh.toFixed(1)} km/h
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">Plume Reach</div>
            <div className="mt-0.5 font-mono font-medium text-slate-100 tabular-nums">
              {dispersion.cumulativeDistanceKm.toFixed(0)} km
            </div>
          </div>
        </div>

        <p className="text-[11px] text-slate-400 font-mono tabular-nums">
          Hour +{hourIndex} AQI:{' '}
          <span style={{ color: aqiCat.color }} className="font-semibold">
            {activeHour.usAqi}
          </span>{' '}
          ({aqiCat.shortLabel}) · Wind from {activeHour.windDirectionDeg}° pushes plume toward {driftDeg}°
        </p>
      </div>
    </section>
  );
}
