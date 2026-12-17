import { useMemo } from 'react';
import L from 'leaflet';
import { Circle, Marker, Polygon, Polyline } from 'react-leaflet';
import { Coordinates, HourlyDataPoint } from '../types/airSense';
import { getAqiCategory } from '../utils/aqi';
import { computeDispersionAtHour } from '../utils/dispersion';

interface DispersionPlumeProps {
  origin: Coordinates;
  hourly24h: HourlyDataPoint[];
  hourIndex: number;
}

export function DispersionPlume({ origin, hourly24h, hourIndex }: DispersionPlumeProps) {
  const dispersion = useMemo(
    () => computeDispersionAtHour({ lat: origin.lat, lon: origin.lon }, hourly24h, hourIndex),
    [origin.lat, origin.lon, hourly24h, hourIndex],
  );

  const activeHour = hourly24h[dispersion.hourIndex];
  const aqiColor = getAqiCategory(activeHour?.usAqi ?? 50).color;

  const trajectoryPositions = useMemo<[number, number][]>(
    () => dispersion.trajectory.map((pt) => [pt.lat, pt.lon]),
    [dispersion.trajectory],
  );

  const headIcon = useMemo(() => {
    return L.divIcon({
      className: 'airsense-plume-head',
      iconSize: [44, 24],
      iconAnchor: [22, 12],
      html: `
        <div style="
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 2px 7px;
          border-radius: 6px;
          background: rgba(11, 17, 28, 0.88);
          border: 1px solid ${aqiColor};
          color: #f8fafc;
          font-family: 'JetBrains Mono', monospace;
          font-size: 10px;
          font-weight: 600;
          white-space: nowrap;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.45);
        ">
          <span>+${dispersion.hourIndex}h</span>
        </div>
      `,
    });
  }, [aqiColor, dispersion.hourIndex]);

  return (
    <>
      {/* Translucent downwind plume corridor */}
      {dispersion.plumeConePolygon.length >= 3 && (
        <Polygon
          positions={dispersion.plumeConePolygon}
          pathOptions={{
            stroke: false,
            fillColor: aqiColor,
            fillOpacity: 0.14,
            interactive: false,
          }}
        />
      )}

      {/* Outer atmospheric diffusion cloud at active hour */}
      <Circle
        center={[dispersion.head.lat, dispersion.head.lon]}
        radius={dispersion.outerRadiusMeters}
        pathOptions={{
          stroke: false,
          fillColor: aqiColor,
          fillOpacity: 0.16,
          interactive: false,
        }}
      />

      {/* Inner plume concentration core */}
      <Circle
        center={[dispersion.head.lat, dispersion.head.lon]}
        radius={dispersion.innerRadiusMeters}
        pathOptions={{
          color: aqiColor,
          weight: 1.5,
          opacity: 0.55,
          dashArray: '4 4',
          fillColor: aqiColor,
          fillOpacity: 0.24,
          interactive: false,
        }}
      />

      {/* Dashed trajectory centerline from selected origin to plume front */}
      {trajectoryPositions.length > 1 && (
        <Polyline
          positions={trajectoryPositions}
          pathOptions={{
            color: '#38BDF8',
            weight: 2,
            opacity: 0.75,
            dashArray: '5 6',
            interactive: false,
          }}
        />
      )}

      {/* Downwind plume front marker when scrubbed past +0h */}
      {dispersion.hourIndex > 0 && (
        <Marker
          position={[dispersion.head.lat, dispersion.head.lon]}
          icon={headIcon}
          interactive={false}
        />
      )}
    </>
  );
}
