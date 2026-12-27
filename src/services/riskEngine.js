/**
 * SafeHer Phase 4 — Client-Side Dynamic Risk Engine
 *
 * Mirrors the exact algorithm in `functions/src/handlers/riskScoreUpdater.js`
 * so Day/Night risk scoring, approved community reports, and recent SOS incidents
 * dynamically update the heatmap even on the FREE Firebase Spark plan (before
 * Cloud Functions deploy on Blaze).
 *
 * NOTE: Marked transparently as client-side risk scoring in the UI.
 */

export function distanceKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad((b.lat || 0) - (a.lat || 0));
  const dLng = toRad((b.lng || 0) - (a.lng || 0));
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat || 0)) * Math.cos(toRad(b.lat || 0)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function clampRisk(val) {
  return Math.max(0.05, Math.min(0.99, Number(Number(val).toFixed(3))));
}

/**
 * Returns true if current (or provided) date falls within night hours (19:00–05:59 IST).
 */
export function isNightHourIst(date = new Date()) {
  try {
    const istHour = Number(
      new Intl.DateTimeFormat('en-US', {
        hour: 'numeric',
        hour12: false,
        timeZone: 'Asia/Kolkata',
      }).format(date)
    );
    return istHour >= 19 || istHour < 6;
  } catch {
    const h = date.getHours();
    return h >= 19 || h < 6;
  }
}

export function toMillis(val, fallback = Date.now()) {
  if (!val) return fallback;
  if (typeof val === 'number') return val;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val === 'string') return Date.parse(val) || fallback;
  return fallback;
}

/**
 * Recomputes a single zone's dayRisk, nightRisk, and currentRisk using the same
 * age-decayed formula as `functions/src/handlers/riskScoreUpdater.js`.
 */
export function computeZoneRiskScore({
  zone,
  reports = [],
  recentIncidents = [],
  nowMs = Date.now(),
  isNight = isNightHourIst(new Date(nowMs)),
}) {
  const baseDay = typeof zone.baseDayRisk === 'number' ? zone.baseDayRisk : zone.dayRisk ?? 0.3;
  const baseNight =
    typeof zone.baseNightRisk === 'number'
      ? zone.baseNightRisk
      : zone.nightRisk ?? Math.min(0.95, baseDay + 0.25);
  const radiusKm = Math.max(0.3, (zone.radiusMeters || 400) / 1000) * 1.5;

  // Age-decayed contribution from nearby APPROVED reports only (last 30 days)
  let reportBoost = 0;
  let nearbyReports = 0;
  for (const r of reports) {
    if (r.status !== 'approved') continue;
    if (typeof r.lat !== 'number' || typeof r.lng !== 'number') continue;
    if (distanceKm(zone, r) > radiusKm) continue;
    const createdAtMs = toMillis(r.createdAtMs ?? r.createdAt, nowMs);
    const ageDays = Math.max(0, (nowMs - createdAtMs) / (24 * 60 * 60 * 1000));
    if (ageDays > 30) continue;
    const decay = Math.exp(-ageDays / 10);
    const severity = Math.max(0.1, Math.min(1, Number(r.severity ?? 0.5)));
    reportBoost += 0.08 * severity * decay;
    nearbyReports += 1;
  }

  // Age-decayed contribution from recent nearby SOS events (last 14 days)
  let incidentBoost = 0;
  let nearbyIncidents = 0;
  for (const ev of recentIncidents) {
    const loc = ev.lastLocation || ev.initialLocation;
    if (!loc || typeof loc.lat !== 'number' || typeof loc.lng !== 'number') continue;
    if (distanceKm(zone, loc) > radiusKm) continue;
    const startedAtMs = toMillis(ev.startedAtMs ?? ev.startedAt, nowMs);
    const ageDays = Math.max(0, (nowMs - startedAtMs) / (24 * 60 * 60 * 1000));
    if (ageDays > 14) continue;
    const decay = Math.exp(-ageDays / 5);
    incidentBoost += 0.12 * decay;
    nearbyIncidents += 1;
  }

  // Night multiplier boosts effective risk during 19:00–05:59 IST
  const dayRisk = clampRisk(baseDay + reportBoost * 0.8 + incidentBoost * 0.8);
  const nightRisk = clampRisk(baseNight + reportBoost * 1.15 + incidentBoost * 1.15);
  const currentRisk = isNight ? nightRisk : dayRisk;

  return {
    baseDayRisk: clampRisk(baseDay),
    baseNightRisk: clampRisk(baseNight),
    dayRisk,
    nightRisk,
    currentRisk,
    timeBucket: isNight ? 'night' : 'day',
    signalCounts: {
      nearbyReports,
      nearbyIncidents,
    },
    lastComputedAt: nowMs,
  };
}

/**
 * Recomputes all danger zones against approved reports and recent SOS incidents.
 */
export function recomputeAllZones({
  zones = [],
  reports = [],
  recentIncidents = [],
  nowMs = Date.now(),
  isNight = isNightHourIst(new Date(nowMs)),
}) {
  return zones.map((zone) => {
    const computed = computeZoneRiskScore({ zone, reports, recentIncidents, nowMs, isNight });
    return {
      ...zone,
      ...computed,
      riskEngineSource: 'client_spark', // Transparent flag until Cloud Functions deploy on Blaze
    };
  });
}
