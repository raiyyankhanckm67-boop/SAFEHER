/**
 * SafeHer Phase 3 — Safe Route Engine (OSRM + Danger-Zone Risk Weighting)
 *
 * Fetches walking routes from the public OSRM API (`router.project-osrm.org`),
 * samples points along each route against `danger_zones` (Day/Night risk weighted),
 * and compares the **Safest Route (green)** vs the **Shortest Route**.
 *
 * Includes a clearly labeled simulated fallback if offline or OSRM rate-limits.
 */
import { getZoneRiskValue } from './dangerZonesData';

export const PRESET_DESTINATIONS = [
  { id: 'indiranagar', label: 'Indiranagar Metro', lat: 12.9784, lng: 77.6387 },
  { id: 'koramangala', label: 'Koramangala Sony Signal', lat: 12.9357, lng: 77.6245 },
  { id: 'jayanagar', label: 'Jayanagar 4th Block', lat: 12.9299, lng: 77.5838 },
  { id: 'mgroad', label: 'MG Road Metro', lat: 12.9756, lng: 77.6066 },
  { id: 'majestic', label: 'Majestic Bus Station', lat: 12.9767, lng: 77.5713 },
  { id: 'whitefield', label: 'Whitefield Hope Farm', lat: 12.9844, lng: 77.752 },
];

function distanceMeters(aLat, aLng, bLat, bLng) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function scoreRouteRisk(coordsLatLng, zones = [], timeMode = 'night') {
  if (!coordsLatLng?.length || !zones.length) {
    return { riskScore: 12, highRiskHits: 0, avoidedZones: [] };
  }

  // Sample up to 60 evenly spaced points along the polyline for fast mobile computation
  const step = Math.max(1, Math.floor(coordsLatLng.length / 60));
  let totalWeight = 0;
  let samples = 0;
  const hitZones = new Set();

  for (let i = 0; i < coordsLatLng.length; i += step) {
    const [lat, lng] = coordsLatLng[i];
    samples += 1;
    let maxZoneRisk = 0.08;

    for (const z of zones) {
      const dist = distanceMeters(lat, lng, z.lat, z.lng);
      const influence = Math.max(450, (z.radiusMeters || 380) * 1.65);
      if (dist <= influence) {
        const proximity = 1 - dist / influence;
        const zRisk = getZoneRiskValue(z, timeMode) * (0.4 + 0.6 * proximity);
        if (zRisk > maxZoneRisk) {
          maxZoneRisk = zRisk;
          if (getZoneRiskValue(z, timeMode) >= 0.6) hitZones.add(z.name);
        }
      }
    }
    totalWeight += maxZoneRisk;
  }

  const avg = totalWeight / Math.max(1, samples);
  const riskScore = Math.max(8, Math.min(96, Math.round(avg * 100)));
  return { riskScore, highRiskHits: hitZones.size, hitZoneNames: Array.from(hitZones) };
}

function buildOffsetDetour(start, end, offsetDeg) {
  const midLat = (start.lat + end.lat) / 2;
  const midLng = (start.lng + end.lng) / 2;
  const dx = end.lng - start.lng;
  const dy = end.lat - start.lat;
  const len = Math.hypot(dx, dy) || 0.01;
  // Perpendicular vector to steer away from danger centers
  const px = (-dy / len) * offsetDeg;
  const py = (dx / len) * offsetDeg;
  return { lat: midLat + py, lng: midLng + px };
}

function buildSimulatedRoute(start, end, via = null) {
  const pts = [];
  const steps = 18;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    if (via) {
      // Smooth quadratic bezier curve through waypoint
      const lat = (1 - t) * (1 - t) * start.lat + 2 * (1 - t) * t * via.lat + t * t * end.lat;
      const lng = (1 - t) * (1 - t) * start.lng + 2 * (1 - t) * t * via.lng + t * t * end.lng;
      pts.push([lat, lng]);
    } else {
      pts.push([start.lat + (end.lat - start.lat) * t, start.lng + (end.lng - start.lng) * t]);
    }
  }
  let dist = 0;
  for (let i = 1; i < pts.length; i += 1) {
    dist += distanceMeters(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
  }
  return {
    coords: pts,
    distanceMeters: Math.round(dist),
    durationSeconds: Math.round(dist / 1.35), // ~4.8 km/h walking
    source: 'simulated',
  };
}

async function fetchOsrmRoutes(coordsList) {
  const coordStr = coordsList.map((p) => `${p.lng},${p.lat}`).join(';');
  const url = `https://router.project-osrm.org/route/v1/foot/${coordStr}?alternatives=true&overview=full&geometries=geojson`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(3500) });
  if (!resp.ok) throw new Error(`OSRM HTTP ${resp.status}`);
  const data = await resp.json();
  if (data.code !== 'Ok' || !Array.isArray(data.routes) || !data.routes.length) {
    throw new Error('No OSRM route returned');
  }
  return data.routes.map((r) => ({
    coords: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    distanceMeters: Math.round(r.distance),
    // Public OSRM demo endpoint falls back to driving duration; compute realistic walking ETA (~4.8 km/h)
    durationSeconds: Math.round(r.distance / 1.35),
    source: 'osrm',
  }));
}

export async function findSafeAndShortestRoutes({ start, end, zones, timeMode = 'night' }) {
  let candidates = [];

  try {
    const directRoutes = await fetchOsrmRoutes([start, end]);
    candidates.push(...directRoutes);

    // Ask OSRM for two gentle perpendicular detours so we can truly avoid high-risk zones
    if (candidates.length < 3) {
      const detourA = buildOffsetDetour(start, end, 0.014);
      const detourB = buildOffsetDetour(start, end, -0.014);
      const extra = await Promise.allSettled([
        fetchOsrmRoutes([start, detourA, end]),
        fetchOsrmRoutes([start, detourB, end]),
      ]);
      extra.forEach((res) => {
        if (res.status === 'fulfilled') candidates.push(res.value[0]);
      });
    }
  } catch {
    // Offline or blocked: fall back honestly to simulated routes
    candidates = [
      buildSimulatedRoute(start, end, null),
      buildSimulatedRoute(start, end, buildOffsetDetour(start, end, 0.016)),
      buildSimulatedRoute(start, end, buildOffsetDetour(start, end, -0.016)),
    ];
  }

  const scored = candidates.map((r, idx) => ({
    id: `route_${idx}`,
    ...r,
    ...scoreRouteRisk(r.coords, zones, timeMode),
  }));

  const shortest = [...scored].sort((a, b) => a.distanceMeters - b.distanceMeters)[0];
  // Safest minimizes risk score first, preferring reasonably short detours
  const safest = [...scored].sort(
    (a, b) => a.riskScore - b.riskScore || a.distanceMeters - b.distanceMeters
  )[0];

  return {
    shortest,
    safest,
    allSimulated: scored.every((r) => r.source === 'simulated'),
  };
}

export async function searchPlaceNominatim(queryText) {
  const q = String(queryText || '').trim();
  if (q.length < 2) return [];
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=in&q=${encodeURIComponent(q)}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!resp.ok) return [];
    const data = await resp.json();
    return data.map((item) => ({
      id: item.place_id,
      label: item.display_name.split(',').slice(0, 2).join(','),
      lat: Number(item.lat),
      lng: Number(item.lon),
    }));
  } catch {
    return [];
  }
}

export function formatDistance(meters) {
  if (!meters && meters !== 0) return '—';
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export function formatMinutes(seconds) {
  const mins = Math.max(1, Math.round((seconds || 0) / 60));
  return `${mins} min`;
}
