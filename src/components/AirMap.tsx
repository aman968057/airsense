import { useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type ErrorEvent as MapLibreErrorEvent,
  type GeoJSONSource,
  type MapMouseEvent,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { RefreshCw } from 'lucide-react';
import {
  Coordinates,
  CurrentConditions,
  HourlyDataPoint,
  StationReading,
} from '../types/airSense';
import { formatCoordinates, getAqiCategory } from '../utils/aqi';
import {
  computeDispersionAtHour,
  createGeodesicCircleCoords,
} from '../utils/dispersion';

// Configure MapLibre GL JS v6 worker URL for Vite bundling
setWorkerUrl(workerUrl);

const OPENFREEMAP_LIBERTY_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

interface AirMapProps {
  coordinates: Coordinates;
  currentConditions: CurrentConditions | null;
  timezoneAbbreviation: string;
  hourly24h: HourlyDataPoint[];
  hourIndex: number;
  stations: StationReading[];
  userLocation: { lat: number; lon: number } | null;
  isLoading: boolean;
  stationsLoading: boolean;
  onSelectLocation: (lat: number, lon: number) => void;
  onSelectStation: (station: StationReading) => void;
}

function isWebGLSupported(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext('experimental-webgl', { failIfMajorPerformanceCaveat: false });
    if (!gl) return false;
    if ('getExtension' in gl) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    return true;
  } catch {
    return false;
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatPopupMeasurementTime(isoTime: string, tz: string): string {
  const [datePart, timePart = '00:00'] = isoTime.split('T');
  if (!datePart) return `${isoTime} ${tz}`;
  const parts = datePart.split('-');
  if (parts.length !== 3) return `${timePart.slice(0, 5)} ${tz}`;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
  const day = parseInt(parts[2], 10);
  return `${months[monthIdx]} ${day}, ${timePart.slice(0, 5)} ${tz}`;
}

function buildMarkerPopupHtml(params: {
  name: string;
  lat: number;
  lon: number;
  usAqi: number;
  pm25: number;
  pm10: number;
  measurementTime: string;
}): string {
  const cat = getAqiCategory(params.usAqi);
  const badgeTextColor = params.usAqi > 50 && params.usAqi <= 100 ? '#FACC15' : cat.color;

  return `
    <div style="min-width: 210px; font-family: 'DM Sans', system-ui, sans-serif;">
      <div style="font-size: 13px; font-weight: 700; color: #F8FAFC; line-height: 1.3;">
        ${escapeHtml(params.name)}
      </div>
      <div style="margin-top: 2px; font-family: 'JetBrains Mono', monospace; font-size: 10px; color: #94A3B8;">
        ${escapeHtml(formatCoordinates(params.lat, params.lon))}
      </div>
      <div style="margin-top: 8px; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.1); display: flex; align-items: baseline; justify-content: space-between; gap: 8px;">
        <span style="font-family: 'JetBrains Mono', monospace; font-size: 18px; font-weight: 700; color: ${badgeTextColor};">
          AQI ${params.usAqi}
        </span>
        <span style="font-size: 11px; font-weight: 600; color: #E2E8F0; text-align: right;">
          ${escapeHtml(cat.label)}
        </span>
      </div>
      <div style="margin-top: 8px; display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
        <div style="background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08); border-radius: 6px; padding: 5px 7px;">
          <div style="font-size: 10px; color: #94A3B8;">PM2.5</div>
          <div style="font-family: 'JetBrains Mono', monospace; font-size: 12px; font-weight: 600; color: #F8FAFC;">
            ${params.pm25.toFixed(1)} <span style="font-size: 9px; color: #94A3B8;">µg/m³</span>
          </div>
        </div>
        <div style="background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.08); border-radius: 6px; padding: 5px 7px;">
          <div style="font-size: 10px; color: #94A3B8;">PM10</div>
          <div style="font-family: 'JetBrains Mono', monospace; font-size: 12px; font-weight: 600; color: #F8FAFC;">
            ${params.pm10.toFixed(1)} <span style="font-size: 9px; color: #94A3B8;">µg/m³</span>
          </div>
        </div>
      </div>
      <div style="margin-top: 8px; font-family: 'JetBrains Mono', monospace; font-size: 10px; color: #94A3B8;">
        Measured: ${escapeHtml(params.measurementTime)}
      </div>
    </div>
  `;
}

function createEmptyFeatureCollection(): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

function ensureDispersionLayers(map: MapLibreMap) {
  if (!map.getSource('dispersion-cone')) {
    map.addSource('dispersion-cone', {
      type: 'geojson',
      data: createEmptyFeatureCollection(),
    });
  }
  if (!map.getSource('dispersion-outer')) {
    map.addSource('dispersion-outer', {
      type: 'geojson',
      data: createEmptyFeatureCollection(),
    });
  }
  if (!map.getSource('dispersion-inner')) {
    map.addSource('dispersion-inner', {
      type: 'geojson',
      data: createEmptyFeatureCollection(),
    });
  }
  if (!map.getSource('dispersion-line')) {
    map.addSource('dispersion-line', {
      type: 'geojson',
      data: createEmptyFeatureCollection(),
    });
  }

  if (!map.getLayer('dispersion-cone-fill')) {
    map.addLayer({
      id: 'dispersion-cone-fill',
      type: 'fill',
      source: 'dispersion-cone',
      paint: {
        'fill-color': ['coalesce', ['get', 'color'], '#22D3EE'],
        'fill-opacity': 0.22,
      },
    });
  }

  if (!map.getLayer('dispersion-outer-fill')) {
    map.addLayer({
      id: 'dispersion-outer-fill',
      type: 'fill',
      source: 'dispersion-outer',
      paint: {
        'fill-color': ['coalesce', ['get', 'color'], '#22D3EE'],
        'fill-opacity': 0.18,
      },
    });
  }

  if (!map.getLayer('dispersion-inner-fill')) {
    map.addLayer({
      id: 'dispersion-inner-fill',
      type: 'fill',
      source: 'dispersion-inner',
      paint: {
        'fill-color': ['coalesce', ['get', 'color'], '#22D3EE'],
        'fill-opacity': 0.28,
      },
    });
  }

  if (!map.getLayer('dispersion-inner-outline')) {
    map.addLayer({
      id: 'dispersion-inner-outline',
      type: 'line',
      source: 'dispersion-inner',
      paint: {
        'line-color': ['coalesce', ['get', 'color'], '#22D3EE'],
        'line-width': 1.5,
        'line-opacity': 0.75,
        'line-dasharray': [3, 3],
      },
    });
  }

  if (!map.getLayer('dispersion-trajectory-line')) {
    map.addLayer({
      id: 'dispersion-trajectory-line',
      type: 'line',
      source: 'dispersion-line',
      paint: {
        'line-color': '#0284C7',
        'line-width': 2.5,
        'line-opacity': 0.85,
        'line-dasharray': [2, 2],
      },
    });
  }
}

export function AirMap({
  coordinates,
  currentConditions,
  timezoneAbbreviation,
  hourly24h,
  hourIndex,
  stations,
  userLocation,
  isLoading,
  stationsLoading,
  onSelectLocation,
  onSelectStation,
}: AirMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const stationMarkersRef = useRef<Marker[]>([]);
  const activeMarkerRef = useRef<Marker | null>(null);
  const userMarkerRef = useRef<Marker | null>(null);
  const headMarkerRef = useRef<Marker | null>(null);
  const activePopupRef = useRef<Popup | null>(null);

  const onSelectLocationRef = useRef(onSelectLocation);
  const onSelectStationRef = useRef(onSelectStation);
  onSelectLocationRef.current = onSelectLocation;
  onSelectStationRef.current = onSelectStation;

  const isFirstViewportRef = useRef(true);

  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  // Initialize MapLibre GL JS only after container is mounted
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setIsMapLoaded(false);
    setMapError(null);

    if (!isWebGLSupported()) {
      setMapError('WebGL is disabled or unsupported in this browser. Enable WebGL to view the interactive map.');
      return;
    }

    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container,
        style: OPENFREEMAP_LIBERTY_STYLE,
        center: [coordinates.lon, coordinates.lat],
        zoom: 9.5,
        minZoom: 2,
        maxZoom: 18,
        attributionControl: { compact: true },
        canvasContextAttributes: {
          antialias: true,
          failIfMajorPerformanceCaveat: false,
        },
      });
    } catch (err) {
      console.error('MapLibre initialization error:', err);
      setMapError(err instanceof Error ? err.message : 'Failed to initialize MapLibre WebGL map.');
      return;
    }

    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: true }), 'bottom-left');

    const handleStyleLoad = () => {
      try {
        ensureDispersionLayers(map);
      } catch (err) {
        console.error('Error setting up dispersion layers:', err);
      }
    };

    const handleLoad = () => {
      try {
        ensureDispersionLayers(map);
        map.resize();
      } catch (err) {
        console.error('Error during MapLibre load:', err);
      } finally {
        setIsMapLoaded(true);
      }
    };

    const handleClick = (e: MapMouseEvent) => {
      activePopupRef.current?.remove();
      onSelectLocationRef.current(e.lngLat.lat, e.lngLat.lng);
    };

    const handleError = (e: MapLibreErrorEvent) => {
      const msg = e.error?.message || '';
      if (!msg.toLowerCase().includes('abort')) {
        console.warn('MapLibre event error:', msg || e);
      }
      if (!map.getStyle() && msg && !msg.toLowerCase().includes('abort')) {
        setMapError('Unable to load OpenFreeMap vector style. Please check network access and retry.');
      }
    };

    map.on('style.load', handleStyleLoad);
    map.on('load', handleLoad);
    map.on('click', handleClick);
    map.on('error', handleError);

    const resizeObserver = new ResizeObserver(() => {
      map.resize();
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      stationMarkersRef.current.forEach((m) => m.remove());
      stationMarkersRef.current = [];
      activeMarkerRef.current?.remove();
      activeMarkerRef.current = null;
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      headMarkerRef.current?.remove();
      headMarkerRef.current = null;
      activePopupRef.current?.remove();
      activePopupRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryToken]);

  // Smoothly pan/zoom map when selected coordinates change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (isFirstViewportRef.current) {
      isFirstViewportRef.current = false;
      return;
    }

    map.flyTo({
      center: [coordinates.lon, coordinates.lat],
      zoom: Math.max(map.getZoom(), 9.5),
      duration: 900,
      essential: true,
    });
  }, [coordinates.lat, coordinates.lon]);

  // Render user's current geolocation marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (userMarkerRef.current) {
      userMarkerRef.current.remove();
      userMarkerRef.current = null;
    }

    if (!userLocation) return;

    const el = document.createElement('div');
    el.setAttribute('aria-label', 'Your current location');
    el.title = 'Your current location';
    el.style.cssText = `
      position: relative;
      width: 24px;
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    `;
    el.innerHTML = `
      <span style="
        position: absolute;
        inset: 0;
        border-radius: 9999px;
        background: rgba(14, 165, 233, 0.28);
      "></span>
      <span style="
        position: relative;
        width: 12px;
        height: 12px;
        border-radius: 9999px;
        background: #0284C7;
        border: 2.5px solid #FFFFFF;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
      "></span>
    `;

    const popup = new Popup({ offset: 14 }).setHTML(`
      <div style="font-family: 'DM Sans', system-ui, sans-serif; font-size: 12px;">
        <div style="font-weight: 700; color: #F8FAFC;">Your Current Location</div>
        <div style="margin-top: 2px; font-family: 'JetBrains Mono', monospace; font-size: 10px; color: #94A3B8;">
          ${escapeHtml(formatCoordinates(userLocation.lat, userLocation.lon))}
        </div>
      </div>
    `);

    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      activePopupRef.current?.remove();
      activePopupRef.current = popup;
      onSelectLocationRef.current(userLocation.lat, userLocation.lon);
    });

    const marker = new Marker({ element: el })
      .setLngLat([userLocation.lon, userLocation.lat])
      .setPopup(popup)
      .addTo(map);

    userMarkerRef.current = marker;
  }, [userLocation, isMapLoaded]);

  // Render color-coded multi-location AQI markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    stationMarkersRef.current.forEach((m) => m.remove());
    stationMarkersRef.current = [];

    stations.forEach((station) => {
      const cat = getAqiCategory(station.usAqi);
      const isYellow = station.usAqi > 50 && station.usAqi <= 100;
      const isSelected =
        Math.abs(station.lat - coordinates.lat) < 0.002 &&
        Math.abs(station.lon - coordinates.lon) < 0.002;

      const el = document.createElement('button');
      el.type = 'button';
      el.setAttribute('aria-label', `${station.name}: AQI ${station.usAqi} (${cat.label})`);
      el.style.cssText = `
        position: relative;
        width: ${isSelected ? 44 : 36}px;
        height: ${isSelected ? 44 : 36}px;
        border-radius: 9999px;
        background: ${cat.color};
        color: ${isYellow ? '#0F172A' : '#FFFFFF'};
        border: 2.5px solid #FFFFFF;
        box-shadow: ${
          isSelected
            ? '0 0 0 4px rgba(34, 211, 238, 0.85), 0 6px 18px rgba(0, 0, 0, 0.5)'
            : '0 4px 12px rgba(0, 0, 0, 0.45)'
        };
        font-family: 'JetBrains Mono', monospace;
        font-variant-numeric: tabular-nums;
        font-size: ${isSelected ? 13 : 11}px;
        font-weight: 700;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: transform 140ms ease;
      `;
      el.textContent = String(station.usAqi);

      el.addEventListener('mouseenter', () => {
        el.style.transform = 'scale(1.1)';
      });
      el.addEventListener('mouseleave', () => {
        el.style.transform = 'scale(1)';
      });

      const popup = new Popup({ offset: 22, maxWidth: '280px' }).setHTML(
        buildMarkerPopupHtml({
          name: station.name,
          lat: station.lat,
          lon: station.lon,
          usAqi: station.usAqi,
          pm25: station.pm25,
          pm10: station.pm10,
          measurementTime: `${station.measurementTime} ${station.timezoneAbbreviation}`,
        }),
      );

      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        activePopupRef.current?.remove();
        activePopupRef.current = popup;
        popup.setLngLat([station.lon, station.lat]).addTo(map);
        onSelectStationRef.current(station);
      });

      const marker = new Marker({ element: el })
        .setLngLat([station.lon, station.lat])
        .addTo(map);

      stationMarkersRef.current.push(marker);
    });
  }, [stations, coordinates.lat, coordinates.lon, isMapLoaded]);

  // Render active custom-clicked location marker when coordinates don't match a preset station
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (activeMarkerRef.current) {
      activeMarkerRef.current.remove();
      activeMarkerRef.current = null;
    }

    const matchesPresetStation = stations.some(
      (s) =>
        Math.abs(s.lat - coordinates.lat) < 0.002 &&
        Math.abs(s.lon - coordinates.lon) < 0.002,
    );

    if (matchesPresetStation) return;

    const usAqi = currentConditions?.usAqi ?? null;
    const cat = getAqiCategory(usAqi ?? 0);
    const markerBg = usAqi !== null ? cat.color : '#0F172A';
    const isYellow = usAqi !== null && usAqi > 50 && usAqi <= 100;

    const el = document.createElement('button');
    el.type = 'button';
    el.setAttribute('aria-label', `${coordinates.label}: AQI ${usAqi ?? 'Loading'}`);
    el.style.cssText = `
      width: 44px;
      height: 44px;
      border-radius: 9999px;
      background: ${markerBg};
      color: ${isYellow ? '#0F172A' : '#FFFFFF'};
      border: 2.5px solid #FFFFFF;
      box-shadow: 0 0 0 4px rgba(34, 211, 238, 0.85), 0 6px 18px rgba(0, 0, 0, 0.5);
      font-family: 'JetBrains Mono', monospace;
      font-variant-numeric: tabular-nums;
      font-size: 13px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    `;
    el.textContent = isLoading ? '…' : usAqi !== null ? String(usAqi) : '—';

    const marker = new Marker({ element: el })
      .setLngLat([coordinates.lon, coordinates.lat])
      .addTo(map);

    if (currentConditions) {
      const popup = new Popup({ offset: 22, maxWidth: '280px' }).setHTML(
        buildMarkerPopupHtml({
          name: coordinates.label,
          lat: coordinates.lat,
          lon: coordinates.lon,
          usAqi: currentConditions.usAqi,
          pm25: currentConditions.pm25,
          pm10: currentConditions.pm10,
          measurementTime: formatPopupMeasurementTime(
            currentConditions.time,
            timezoneAbbreviation,
          ),
        }),
      );

      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        activePopupRef.current?.remove();
        activePopupRef.current = popup;
        popup.setLngLat([coordinates.lon, coordinates.lat]).addTo(map);
      });
    }

    activeMarkerRef.current = marker;
  }, [
    coordinates.lat,
    coordinates.lon,
    coordinates.label,
    stations,
    currentConditions,
    timezoneAbbreviation,
    isLoading,
    isMapLoaded,
  ]);

  // Update GeoJSON dispersion plume layers and downwind +Xh marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isMapLoaded) return;

    const coneSource = map.getSource('dispersion-cone') as GeoJSONSource | undefined;
    const outerSource = map.getSource('dispersion-outer') as GeoJSONSource | undefined;
    const innerSource = map.getSource('dispersion-inner') as GeoJSONSource | undefined;
    const lineSource = map.getSource('dispersion-line') as GeoJSONSource | undefined;

    if (!hourly24h.length) {
      coneSource?.setData(createEmptyFeatureCollection());
      outerSource?.setData(createEmptyFeatureCollection());
      innerSource?.setData(createEmptyFeatureCollection());
      lineSource?.setData(createEmptyFeatureCollection());
      headMarkerRef.current?.remove();
      headMarkerRef.current = null;
      return;
    }

    const dispersion = computeDispersionAtHour(
      { lat: coordinates.lat, lon: coordinates.lon },
      hourly24h,
      hourIndex,
    );
    const activeHour = hourly24h[dispersion.hourIndex];
    const aqiColor = getAqiCategory(activeHour?.usAqi ?? 50).color;

    if (dispersion.plumeConePolygon.length >= 3) {
      const ring = dispersion.plumeConePolygon.map(([lat, lon]) => [lon, lat]);
      ring.push(ring[0]);
      coneSource?.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { color: aqiColor },
            geometry: {
              type: 'Polygon',
              coordinates: [ring],
            },
          },
        ],
      });
    } else {
      coneSource?.setData(createEmptyFeatureCollection());
    }

    outerSource?.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { color: aqiColor },
          geometry: {
            type: 'Polygon',
            coordinates: [
              createGeodesicCircleCoords(
                dispersion.head.lat,
                dispersion.head.lon,
                dispersion.outerRadiusMeters,
              ),
            ],
          },
        },
      ],
    });

    innerSource?.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { color: aqiColor },
          geometry: {
            type: 'Polygon',
            coordinates: [
              createGeodesicCircleCoords(
                dispersion.head.lat,
                dispersion.head.lon,
                dispersion.innerRadiusMeters,
              ),
            ],
          },
        },
      ],
    });

    if (dispersion.trajectory.length > 1) {
      lineSource?.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: dispersion.trajectory.map((pt) => [pt.lon, pt.lat]),
            },
          },
        ],
      });
    } else {
      lineSource?.setData(createEmptyFeatureCollection());
    }

    if (dispersion.hourIndex > 0) {
      if (!headMarkerRef.current) {
        const el = document.createElement('div');
        el.style.cssText = `
          pointer-events: none;
          padding: 2px 7px;
          border-radius: 6px;
          background: rgba(11, 17, 28, 0.9);
          border: 1.5px solid ${aqiColor};
          color: #F8FAFC;
          font-family: 'JetBrains Mono', monospace;
          font-size: 10px;
          font-weight: 700;
          white-space: nowrap;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
        `;
        el.textContent = `+${dispersion.hourIndex}h`;
        headMarkerRef.current = new Marker({ element: el })
          .setLngLat([dispersion.head.lon, dispersion.head.lat])
          .addTo(map);
      } else {
        const el = headMarkerRef.current.getElement();
        el.style.borderColor = aqiColor;
        el.textContent = `+${dispersion.hourIndex}h`;
        headMarkerRef.current.setLngLat([dispersion.head.lon, dispersion.head.lat]);
      }
    } else {
      headMarkerRef.current?.remove();
      headMarkerRef.current = null;
    }
  }, [coordinates.lat, coordinates.lon, hourly24h, hourIndex, isMapLoaded]);

  return (
    <div
      className="relative h-full min-h-[450px] w-full bg-[#070B12]"
      style={{ width: '100%', height: '100%', minHeight: '450px' }}
    >
      <div
        ref={containerRef}
        className="h-full min-h-[450px] w-full"
        style={{ width: '100%', height: '100%', minHeight: '450px' }}
      />

      {/* Map initialization loading indicator */}
      {!isMapLoaded && !mapError && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-[#070B12]/75 backdrop-blur-sm"
        >
          <div className="flex items-center gap-2.5 rounded-xl border border-white/12 bg-[#0B111C]/95 px-4 py-2.5 text-xs font-medium text-slate-200 shadow-xl">
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
            <span>Loading OpenFreeMap…</span>
          </div>
        </div>
      )}

      {/* Station loading badge (non-blocking) */}
      {isMapLoaded && stationsLoading && (
        <div className="pointer-events-none absolute bottom-14 left-4 z-10 rounded-lg border border-white/10 bg-[#0B111C]/85 px-3 py-1.5 text-[11px] font-medium text-slate-200 shadow-lg backdrop-blur-md">
          Loading nearby AQI markers…
        </div>
      )}

      {/* Map error fallback */}
      {mapError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#070B12]/90 p-6 backdrop-blur-md">
          <div className="max-w-sm space-y-3 rounded-2xl border border-rose-500/30 bg-[#0B111C] p-5 text-center shadow-2xl">
            <p className="text-sm font-semibold text-rose-200">Map failed to load</p>
            <p className="text-xs text-slate-300">{mapError}</p>
            <button
              type="button"
              onClick={() => setRetryToken((t) => t + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/20 px-3.5 py-2 text-xs font-medium text-rose-100 transition-colors hover:bg-rose-500/30"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Retry map</span>
            </button>
          </div>
        </div>
      )}

      {/* Compact desktop AQI color legend */}
      <div
        aria-label="AQI marker color legend"
        className="pointer-events-none absolute bottom-4 left-14 z-10 hidden items-center gap-3 rounded-xl border border-white/12 bg-[#0B111C]/88 px-3.5 py-2 text-[11px] text-slate-200 shadow-xl backdrop-blur-xl md:flex"
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#22C55E]" />
          <span>0–50 Good</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#EAB308]" />
          <span>51–100 Mod</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#F97316]" />
          <span>101–150 Sens</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]" />
          <span>151–200 Unh</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#A855F7]" />
          <span>201–300 V.Unh</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#800000] ring-1 ring-white/40" />
          <span>301+ Haz</span>
        </span>
      </div>
    </div>
  );
}
