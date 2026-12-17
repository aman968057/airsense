import { HourlyDataPoint } from '../types/airSense';

const EARTH_RADIUS_KM = 6371;

export interface LatLonPoint {
  lat: number;
  lon: number;
}

export interface DispersionState {
  hourIndex: number;
  trajectory: LatLonPoint[];
  head: LatLonPoint;
  cumulativeDistanceKm: number;
  driftBearingDeg: number;
  windFromDeg: number;
  windSpeedKmh: number;
  plumeConePolygon: [number, number][];
  outerRadiusMeters: number;
  innerRadiusMeters: number;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Computes destination coordinate given start coordinate, bearing (deg clockwise from North), and distance (km).
 */
export function movePointByBearing(
  start: LatLonPoint,
  bearingDeg: number,
  distanceKm: number,
): LatLonPoint {
  if (distanceKm <= 0.001) return start;

  const lat1 = toRad(start.lat);
  const lon1 = toRad(start.lon);
  const brng = toRad(bearingDeg);
  const angularDist = distanceKm / EARTH_RADIUS_KM;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDist) +
      Math.cos(lat1) * Math.sin(angularDist) * Math.cos(brng),
  );

  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(angularDist) * Math.cos(lat1),
      Math.cos(angularDist) - Math.sin(lat1) * Math.sin(lat2),
    );

  return {
    lat: toDeg(lat2),
    lon: toDeg(lon2),
  };
}

/**
 * Wind direction is where wind comes FROM; pollution drifts the opposite way (+180°).
 */
export function getDriftBearing(windFromDeg: number): number {
  return ((windFromDeg + 180) % 360 + 360) % 360;
}

/**
 * Computes cumulative pollution drift trajectory and translucent plume geometry up to hourIndex.
 */
export function computeDispersionAtHour(
  origin: LatLonPoint,
  hourly24h: HourlyDataPoint[],
  hourIndex: number,
): DispersionState {
  const clampedHour = Math.max(0, Math.min(hourIndex, hourly24h.length - 1));
  const trajectory: LatLonPoint[] = [origin];
  let currentPos = origin;
  let cumulativeDistanceKm = 0;

  for (let i = 1; i <= clampedHour; i++) {
    const stepHour = hourly24h[i];
    const driftBearing = getDriftBearing(stepHour.windDirectionDeg);
    const stepDistKm = stepHour.windSpeedKmh;
    cumulativeDistanceKm += stepDistKm;
    currentPos = movePointByBearing(currentPos, driftBearing, stepDistKm);
    trajectory.push(currentPos);
  }

  const activeHour = hourly24h[clampedHour];
  const driftBearingDeg = getDriftBearing(activeHour.windDirectionDeg);

  // Build smooth plume corridor polygon along the trajectory from origin to head
  const leftEdge: [number, number][] = [];
  const rightEdge: [number, number][] = [];

  for (let i = 0; i < trajectory.length; i++) {
    const pt = trajectory[i];
    const nextPt = trajectory[Math.min(i + 1, trajectory.length - 1)];
    const prevPt = trajectory[Math.max(i - 1, 0)];

    let localBearing = driftBearingDeg;
    if (trajectory.length > 1) {
      const refFrom = i === trajectory.length - 1 ? prevPt : pt;
      const refTo = i === trajectory.length - 1 ? pt : nextPt;
      const dLon = toRad(refTo.lon - refFrom.lon);
      const y = Math.sin(dLon) * Math.cos(toRad(refTo.lat));
      const x =
        Math.cos(toRad(refFrom.lat)) * Math.sin(toRad(refTo.lat)) -
        Math.sin(toRad(refFrom.lat)) * Math.cos(toRad(refTo.lat)) * Math.cos(dLon);
      if (Math.abs(x) > 1e-9 || Math.abs(y) > 1e-9) {
        localBearing = (toDeg(Math.atan2(y, x)) + 360) % 360;
      }
    }

    // Plume widens with atmospheric diffusion over hours
    const halfWidthKm = 1.4 + i * 0.42;
    const leftPt = movePointByBearing(pt, (localBearing - 90 + 360) % 360, halfWidthKm);
    const rightPt = movePointByBearing(pt, (localBearing + 90) % 360, halfWidthKm);

    leftEdge.push([leftPt.lat, leftPt.lon]);
    rightEdge.push([rightPt.lat, rightPt.lon]);
  }

  // Cap the downwind end with a rounded arc
  const capArc: [number, number][] = [];
  const headRadiusKm = 1.4 + (trajectory.length - 1) * 0.42;
  for (let angleOffset = -60; angleOffset <= 60; angleOffset += 30) {
    const capPt = movePointByBearing(
      currentPos,
      (driftBearingDeg + angleOffset + 360) % 360,
      headRadiusKm * 1.15,
    );
    capArc.push([capPt.lat, capPt.lon]);
  }

  const plumeConePolygon: [number, number][] = [
    ...leftEdge,
    ...capArc,
    ...rightEdge.reverse(),
  ];

  const outerRadiusMeters = 2400 + clampedHour * 480 + activeHour.windSpeedKmh * 60;
  const innerRadiusMeters = 1100 + clampedHour * 220;

  return {
    hourIndex: clampedHour,
    trajectory,
    head: currentPos,
    cumulativeDistanceKm,
    driftBearingDeg,
    windFromDeg: activeHour.windDirectionDeg,
    windSpeedKmh: activeHour.windSpeedKmh,
    plumeConePolygon,
    outerRadiusMeters,
    innerRadiusMeters,
  };
}

/**
 * Generates [lon, lat] GeoJSON polygon ring for a circle of radiusMeters around (lat, lon).
 */
export function createGeodesicCircleCoords(
  lat: number,
  lon: number,
  radiusMeters: number,
  steps = 40,
): [number, number][] {
  const radiusKm = radiusMeters / 1000;
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const bearing = (i * 360) / steps;
    const pt = movePointByBearing({ lat, lon }, bearing, radiusKm);
    ring.push([pt.lon, pt.lat]);
  }
  return ring;
}
