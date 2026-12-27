/**
 * Geolocation service with clean demo fallback when GPS is denied/unavailable.
 */
import { DEMO_MAP_CENTER } from './dangerZonesData';

export function formatCoords(location) {
  if (!location || typeof location.lat !== 'number' || typeof location.lng !== 'number') {
    return '—';
  }
  return `${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}`;
}

export function getOsmUrl(location) {
  if (!location) return 'https://www.openstreetmap.org/';
  return `https://www.openstreetmap.org/?mlat=${location.lat}&mlon=${location.lng}#map=16/${location.lat}/${location.lng}`;
}

export function distanceMeters(a, b) {
  if (!a || !b) return Infinity;
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function getCurrentLocation(timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({
        lat: DEMO_MAP_CENTER.lat,
        lng: DEMO_MAP_CENTER.lng,
        accuracy: DEMO_MAP_CENTER.accuracy,
        timestamp: Date.now(),
        isDemoFallback: true,
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy || 0),
          timestamp: Date.now(),
          isDemoFallback: false,
        });
      },
      () => {
        resolve({
          lat: DEMO_MAP_CENTER.lat,
          lng: DEMO_MAP_CENTER.lng,
          accuracy: DEMO_MAP_CENTER.accuracy,
          timestamp: Date.now(),
          isDemoFallback: true,
        });
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 15000,
      }
    );
  });
}

/**
 * Starts continuous GPS watching.
 * Falls back cleanly to slight demo drift only if device GPS emits an error,
 * and always labels simulated updates with `isDemoFallback: true`.
 */
export function watchLocation(onUpdate, onStatus) {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    onStatus?.('demo');
    const id = setInterval(() => {
      onUpdate({
        lat: Number((DEMO_MAP_CENTER.lat + (Math.random() - 0.5) * 0.0005).toFixed(6)),
        lng: Number((DEMO_MAP_CENTER.lng + (Math.random() - 0.5) * 0.0005).toFixed(6)),
        accuracy: DEMO_MAP_CENTER.accuracy,
        timestamp: Date.now(),
        isDemoFallback: true,
      });
    }, 6000);
    return () => clearInterval(id);
  }

  let fallbackTimer = null;
  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      if (fallbackTimer) {
        clearInterval(fallbackTimer);
        fallbackTimer = null;
      }
      onStatus?.('gps');
      onUpdate({
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        accuracy: Math.round(pos.coords.accuracy || 0),
        timestamp: Date.now(),
        isDemoFallback: false,
      });
    },
    () => {
      onStatus?.('demo');
      if (!fallbackTimer) {
        fallbackTimer = setInterval(() => {
          onUpdate({
            lat: Number((DEMO_MAP_CENTER.lat + (Math.random() - 0.5) * 0.0005).toFixed(6)),
            lng: Number((DEMO_MAP_CENTER.lng + (Math.random() - 0.5) * 0.0005).toFixed(6)),
            accuracy: DEMO_MAP_CENTER.accuracy,
            timestamp: Date.now(),
            isDemoFallback: true,
          });
        }, 6000);
      }
    },
    {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 5000,
    }
  );

  return () => {
    navigator.geolocation.clearWatch(watchId);
    if (fallbackTimer) clearInterval(fallbackTimer);
  };
}
