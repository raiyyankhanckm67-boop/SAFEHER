import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { getRiskLevel, getZoneRiskValue } from '../services/dangerZonesData';

// Ensure leaflet.heat attaches to the same Leaflet instance in Vite ESM builds
if (typeof window !== 'undefined' && !window.L) {
  window.L = L;
}

export default function DangerMap({ userLocation, zones, timeMode }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const heatLayerRef = useRef(null);
  const zoneMarkersRef = useRef(null);
  const userMarkerRef = useRef(null);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;

    const initialLat = userLocation?.lat ?? 12.9716;
    const initialLng = userLocation?.lng ?? 77.5946;

    const map = L.map(containerRef.current, {
      center: [initialLat, initialLng],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);

    zoneMarkersRef.current = L.layerGroup().addTo(map);
    userMarkerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      heatLayerRef.current = null;
      zoneMarkersRef.current = null;
      userMarkerRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Update user location marker & pan
  useEffect(() => {
    const map = mapRef.current;
    const layer = userMarkerRef.current;
    if (!map || !layer || !userLocation) return;

    layer.clearLayers();
    const { lat, lng, accuracy, isDemoFallback } = userLocation;

    L.circle([lat, lng], {
      radius: Math.min(Math.max(accuracy || 60, 40), 400),
      color: '#1d4ed8',
      fillColor: '#3b82f6',
      fillOpacity: 0.14,
      weight: 1.5,
    }).addTo(layer);

    L.circleMarker([lat, lng], {
      radius: 9,
      color: '#ffffff',
      weight: 3,
      fillColor: '#1d4ed8',
      fillOpacity: 1,
    })
      .bindPopup(
        `<strong>${isDemoFallback ? 'Demo Fallback Center' : 'Your Live Location'}</strong><br/>` +
          `${lat.toFixed(5)}, ${lng.toFixed(5)}`
      )
      .addTo(layer);

    map.setView([lat, lng], Math.max(map.getZoom(), 12), { animate: true });
  }, [userLocation?.lat, userLocation?.lng, userLocation?.isDemoFallback, userLocation?.accuracy]);

  // Render / refresh danger heatmap layer & clickable zone overlays on Day/Night toggle
  useEffect(() => {
    const map = mapRef.current;
    const zoneLayer = zoneMarkersRef.current;
    if (!map || !zoneLayer) return;

    let cancelled = false;

    const renderLayers = async () => {
      // Load leaflet.heat lazily so window.L is already guaranteed
      if (typeof L.heatLayer !== 'function') {
        try {
          await import('leaflet.heat');
        } catch (err) {
          console.warn('leaflet.heat plugin unavailable, rendering circle zone overlays only:', err);
        }
      }
      if (cancelled || !mapRef.current) return;

      if (heatLayerRef.current) {
        map.removeLayer(heatLayerRef.current);
        heatLayerRef.current = null;
      }

      const heatPoints = zones.map((zone) => {
        const risk = getZoneRiskValue(zone, timeMode);
        // Multiply slightly in night mode to highlight heightened night risk clearly
        const intensity = Math.min(1, timeMode === 'night' ? risk * 1.05 : risk * 0.85);
        return [zone.lat, zone.lng, intensity];
      });

      if (typeof L.heatLayer === 'function') {
        heatLayerRef.current = L.heatLayer(heatPoints, {
          radius: timeMode === 'night' ? 36 : 28,
          blur: timeMode === 'night' ? 24 : 20,
          maxZoom: 15,
          gradient:
            timeMode === 'night'
              ? { 0.2: '#0ea5e9', 0.5: '#f59e0b', 0.78: '#ef4444', 1.0: '#991b1b' }
              : { 0.2: '#22c55e', 0.5: '#f59e0b', 0.85: '#dc2626' },
        }).addTo(map);
      }

      zoneLayer.clearLayers();
      zones.forEach((zone) => {
        const score = getZoneRiskValue(zone, timeMode);
        const level = getRiskLevel(score);
        const strokeColor =
          level === 'high' ? '#b91c1c' : level === 'medium' ? '#d97706' : '#0f766e';

        L.circle([zone.lat, zone.lng], {
          radius: zone.radiusMeters || 350,
          color: strokeColor,
          weight: 1.5,
          fillColor: strokeColor,
          fillOpacity: timeMode === 'night' ? 0.14 : 0.08,
        })
          .bindPopup(
            `<div style="min-width:180px;font-family:Inter,sans-serif;">` +
              `<div style="font-size:10px;font-weight:700;color:#b45309;margin-bottom:4px;">DEMO DATA — NOT LIVE</div>` +
              `<div style="font-weight:700;margin-bottom:3px;">${zone.name}</div>` +
              `<div style="font-size:12px;color:#57534e;margin-bottom:4px;">${zone.area}</div>` +
              `<div style="font-size:12px;"><strong>${timeMode === 'night' ? 'Night' : 'Day'} Risk:</strong> ${Math.round(score * 100)}/100 (${level.toUpperCase()})</div>` +
              `</div>`
          )
          .addTo(zoneLayer);
      });
    };

    renderLayers();
    return () => {
      cancelled = true;
    };
  }, [zones, timeMode]);

  return (
    <div className="map-wrapper" aria-label="Interactive safety heatmap">
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
    </div>
  );
}
