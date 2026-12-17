export interface Coordinates {
  lat: number;
  lon: number;
  label: string;
}

export interface CurrentConditions {
  time: string;
  usAqi: number;
  pm25: number;
  pm10: number;
  no2: number;
  windSpeedKmh: number;
  windDirectionDeg: number;
}

export interface HourlyDataPoint {
  index: number;
  timeIso: string;
  hourLabel: string;
  fullTimeLabel: string;
  usAqi: number;
  pm25: number;
  pm10: number;
  no2: number;
  windSpeedKmh: number;
  windDirectionDeg: number;
}

export interface AirSenseData {
  coordinates: Coordinates;
  timezoneAbbreviation: string;
  dataSource?: 'WAQI' | 'Open-Meteo';
  current: CurrentConditions;
  hourly24h: HourlyDataPoint[];
}

export interface AqiCategoryInfo {
  label: string;
  shortLabel: string;
  color: string;
  textClass: string;
  borderClass: string;
  surfaceClass: string;
  healthAdvice: string;
}

export interface StationLocation {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

export interface StationReading extends StationLocation {
  usAqi: number;
  pm25: number;
  pm10: number;
  measurementTime: string;
  timezoneAbbreviation: string;
}
