import { AqiCategoryInfo, Coordinates } from '../types/airSense';

export const DEFAULT_LOCATION: Coordinates = {
  lat: 26.9124,
  lon: 75.7873,
  label: 'Jaipur',
};

export function getAqiCategory(aqi: number): AqiCategoryInfo {
  if (aqi <= 50) {
    return {
      label: 'Good',
      shortLabel: 'Good',
      color: '#22C55E',
      textClass: 'text-emerald-400',
      borderClass: 'border-emerald-500/30',
      surfaceClass: 'bg-emerald-500/10',
      healthAdvice: 'Air quality is clean; enjoy normal outdoor exercise and open windows for fresh ventilation.',
    };
  }
  if (aqi <= 100) {
    return {
      label: 'Moderate',
      shortLabel: 'Moderate',
      color: '#EAB308',
      textClass: 'text-yellow-400',
      borderClass: 'border-yellow-500/30',
      surfaceClass: 'bg-yellow-500/10',
      healthAdvice: 'Acceptable air quality; unusually sensitive individuals should pace prolonged outdoor exertion.',
    };
  }
  if (aqi <= 150) {
    return {
      label: 'Unhealthy for Sensitive Groups',
      shortLabel: 'Sensitive',
      color: '#F97316',
      textClass: 'text-orange-400',
      borderClass: 'border-orange-500/30',
      surfaceClass: 'bg-orange-500/10',
      healthAdvice: 'Children, older adults, and people with respiratory conditions should cut back heavy outdoor exertion.',
    };
  }
  if (aqi <= 200) {
    return {
      label: 'Unhealthy',
      shortLabel: 'Unhealthy',
      color: '#EF4444',
      textClass: 'text-red-400',
      borderClass: 'border-red-500/30',
      surfaceClass: 'bg-red-500/10',
      healthAdvice: 'Everyone should limit prolonged outdoor activity and consider wearing an N95 mask outside.',
    };
  }
  if (aqi <= 300) {
    return {
      label: 'Very Unhealthy',
      shortLabel: 'Very Unhealthy',
      color: '#A855F7',
      textClass: 'text-purple-400',
      borderClass: 'border-purple-500/30',
      surfaceClass: 'bg-purple-500/10',
      healthAdvice: 'Avoid outdoor physical exertion, keep windows sealed, and run indoor HEPA air filtration.',
    };
  }
  return {
    label: 'Hazardous',
    shortLabel: 'Hazardous',
    color: '#800000',
    textClass: 'text-rose-300',
    borderClass: 'border-red-900/50',
    surfaceClass: 'bg-red-950/40',
    healthAdvice: 'Health alert: remain indoors with filtered air and avoid all outdoor physical activity.',
  };
}

export function formatCompassDirection(deg: number): string {
  const normalized = ((deg % 360) + 360) % 360;
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round(normalized / 22.5) % 16];
}

export function formatCoordinates(lat: number, lon: number): string {
  const latDir = lat >= 0 ? 'N' : 'S';
  const lonDir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(3)}° ${latDir} · ${Math.abs(lon).toFixed(3)}° ${lonDir}`;
}
