import {
  AirSenseData,
  Coordinates,
  HourlyDataPoint,
  StationLocation,
  StationReading,
} from '../types/airSense';

export const MONITORING_STATIONS: StationLocation[] = [
  { id: 'jaipur', name: 'Jaipur', lat: 26.9124, lon: 75.7873 },
  { id: 'ajmer', name: 'Ajmer', lat: 26.4499, lon: 74.6399 },
  { id: 'alwar', name: 'Alwar', lat: 27.553, lon: 76.6346 },
  { id: 'kota', name: 'Kota', lat: 25.2138, lon: 75.8648 },
  { id: 'jodhpur', name: 'Jodhpur', lat: 26.2389, lon: 73.0243 },
  { id: 'udaipur', name: 'Udaipur', lat: 24.5854, lon: 73.7125 },
  { id: 'new-delhi', name: 'New Delhi', lat: 28.6139, lon: 77.209 },
  { id: 'gurugram', name: 'Gurugram', lat: 28.4595, lon: 77.0266 },
  { id: 'mumbai', name: 'Mumbai', lat: 19.076, lon: 72.8777 },
  { id: 'bengaluru', name: 'Bengaluru', lat: 12.9716, lon: 77.5946 },
];

interface OpenMeteoAirQualityResponse {
  timezone_abbreviation?: string;
  current?: {
    time: string;
    us_aqi: number | null;
    pm2_5: number | null;
    pm10: number | null;
    nitrogen_dioxide: number | null;
  };
  hourly?: {
    time: string[];
    us_aqi: (number | null)[];
    pm2_5: (number | null)[];
    pm10: (number | null)[];
    nitrogen_dioxide: (number | null)[];
  };
  error?: boolean;
  reason?: string;
}

interface OpenMeteoWindResponse {
  current?: {
    time: string;
    wind_speed_10m: number | null;
    wind_direction_10m: number | null;
  };
  hourly?: {
    time: string[];
    wind_speed_10m: (number | null)[];
    wind_direction_10m: (number | null)[];
  };
  error?: boolean;
  reason?: string;
}

interface WaqiFeedResponse {
  status: string;
  data?: {
    aqi?: number | string;
    city?: {
      name?: string;
    };
    iaqi?: {
      pm25?: { v?: number };
      pm10?: { v?: number };
      no2?: { v?: number };
    };
    time?: {
      s?: string;
      tz?: string;
      iso?: string;
    };
  };
}

interface WaqiGroundOverride {
  usAqi?: number;
  pm25?: number;
  pm10?: number;
  no2?: number;
  stationName?: string;
  timestampIso?: string;
  timezone?: string;
}

function formatHourLabel(isoString: string): string {
  // Open-Meteo returns local timestamps like "2026-12-17T14:00"
  const timePart = isoString.split('T')[1] ?? '00:00';
  return timePart.slice(0, 5);
}

function formatFullTimeLabel(isoString: string): string {
  const [datePart, timePart = '00:00'] = isoString.split('T');
  if (!datePart) return timePart.slice(0, 5);
  const parts = datePart.split('-');
  if (parts.length !== 3) return timePart.slice(0, 5);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthIdx = Math.max(0, Math.min(11, parseInt(parts[1], 10) - 1));
  const day = parseInt(parts[2], 10);
  return `${months[monthIdx]} ${day}, ${timePart.slice(0, 5)}`;
}

function findStartHourIndex(hourlyTimes: string[], currentTime?: string): number {
  if (!hourlyTimes.length) return 0;
  if (currentTime) {
    const currentHourPrefix = currentTime.slice(0, 13); // "YYYY-MM-DDTHH"
    const matchIdx = hourlyTimes.findIndex((t) => t.startsWith(currentHourPrefix));
    if (matchIdx >= 0) return matchIdx;
  }
  return 0;
}

function normalizeWaqiTimestamp(timeObj?: { s?: string; iso?: string }): string | undefined {
  if (timeObj?.iso && timeObj.iso.includes('T')) {
    return timeObj.iso;
  }
  if (timeObj?.s) {
    return timeObj.s.trim().replace(' ', 'T');
  }
  return undefined;
}

function parseFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() !== '' && value.trim() !== '-') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

async function fetchWaqiGroundStation(
  lat: number,
  lng: number,
  signal?: AbortSignal,
): Promise<WaqiGroundOverride | null> {
  const token = import.meta.env.VITE_WAQI_TOKEN?.trim();
  if (!token || token === 'MY_WAQI_API_TOKEN') {
    return null;
  }

  const url = `https://api.waqi.info/feed/geo:${lat.toFixed(4)};${lng.toFixed(4)}/?token=${encodeURIComponent(token)}`;

  try {
    const res = await fetch(url, { signal });
    if (!res.ok) {
      return null;
    }

    const json = (await res.json()) as WaqiFeedResponse;
    if (json.status !== 'ok' || !json.data) {
      return null;
    }

    const { data } = json;
    const usAqi = parseFiniteNumber(data.aqi);
    const pm25 = parseFiniteNumber(data.iaqi?.pm25?.v);
    const pm10 = parseFiniteNumber(data.iaqi?.pm10?.v);
    const no2 = parseFiniteNumber(data.iaqi?.no2?.v);
    const stationName = data.city?.name?.trim() || undefined;
    const timestampIso = normalizeWaqiTimestamp(data.time);
    const timezone = data.time?.tz?.trim() || undefined;

    if (
      usAqi === undefined &&
      pm25 === undefined &&
      pm10 === undefined &&
      no2 === undefined
    ) {
      return null;
    }

    return {
      usAqi: usAqi !== undefined ? Math.round(usAqi) : undefined,
      pm25: pm25 !== undefined ? Number(pm25.toFixed(1)) : undefined,
      pm10: pm10 !== undefined ? Number(pm10.toFixed(1)) : undefined,
      no2: no2 !== undefined ? Number(no2.toFixed(1)) : undefined,
      stationName,
      timestampIso,
      timezone,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return null;
  }
}

export async function fetchAirSenseData(
  coordinates: Coordinates,
  signal?: AbortSignal,
): Promise<AirSenseData> {
  const { lat, lon } = coordinates;

  const airQualityUrl =
    `https://air-quality-api.open-meteo.com/v1/air-quality` +
    `?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&current=us_aqi,pm2_5,pm10,nitrogen_dioxide` +
    `&hourly=us_aqi,pm2_5,pm10,nitrogen_dioxide` +
    `&timezone=auto&forecast_days=2`;

  const windUrl =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&current=wind_speed_10m,wind_direction_10m` +
    `&hourly=wind_speed_10m,wind_direction_10m` +
    `&wind_speed_unit=kmh&timezone=auto&forecast_days=2`;

  const [aqRes, windRes, waqiOverride] = await Promise.all([
    fetch(airQualityUrl, { signal }),
    fetch(windUrl, { signal }),
    fetchWaqiGroundStation(lat, lon, signal),
  ]);

  if (!aqRes.ok) {
    throw new Error(`Air quality service returned status ${aqRes.status}`);
  }
  if (!windRes.ok) {
    throw new Error(`Wind forecast service returned status ${windRes.status}`);
  }

  const [aqJson, windJson] = (await Promise.all([
    aqRes.json(),
    windRes.json(),
  ])) as [OpenMeteoAirQualityResponse, OpenMeteoWindResponse];

  if (aqJson.error) {
    throw new Error(aqJson.reason || 'Failed to load air quality data for this location.');
  }
  if (windJson.error) {
    throw new Error(windJson.reason || 'Failed to load wind forecast data for this location.');
  }

  const aqTimes = aqJson.hourly?.time ?? [];
  const windTimes = windJson.hourly?.time ?? [];

  if (!aqTimes.length || !windTimes.length) {
    throw new Error('No hourly forecast data available for these coordinates.');
  }

  const startIdx = findStartHourIndex(aqTimes, aqJson.current?.time);
  const hourly24h: HourlyDataPoint[] = [];

  for (let offset = 0; offset < 24; offset++) {
    const aqIdx = Math.min(startIdx + offset, aqTimes.length - 1);
    const targetTime = aqTimes[aqIdx];
    const windIdx = windTimes.findIndex((t) => t === targetTime);
    const resolvedWindIdx = windIdx >= 0 ? windIdx : Math.min(startIdx + offset, windTimes.length - 1);

    const usAqi = aqJson.hourly?.us_aqi?.[aqIdx] ?? aqJson.current?.us_aqi ?? 0;
    const pm25 = aqJson.hourly?.pm2_5?.[aqIdx] ?? aqJson.current?.pm2_5 ?? 0;
    const pm10 = aqJson.hourly?.pm10?.[aqIdx] ?? aqJson.current?.pm10 ?? 0;
    const no2 = aqJson.hourly?.nitrogen_dioxide?.[aqIdx] ?? aqJson.current?.nitrogen_dioxide ?? 0;
    const windSpeedKmh = windJson.hourly?.wind_speed_10m?.[resolvedWindIdx] ?? windJson.current?.wind_speed_10m ?? 0;
    const windDirectionDeg =
      windJson.hourly?.wind_direction_10m?.[resolvedWindIdx] ?? windJson.current?.wind_direction_10m ?? 0;

    hourly24h.push({
      index: offset,
      timeIso: targetTime,
      hourLabel: formatHourLabel(targetTime),
      fullTimeLabel: formatFullTimeLabel(targetTime),
      usAqi: Math.round(usAqi),
      pm25: Number(pm25.toFixed(1)),
      pm10: Number(pm10.toFixed(1)),
      no2: Number(no2.toFixed(1)),
      windSpeedKmh: Number(windSpeedKmh.toFixed(1)),
      windDirectionDeg: Math.round(windDirectionDeg),
    });
  }

  const firstHour = hourly24h[0];
  const fallbackTime = aqJson.current?.time ?? firstHour.timeIso;
  const fallbackUsAqi = Math.round(aqJson.current?.us_aqi ?? firstHour.usAqi);
  const fallbackPm25 = Number((aqJson.current?.pm2_5 ?? firstHour.pm25).toFixed(1));
  const fallbackPm10 = Number((aqJson.current?.pm10 ?? firstHour.pm10).toFixed(1));
  const fallbackNo2 = Number((aqJson.current?.nitrogen_dioxide ?? firstHour.no2).toFixed(1));

  const hasWaqiOverride = Boolean(waqiOverride);

  return {
    coordinates: {
      ...coordinates,
      label: waqiOverride?.stationName ?? coordinates.label,
    },
    timezoneAbbreviation: waqiOverride?.timezone ?? aqJson.timezone_abbreviation ?? 'Local',
    dataSource: hasWaqiOverride ? 'WAQI' : 'Open-Meteo',
    current: {
      time: waqiOverride?.timestampIso ?? fallbackTime,
      usAqi: waqiOverride?.usAqi ?? fallbackUsAqi,
      pm25: waqiOverride?.pm25 ?? fallbackPm25,
      pm10: waqiOverride?.pm10 ?? fallbackPm10,
      no2: waqiOverride?.no2 ?? fallbackNo2,
      windSpeedKmh: Number((windJson.current?.wind_speed_10m ?? firstHour.windSpeedKmh).toFixed(1)),
      windDirectionDeg: Math.round(windJson.current?.wind_direction_10m ?? firstHour.windDirectionDeg),
    },
    hourly24h,
  };
}

export async function fetchStationReadings(
  stations: StationLocation[] = MONITORING_STATIONS,
  signal?: AbortSignal,
): Promise<StationReading[]> {
  if (!stations.length) return [];

  const latitudes = stations.map((s) => s.lat.toFixed(4)).join(',');
  const longitudes = stations.map((s) => s.lon.toFixed(4)).join(',');

  const fallbackUrl =
    `https://air-quality-api.open-meteo.com/v1/air-quality` +
    `?latitude=${latitudes}&longitude=${longitudes}` +
    `&current=us_aqi,pm2_5,pm10&timezone=auto`;

  const openMeteoPromise = fetch(fallbackUrl, { signal })
    .then(async (res) => {
      if (!res.ok) {
        throw new Error(`Station AQI feed returned status ${res.status}`);
      }
      const raw = (await res.json()) as OpenMeteoAirQualityResponse | OpenMeteoAirQualityResponse[];
      return Array.isArray(raw) ? raw : [raw];
    })
    .catch((err) => {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      return null;
    });

  const [list, waqiOverrides] = await Promise.all([
    openMeteoPromise,
    Promise.all(
      stations.map((station) => fetchWaqiGroundStation(station.lat, station.lon, signal)),
    ),
  ]);

  if (!list && waqiOverrides.every((w) => w === null)) {
    throw new Error('Unable to load station AQI readings from WAQI or Open-Meteo.');
  }

  return stations.map((station, idx) => {
    const item = list?.[idx];
    const current = item?.current;
    const rawTime = current?.time ?? '';
    const waqi = waqiOverrides[idx];

    const fallbackTimeLabel = rawTime ? formatFullTimeLabel(rawTime) : 'Unavailable';
    const overrideTimeLabel = waqi?.timestampIso
      ? formatFullTimeLabel(waqi.timestampIso)
      : fallbackTimeLabel;

    return {
      ...station,
      name: waqi?.stationName ?? station.name,
      usAqi: waqi?.usAqi ?? Math.round(current?.us_aqi ?? 0),
      pm25: waqi?.pm25 ?? Number((current?.pm2_5 ?? 0).toFixed(1)),
      pm10: waqi?.pm10 ?? Number((current?.pm10 ?? 0).toFixed(1)),
      measurementTime: overrideTimeLabel,
      timezoneAbbreviation: waqi?.timezone ?? item?.timezone_abbreviation ?? 'Local',
    };
  });
}
