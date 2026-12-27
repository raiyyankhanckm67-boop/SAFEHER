import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { getRiskLevel, getZoneRiskValue, SAMPLE_DANGER_ZONES } from '../services/dangerZonesData';

/**
 * Compact interactive map preview rendered on the Home screen.
 * Shows user location and nearby sample demo danger zones; tap card to open full map.
 */
export default function MiniMapPreview({ location, onOpenFullMap }) {
  const ref = useRef(null);
  const mapRef = useRef(null);

  useEffect(() => {
    if (!ref.current || mapRef.current) return undefined;
    const lat = location?.lat ?? 12.9716;
    const lng = location?.lng ?? 77.5946;

    const map = L.map(ref.current, {
      center: [lat, lng],
      zoom: 12,
      zoomControl: false,
      attributionControl: false,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      touchZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 16,
    }).addTo(map);

    const isNight = new Date().getHours() >= 19 || new Date().getHours() < 6;
    SAMPLE_DANGER_ZONES.slice(0, 6).forEach((z) => {
      const level = getRiskLevel(getZoneRiskValue(z, isNight ? 'night' : 'day'));
      const color = level === 'high' ? '#e11d48' : level === 'medium' ? '#f59e0b' : '#14b8a6';
      L.circle([z.lat, z.lng], {
        radius: 520,
        color,
        weight: 1,
        fillColor: color,
        fillOpacity: 0.25,
      }).addTo(map);
    });

    L.circleMarker([lat, lng], {
      radius: 7,
      color: '#ffffff',
      weight: 3,
      fillColor: '#6d28d9',
      fillOpacity: 1,
    }).addTo(map);

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [location?.lat, location?.lng]);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpenFullMap}
      onKeyDown={(e) => e.key === 'Enter' && onOpenFullMap()}
      className="map-wrapper map-wrapper--mini"
      style={{ cursor: 'pointer' }}
      aria-label="Open full safety heatmap"
    >
      <div ref={ref} style={{ width: '100%', height: '100%', pointerEvents: 'none' }} />
    </div>
  );
}
