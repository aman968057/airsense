import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, LocateFixed, MapPin, RefreshCw, RotateCcw } from 'lucide-react';
import { AirMap } from './components/AirMap';
import { DispersionControls } from './components/DispersionControls';
import { ForecastPanel } from './components/ForecastPanel';
import { PollutantCards } from './components/PollutantCards';
import {
  fetchAirSenseData,
  fetchStationReadings,
  MONITORING_STATIONS,
} from './services/openMeteo';
import { AirSenseData, Coordinates, StationReading } from './types/airSense';
import { DEFAULT_LOCATION, formatCoordinates, getAqiCategory } from './utils/aqi';

export default function App() {
  const [coordinates, setCoordinates] = useState<Coordinates>(DEFAULT_LOCATION);
  const [data, setData] = useState<AirSenseData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [isMobilePanelOpen, setIsMobilePanelOpen] = useState<boolean>(true);

  // Multi-location station markers and user's current position on the map
  const [stations, setStations] = useState<StationReading[]>([]);
  const [stationsLoading, setStationsLoading] = useState<boolean>(true);
  const [userLocation, setUserLocation] = useState<{ lat: number; lon: number } | null>(null);

  // Feature 2: 24-hour dispersion timeline state
  const [hourIndex, setHourIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const abortControllerRef = useRef<AbortController | null>(null);

  const loadData = useCallback(async (target: Coordinates) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsLoading(true);
    setError(null);

    try {
      const result = await fetchAirSenseData(target, controller.signal);
      setData(result);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to reach Open-Meteo services.');
    } finally {
      if (abortControllerRef.current === controller) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadData(coordinates);
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [coordinates, loadData]);

  // Fetch live AQI markers for monitoring stations via Open-Meteo
  useEffect(() => {
    const controller = new AbortController();
    setStationsLoading(true);

    fetchStationReadings(MONITORING_STATIONS, controller.signal)
      .then((readings) => {
        setStations(readings);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        console.warn('Station markers fetch error:', err);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setStationsLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  // Passively detect user's current location for the map marker if permission is available
  useEffect(() => {
    if (!('geolocation' in navigator)) return;

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserLocation({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
        });
      },
      () => {
        // Silent fallback when geolocation isn't granted on initial load
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 120000 },
    );
  }, []);

  // Smoothly animate the 24-hour dispersion plume when playing
  useEffect(() => {
    if (!isPlaying || !data?.hourly24h.length) return;

    const maxIndex = data.hourly24h.length - 1;
    const timer = window.setInterval(() => {
      setHourIndex((prev) => (prev >= maxIndex ? 0 : prev + 1));
    }, 600);

    return () => window.clearInterval(timer);
  }, [isPlaying, data]);

  const handleSelectMapLocation = useCallback((lat: number, lon: number) => {
    setGeoError(null);
    setIsPlaying(false);
    setHourIndex(0);
    setCoordinates({
      lat,
      lon,
      label: 'Selected Location',
    });
  }, []);

  const handleSelectStation = useCallback((station: StationReading) => {
    setGeoError(null);
    setIsPlaying(false);
    setHourIndex(0);
    setCoordinates({
      lat: station.lat,
      lon: station.lon,
      label: station.name,
    });
  }, []);

  const handleUseMyLocation = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGeoError('Geolocation is not supported by your browser.');
      return;
    }

    setIsLocating(true);
    setGeoError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        setIsLocating(false);
        setIsPlaying(false);
        setHourIndex(0);
        setUserLocation({ lat, lon });
        setCoordinates({
          lat,
          lon,
          label: 'Your Location',
        });
      },
      (geoErr) => {
        setIsLocating(false);
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setGeoError('Location permission denied. Click anywhere on the map instead.');
        } else {
          setGeoError('Could not determine your position. Click the map to inspect a point.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }, []);

  const handleResetToDefault = useCallback(() => {
    setGeoError(null);
    setIsPlaying(false);
    setHourIndex(0);
    setCoordinates(DEFAULT_LOCATION);
  }, []);

  const handleSliderChange = useCallback((nextHour: number) => {
    setIsPlaying(false);
    setHourIndex(nextHour);
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (!data?.hourly24h.length) return;
    setIsPlaying((prev) => {
      if (!prev && hourIndex >= data.hourly24h.length - 1) {
        setHourIndex(0);
      }
      return !prev;
    });
  }, [data, hourIndex]);

  const handleResetTimeline = useCallback(() => {
    setIsPlaying(false);
    setHourIndex(0);
  }, []);

  const isDefaultLocation =
    Math.abs(coordinates.lat - DEFAULT_LOCATION.lat) < 0.001 &&
    Math.abs(coordinates.lon - DEFAULT_LOCATION.lon) < 0.001;

  const currentAqiCat = data ? getAqiCategory(data.current.usAqi) : null;
  const displayCoordinates =
    data &&
    Math.abs(data.coordinates.lat - coordinates.lat) < 0.0001 &&
    Math.abs(data.coordinates.lon - coordinates.lon) < 0.0001
      ? data.coordinates
      : coordinates;

  return (
    <div className="relative h-screen min-h-[450px] w-screen overflow-hidden bg-[#070B12] text-slate-100">
      {/* Full-screen interactive OpenFreeMap + MapLibre GL JS map */}
      <main className="h-full min-h-[450px] w-full" aria-label="Interactive air quality map">
        <AirMap
          coordinates={displayCoordinates}
          currentConditions={data?.current ?? null}
          timezoneAbbreviation={data?.timezoneAbbreviation ?? 'Local'}
          hourly24h={data?.hourly24h ?? []}
          hourIndex={hourIndex}
          stations={stations}
          userLocation={userLocation}
          isLoading={isLoading}
          stationsLoading={stationsLoading}
          onSelectLocation={handleSelectMapLocation}
          onSelectStation={handleSelectStation}
        />
      </main>

      {/* Top-left floating bar: brand + location actions */}
      <header className="pointer-events-none absolute top-3 left-3 right-3 z-[1000] flex flex-wrap items-center justify-between gap-2.5 sm:top-4 sm:left-4 sm:right-4 lg:right-auto">
        <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-white/12 bg-[#0B111C]/90 px-4 py-2 shadow-xl backdrop-blur-xl">
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            AirSense
          </span>
          <span className="hidden sm:inline text-xs text-slate-300 whitespace-nowrap">
            Click marker or map to sample air quality
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {!isDefaultLocation && (
            <button
              type="button"
              onClick={handleResetToDefault}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/12 bg-[#0B111C]/90 px-3 py-2 text-xs font-medium text-slate-200 shadow-xl backdrop-blur-xl transition-colors hover:bg-slate-800/95 focus-visible:outline-2 focus-visible:outline-cyan-400 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Jaipur</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleUseMyLocation}
            disabled={isLocating}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-cyan-400/35 bg-[#0B111C]/90 px-3.5 py-2 text-xs font-semibold text-cyan-300 shadow-xl backdrop-blur-xl transition-colors hover:bg-slate-900 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-cyan-400 whitespace-nowrap shrink-0"
          >
            <LocateFixed
              className={`h-3.5 w-3.5 ${isLocating ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isLocating ? 'Locating…' : 'Use my location'}</span>
          </button>
        </div>
      </header>

      {/* Glass-style side panel (right rail on desktop, collapsible bottom sheet on mobile) */}
      <aside
        aria-label="Air quality, dispersion predictor, and forecast details"
        className="absolute inset-x-3 bottom-3 z-[1000] flex max-h-[60vh] flex-col rounded-2xl border border-white/12 bg-[#0B111C]/90 shadow-2xl backdrop-blur-xl transition-all duration-200 lg:inset-x-auto lg:top-4 lg:right-4 lg:bottom-4 lg:max-h-none lg:w-[410px]"
      >
        {/* Panel header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
              <span className="truncate">{displayCoordinates.label}</span>
              {!isMobilePanelOpen && data && currentAqiCat && (
                <span
                  className="ml-2 font-mono text-xs font-semibold tabular-nums lg:hidden"
                  style={{ color: currentAqiCat.color }}
                >
                  AQI {data.current.usAqi}
                </span>
              )}
            </div>
            <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
              {formatCoordinates(coordinates.lat, coordinates.lon)}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsMobilePanelOpen((prev) => !prev)}
            aria-label={isMobilePanelOpen ? 'Collapse panel' : 'Expand panel'}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 transition-colors hover:bg-white/10 lg:hidden"
          >
            {isMobilePanelOpen ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Panel body */}
        <div
          className={`glass-scroll flex-1 overflow-y-auto px-5 py-4 space-y-5 ${
            isMobilePanelOpen ? 'block' : 'hidden lg:block'
          }`}
        >
          {geoError && (
            <div
              role="status"
              className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200"
            >
              {geoError}
            </div>
          )}

          {isLoading && !data ? (
            <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading air quality data">
              <div className="flex items-end justify-between">
                <div className="space-y-2">
                  <div className="h-3 w-28 rounded bg-white/10" />
                  <div className="h-9 w-36 rounded bg-white/10" />
                </div>
                <div className="h-8 w-24 rounded bg-white/10" />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div className="h-20 rounded-xl bg-white/10" />
                <div className="h-20 rounded-xl bg-white/10" />
                <div className="h-20 rounded-xl bg-white/10" />
              </div>
              <div className="h-36 rounded-xl bg-white/10" />
              <div className="h-44 rounded-xl bg-white/10" />
            </div>
          ) : error ? (
            <div className="space-y-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4">
              <p className="text-sm font-medium text-rose-200">Unable to load air quality data</p>
              <p className="text-xs text-rose-300/80">{error}</p>
              <button
                type="button"
                onClick={() => loadData(coordinates)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/20 px-3 py-1.5 text-xs font-medium text-rose-100 transition-colors hover:bg-rose-500/30"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : data ? (
            <div
              className={`space-y-5 transition-opacity duration-200 ${
                isLoading ? 'opacity-60' : 'opacity-100'
              }`}
            >
              <PollutantCards
                current={data.current}
                timezoneAbbreviation={data.timezoneAbbreviation}
                dataSource={data.dataSource}
              />

              <DispersionControls
                originLat={coordinates.lat}
                originLon={coordinates.lon}
                hourly24h={data.hourly24h}
                hourIndex={hourIndex}
                isPlaying={isPlaying}
                onChangeHour={handleSliderChange}
                onTogglePlay={handleTogglePlay}
                onReset={handleResetTimeline}
              />

              <ForecastPanel
                hourly24h={data.hourly24h}
                currentUsAqi={data.current.usAqi}
                activeHourIndex={hourIndex}
                onSelectHour={handleSliderChange}
              />
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
