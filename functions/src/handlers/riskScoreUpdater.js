/**
 * Cloud Function 6: riskScoreUpdater (Seed of SafeHer AI Risk Prediction)
 *
 * Trigger: Cloud Scheduler every 30 minutes.
 * Recomputes `danger_zones/{zoneId}` scores using:
 *   - Base zone day/night baseline risk
 *   - Current time of day (IST day vs night weighting)
 *   - Nearby community `reports` (weighted by severity and recency decay)
 *   - Recent `sos_events` incidents near the zone
 *
 * Pure `computeZoneRiskScore()` is exported separately for unit testing.
 */
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { COLLECTIONS, REGION } = require('../config');

function distanceKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad((b.lat || 0) - (a.lat || 0));
  const dLng = toRad((b.lng || 0) - (a.lng || 0));
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat || 0)) * Math.cos(toRad(b.lat || 0)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function clamp01(val) {
  return Math.max(0.05, Math.min(0.99, Number(val.toFixed(3))));
}

function isNightHourIst(date = new Date()) {
  const istHour = Number(
    new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    }).format(date)
  );
  return istHour >= 19 || istHour < 6;
}

function computeZoneRiskScore({ zone, reports = [], recentIncidents = [], nowMs = Date.now(), isNight = false }) {
  const baseDay = typeof zone.baseDayRisk === 'number' ? zone.baseDayRisk : zone.dayRisk ?? 0.3;
  const baseNight = typeof zone.baseNightRisk === 'number' ? zone.baseNightRisk : zone.nightRisk ?? 0.55;
  const radiusKm = Math.max(0.3, (zone.radiusMeters || 400) / 1000) * 1.5;

  // Age-decayed contribution from nearby APPROVED community safety reports (last 30 days)
  let reportBoost = 0;
  let nearbyReports = 0;
  for (const r of reports) {
    if (r.status !== undefined && r.status !== 'approved') continue; // Strictly approved reports only
    if (typeof r.lat !== 'number' || typeof r.lng !== 'number') continue;
    if (distanceKm(zone, r) > radiusKm) continue;
    const ageDays = Math.max(0, (nowMs - (r.createdAtMs || nowMs)) / (24 * 60 * 60 * 1000));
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
    const ageDays = Math.max(0, (nowMs - (ev.startedAtMs || nowMs)) / (24 * 60 * 60 * 1000));
    if (ageDays > 14) continue;
    const decay = Math.exp(-ageDays / 5);
    incidentBoost += 0.12 * decay;
    nearbyIncidents += 1;
  }

  const dayRisk = clamp01(baseDay + reportBoost * 0.8 + incidentBoost * 0.8);
  const nightRisk = clamp01(baseNight + reportBoost * 1.15 + incidentBoost * 1.15);
  const currentRisk = isNight ? nightRisk : dayRisk;

  return {
    dayRisk,
    nightRisk,
    currentRisk,
    nearbyReports,
    nearbyIncidents,
    timeBucket: isNight ? 'night' : 'day',
  };
}

function createRiskScoreUpdater({ admin, db }) {
  return onSchedule(
    {
      schedule: 'every 30 minutes',
      region: REGION,
      timeZone: 'Asia/Kolkata',
      retryCount: 2,
    },
    async () => {
      const zonesSnap = await db.collection(COLLECTIONS.DANGER_ZONES).get();
      if (zonesSnap.empty) return;

      const nowMs = Date.now();
      const thirtyDaysAgo = admin.firestore.Timestamp.fromMillis(nowMs - 30 * 24 * 60 * 60 * 1000);
      const fourteenDaysAgo = admin.firestore.Timestamp.fromMillis(nowMs - 14 * 24 * 60 * 60 * 1000);

      const [reportsSnap, sosSnap] = await Promise.all([
        db
          .collection(COLLECTIONS.REPORTS)
          .where('status', '==', 'approved')
          .where('createdAt', '>=', thirtyDaysAgo)
          .get(),
        db.collection(COLLECTIONS.SOS_EVENTS).where('startedAt', '>=', fourteenDaysAgo).get(),
      ]);

      const reports = reportsSnap.docs.map((d) => {
        const x = d.data();
        return { ...x, createdAtMs: x.createdAt?.toMillis ? x.createdAt.toMillis() : nowMs };
      });
      const recentIncidents = sosSnap.docs.map((d) => {
        const x = d.data();
        return { ...x, startedAtMs: x.startedAt?.toMillis ? x.startedAt.toMillis() : nowMs };
      });

      const night = isNightHourIst(new Date(nowMs));
      const batch = db.batch();

      zonesSnap.docs.forEach((docSnap) => {
        const zone = docSnap.data();
        const computed = computeZoneRiskScore({
          zone,
          reports,
          recentIncidents,
          nowMs,
          isNight: night,
        });

        batch.update(docSnap.ref, {
          dayRisk: computed.dayRisk,
          nightRisk: computed.nightRisk,
          currentRisk: computed.currentRisk,
          timeBucket: computed.timeBucket,
          signalCounts: {
            nearbyReports: computed.nearbyReports,
            nearbyIncidents: computed.nearbyIncidents,
          },
          lastComputedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      });

      await batch.commit();
      console.log(`riskScoreUpdater refreshed ${zonesSnap.size} danger zones (${night ? 'night' : 'day'}).`);
    }
  );
}

module.exports = { createRiskScoreUpdater, computeZoneRiskScore, isNightHourIst, distanceKm };
