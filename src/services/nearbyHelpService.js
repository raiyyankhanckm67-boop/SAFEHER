/**
 * Nearby Police Stations & Hospitals Service
 *
 * Uses the free OpenStreetMap Overpass API with zero paid keys.
 * Falls back cleanly to sample Bengaluru emergency locations (clearly flagged)
 * if offline, rate-limited, or blocked by a restrictive network.
 */
import { distanceMeters } from './locationService';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

const SAMPLE_NEARBY_PLACES = [
  {
    id: 'sample-police-1',
    name: 'Cubbon Park Police Station (Sample)',
    type: 'police',
    lat: 12.9762,
    lng: 77.5993,
    phone: '112',
    isEmergencyFallbackPhone: true,
    address: 'Kasturba Road, Bengaluru',
    isSampleFallback: true,
  },
  {
    id: 'sample-police-2',
    name: 'Ashok Nagar Police Station (Sample)',
    type: 'police',
    lat: 12.9669,
    lng: 77.6061,
    phone: '100',
    isEmergencyFallbackPhone: true,
    address: 'Commissariat Road, Bengaluru',
    isSampleFallback: true,
  },
  {
    id: 'sample-police-3',
    name: 'High Grounds Police Station (Sample)',
    type: 'police',
    lat: 12.9892,
    lng: 77.5844,
    phone: '112',
    isEmergencyFallbackPhone: true,
    address: 'Millers Road, Bengaluru',
    isSampleFallback: true,
  },
  {
    id: 'sample-hospital-1',
    name: 'Bowring & Lady Curzon Hospital (Sample)',
    type: 'hospital',
    lat: 12.9822,
    lng: 77.6041,
    phone: '108',
    isEmergencyFallbackPhone: true,
    address: 'Shivajinagar, Bengaluru',
    isSampleFallback: true,
  },
  {
    id: 'sample-hospital-2',
    name: "St. Martha's Hospital (Sample)",
    type: 'hospital',
    lat: 12.9718,
    lng: 77.5867,
    phone: '108',
    isEmergencyFallbackPhone: true,
    address: 'Nrupathunga Road, Bengaluru',
    isSampleFallback: true,
  },
  {
    id: 'sample-hospital-3',
    name: 'Mallya Hospital (Sample)',
    type: 'hospital',
    lat: 12.9656,
    lng: 77.5964,
    phone: '108',
    isEmergencyFallbackPhone: true,
    address: 'Vittal Mallya Road, Bengaluru',
    isSampleFallback: true,
  },
];

function extractPhone(tags = {}, type = 'police') {
  const raw =
    tags.phone ||
    tags['contact:phone'] ||
    tags['contact:mobile'] ||
    tags['emergency:phone'] ||
    '';
  const cleaned = String(raw).split(/[;,]/)[0].trim();
  if (cleaned && /[0-9]{3,}/.test(cleaned)) {
    return {
      phone: cleaned,
      isEmergencyFallbackPhone: false,
    };
  }
  return {
    phone: type === 'police' ? '112' : '108',
    isEmergencyFallbackPhone: true,
  };
}

function buildAddress(tags = {}) {
  const parts = [
    tags['addr:street'],
    tags['addr:suburb'] || tags['addr:neighbourhood'],
    tags['addr:city'],
  ].filter(Boolean);
  return parts.join(', ');
}

function normalizeElement(el, userLocation) {
  const tags = el?.tags || {};
  const type = tags.amenity === 'hospital' ? 'hospital' : tags.amenity === 'police' ? 'police' : null;
  if (!type) return null;

  const lat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
  const lng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;

  const { phone, isEmergencyFallbackPhone } = extractPhone(tags, type);
  const name =
    tags.name ||
    tags['name:en'] ||
    (type === 'police' ? 'Police Station' : 'Hospital');

  return {
    id: `${el.type}-${el.id}`,
    name: String(name).trim(),
    type,
    lat,
    lng,
    phone,
    isEmergencyFallbackPhone,
    address: buildAddress(tags),
    distanceMeters: Math.round(distanceMeters(userLocation, { lat, lng })),
    isSampleFallback: false,
  };
}

async function queryOverpass(endpoint, overpassQuery, timeoutMs = 7000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      },
      body: `data=${encodeURIComponent(overpassQuery)}`,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Overpass HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export function formatDistanceLabel(meters) {
  if (!Number.isFinite(meters)) return '—';
  if (meters < 1000) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export async function fetchNearbyHelp(userLocation, radiusMeters = 5000) {
  const lat = Number(userLocation?.lat ?? 12.9716);
  const lng = Number(userLocation?.lng ?? 77.5946);
  const origin = { lat, lng };

  const overpassQuery = `[out:json][timeout:10];(node["amenity"="police"](around:${radiusMeters},${lat},${lng});way["amenity"="police"](around:${radiusMeters},${lat},${lng});node["amenity"="hospital"](around:${radiusMeters},${lat},${lng});way["amenity"="hospital"](around:${radiusMeters},${lat},${lng}););out center 50;`;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const json = await queryOverpass(endpoint, overpassQuery, 7000);
      const elements = Array.isArray(json?.elements) ? json.elements : [];
      const seen = new Set();
      const places = elements
        .map((el) => normalizeElement(el, origin))
        .filter((p) => {
          if (!p) return false;
          const dedupeKey = `${p.type}:${p.name.toLowerCase()}:${p.lat.toFixed(3)}:${p.lng.toFixed(3)}`;
          if (seen.has(dedupeKey)) return false;
          seen.add(dedupeKey);
          return true;
        })
        .sort((a, b) => a.distanceMeters - b.distanceMeters)
        .slice(0, 30);

      if (places.length > 0) {
        return { places, isSampleFallback: false };
      }
    } catch {
      // Try next mirror or fall back cleanly below
    }
  }

  const fallback = SAMPLE_NEARBY_PLACES.map((p) => ({
    ...p,
    distanceMeters: Math.round(distanceMeters(origin, p)),
  })).sort((a, b) => a.distanceMeters - b.distanceMeters);

  return { places: fallback, isSampleFallback: true };
}
