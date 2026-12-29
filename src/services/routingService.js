/**
 * SafeHer Safe Route Engine (OSRM profiles + Danger-Zone Risk Weighting)
 *
 * Supports travel modes:
 *   - walking (OSRM profile: foot)
 *   - bicycle (OSRM profile: bike)
 *   - car (OSRM profile: car)
 *   - bus (nearest bus stops via free Overpass API + walking route to selected stop)
 *
 * Includes a clearly labeled estimated fallback when offline or rate-limited.
 */
import { getZoneRiskValue } from './dangerZonesData';

export const TRAVEL_MODES = [
  { id: 'walking', osrmProfile: 'foot', speedMps: 1.35 }, // ~4.8 km/h
  { id: 'bicycle', osrmProfile: 'bike', speedMps: 4.2 },  // ~15 km/h
  { id: 'car', osrmProfile: 'car', speedMps: 8.3 },       // ~30 km/h city avg
  { id: 'bus', osrmProfile: 'foot', speedMps: 1.35 },     // walk to nearest stop
];

export const PRESET_DESTINATIONS = [
  { id: 'indiranagar', label: 'Indiranagar Metro', lat: 12.9784, lng: 77.6387 },
  { id: 'koramangala', label: 'Koramangala Sony Signal', lat: 12.9357, lng: 77.6245 },
  { id: 'jayanagar', label: 'Jayanagar 4th Block', lat: 12.9299, lng: 77.5838 },
  { id: 'mgroad', label: 'MG Road Metro', lat: 12.9756, lng: 77.6066 },
  { id: 'majestic', label: 'Majestic Bus Station', lat: 12.9767, lng: 77.5713 },
  { id: 'whitefield', label: 'Whitefield Hope Farm', lat: 12.9844, lng: 77.752 },
];

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const SAMPLE_BUS_STOPS = [
  {
    id: 'sample-bus-1',
    label: 'Chinnaswamy Stadium Bus Stop (Sample)',
    lat: 12.9781,
    lng: 77.5996,
    isSampleFallback: true,
  },
  {
    id: 'sample-bus-2',
    label: 'Kasturba Road Bus Stop (Sample)',
    lat: 12.9744,
    lng: 77.5978,
    isSampleFallback: true,
  },
  {
    id: 'sample-bus-3',
    label: 'MG Road Metro Bus Stop (Sample)',
    lat: 12.9755,
    lng: 77.6062,
    isSampleFallback: true,
  },
  {
    id: 'sample-bus-4',
    label: 'Hudson Circle Bus Stop (Sample)',
    lat: 12.9665,
    lng: 77.5877,
    isSampleFallback: true,
  },
  {
    id: 'sample-bus-5',
    label: 'Shivajinagar Bus Stand (Sample)',
    lat: 12.9857,
    lng: 77.6057,
    isSampleFallback: true,
  },
];

function getModeConfig(travelMode) {
  return TRAVEL_MODES.find((m) => m.id === travelMode) || TRAVEL_MODES[0];
}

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

function estimateDurationSeconds(distMeters, travelMode, osrmDurationSeconds = null) {
  const cfg = getModeConfig(travelMode);
  if (travelMode === 'car' && typeof osrmDurationSeconds === 'number' && osrmDurationSeconds > 0) {
    return Math.round(osrmDurationSeconds);
  }
  return Math.round(distMeters / cfg.speedMps);
}

export function scoreRouteRisk(coordsLatLng, zones = [], timeMode = 'night') {
  if (!coordsLatLng?.length || !zones.length) {
    return { riskScore: 12, highRiskHits: 0, hitZoneNames: [] };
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

function buildSimulatedRoute(start, end, via = null, travelMode = 'walking') {
  const pts = [];
  const steps = 18;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    if (via) {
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
    durationSeconds: estimateDurationSeconds(dist, travelMode),
    source: 'simulated',
    travelMode,
  };
}

async function fetchOsrmRoutes(coordsList, travelMode = 'walking') {
  const { osrmProfile } = getModeConfig(travelMode);
  const coordStr = coordsList.map((p) => `${p.lng},${p.lat}`).join(';');
  const url = `https://router.project-osrm.org/route/v1/${osrmProfile}/${coordStr}?alternatives=true&overview=full&geometries=geojson`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!resp.ok) throw new Error(`Routing HTTP ${resp.status}`);
  const data = await resp.json();
  if (data.code !== 'Ok' || !Array.isArray(data.routes) || !data.routes.length) {
    throw new Error('No route returned');
  }
  return data.routes.map((r) => ({
    coords: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    distanceMeters: Math.round(r.distance),
    durationSeconds: estimateDurationSeconds(r.distance, travelMode, r.duration),
    source: 'osrm',
    travelMode,
    osrmProfile,
  }));
}

export async function findSafeAndShortestRoutes({
  start,
  end,
  zones,
  timeMode = 'night',
  travelMode = 'walking',
}) {
  let candidates = [];
  const straightDist = distanceMeters(start.lat, start.lng, end.lat, end.lng);
  // Smaller perpendicular detour for short walks (e.g. walk to a nearby bus stop)
  const detourDeg = straightDist < 1500 ? 0.004 : 0.014;

  try {
    const directRoutes = await fetchOsrmRoutes([start, end], travelMode);
    candidates.push(...directRoutes);

    if (candidates.length < 3) {
      const detourA = buildOffsetDetour(start, end, detourDeg);
      const detourB = buildOffsetDetour(start, end, -detourDeg);
      const extra = await Promise.allSettled([
        fetchOsrmRoutes([start, detourA, end], travelMode),
        fetchOsrmRoutes([start, detourB, end], travelMode),
      ]);
      extra.forEach((res) => {
        if (res.status === 'fulfilled') candidates.push(res.value[0]);
      });
    }
  } catch {
    // Offline or blocked: fall back honestly to estimated routes
    const simDeg = straightDist < 1500 ? 0.0045 : 0.016;
    candidates = [
      buildSimulatedRoute(start, end, null, travelMode),
      buildSimulatedRoute(start, end, buildOffsetDetour(start, end, simDeg), travelMode),
      buildSimulatedRoute(start, end, buildOffsetDetour(start, end, -simDeg), travelMode),
    ];
  }

  const scored = candidates.map((r, idx) => ({
    id: `route_${idx}`,
    ...r,
    ...scoreRouteRisk(r.coords, zones, timeMode),
  }));

  const shortest = [...scored].sort((a, b) => a.distanceMeters - b.distanceMeters)[0];
  const safest = [...scored].sort(
    (a, b) => a.riskScore - b.riskScore || a.distanceMeters - b.distanceMeters
  )[0];

  return {
    shortest,
    safest,
    travelMode,
    allSimulated: scored.every((r) => r.source === 'simulated'),
  };
}

export async function fetchNearbyBusStops(origin, radiusMeters = 1800) {
  const lat = Number(origin?.lat ?? 12.9716);
  const lng = Number(origin?.lng ?? 77.5946);
  const overpassQuery = `[out:json][timeout:8];(node["highway"="bus_stop"](around:${radiusMeters},${lat},${lng});node["public_transport"="platform"]["bus"="yes"](around:${radiusMeters},${lat},${lng}););out 25;`;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      let data = null;
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: `data=${encodeURIComponent(overpassQuery)}`,
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Overpass HTTP ${res.status}`);
        data = await res.json();
      } finally {
        clearTimeout(timer);
      }

      const elements = Array.isArray(data?.elements) ? data.elements : [];
      const seen = new Set();
      const stops = elements
        .map((el) => {
          const tags = el?.tags || {};
          const stopLat = el.lat;
          const stopLng = el.lon;
          if (typeof stopLat !== 'number' || typeof stopLng !== 'number') return null;
          const label = String(tags.name || tags['name:en'] || 'Bus Stop').trim();
          const key = `${label.toLowerCase()}:${stopLat.toFixed(3)}:${stopLng.toFixed(3)}`;
          if (seen.has(key)) return null;
          seen.add(key);
          return {
            id: `bus-${el.id}`,
            label,
            lat: stopLat,
            lng: stopLng,
            distanceMeters: Math.round(distanceMeters(lat, lng, stopLat, stopLng)),
            isSampleFallback: false,
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.distanceMeters - b.distanceMeters)
        .slice(0, 8);

      if (stops.length > 0) {
        return { stops, isSampleFallback: false };
      }
    } catch {
      // Try next mirror or fall back cleanly below
    }
  }

  const fallback = SAMPLE_BUS_STOPS.map((s) => ({
    ...s,
    distanceMeters: Math.round(distanceMeters(lat, lng, s.lat, s.lng)),
  })).sort((a, b) => a.distanceMeters - b.distanceMeters);

  return { stops: fallback, isSampleFallback: true };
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
