import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { listDangerZones, subscribeDangerZones } from '../services/db';
import { getRiskLevel, getZoneRiskValue } from '../services/dangerZonesData';
import { isNightHourIst } from '../services/riskEngine';

/**
 * Compact interactive map preview rendered on the Home screen.
 * Uses the live client-side riskEngine zones (mirrors riskScoreUpdater.js).
 */
export default function MiniMapPreview({ location, onOpenFullMap }) {
  const ref = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const [zones, setZones] = useState([]);

  useEffect(() => {
    let active = true;
    const load = () => {
      listDangerZones().then((list) => {
        if (active) setZones(list);
      });
    };
    load();
    const unsub = subscribeDangerZones(load);
    return () => {
      active = false;
      unsub();
    };
  }, []);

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

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [location?.lat, location?.lng]);

  useEffect(() => {
    const group = layerRef.current;
    if (!group) return;
    group.clearLayers();
    const mode = isNightHourIst() ? 'night' : 'day';
    const lat = location?.lat ?? 12.9716;
    const lng = location?.lng ?? 77.5946;

    zones.slice(0, 12).forEach((z) => {
      const level = getRiskLevel(getZoneRiskValue(z, mode));
      const color = level === 'high' ? '#e11d48' : level === 'medium' ? '#f59e0b' : '#14b8a6';
      L.circle([z.lat, z.lng], {
        radius: Math.max(320, z.radiusMeters || 450),
        color,
        weight: 1,
        fillColor: color,
        fillOpacity: mode === 'night' ? 0.3 : 0.2,
      }).addTo(group);
    });

    L.circleMarker([lat, lng], {
      radius: 7,
      color: '#ffffff',
      weight: 3,
      fillColor: '#6d28d9',
      fillOpacity: 1,
    }).addTo(group);
  }, [zones, location?.lat, location?.lng]);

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
