const test = require('node:test');
const assert = require('node:assert/strict');
const { computeZoneRiskScore } = require('../src/handlers/riskScoreUpdater');
const { buildSosMessage, buildSafeUpdateMessage } = require('../src/utils/messageBuilder');

test('computeZoneRiskScore raises risk ONLY with approved reports and recent SOS incidents', () => {
  const nowMs = Date.now();
  const zone = {
    lat: 12.9716,
    lng: 77.5946,
    radiusMeters: 400,
    baseDayRisk: 0.3,
    baseNightRisk: 0.6,
  };

  const baseline = computeZoneRiskScore({ zone, reports: [], recentIncidents: [], nowMs, isNight: true });
  const elevated = computeZoneRiskScore({
    zone,
    reports: [
      { lat: 12.972, lng: 77.595, severity: 0.9, status: 'approved', createdAtMs: nowMs - 3600 * 1000 },
      { lat: 12.972, lng: 77.595, severity: 1.0, status: 'pending', createdAtMs: nowMs - 3600 * 1000 },
      { lat: 12.972, lng: 77.595, severity: 1.0, status: 'rejected', createdAtMs: nowMs - 3600 * 1000 },
    ],
    recentIncidents: [
      { initialLocation: { lat: 12.9718, lng: 77.5948 }, startedAtMs: nowMs - 2 * 3600 * 1000 },
    ],
    nowMs,
    isNight: true,
  });

  assert.equal(baseline.currentRisk, baseline.nightRisk);
  assert.ok(elevated.nightRisk > baseline.nightRisk);
  assert.ok(elevated.dayRisk > baseline.dayRisk);
  assert.equal(elevated.nearbyReports, 1); // pending & rejected excluded
  assert.equal(elevated.nearbyIncidents, 1);
});

test('buildSosMessage includes medical info ONLY when user allowed it', () => {
  const baseArgs = {
    eventId: 'evt_1',
    userProfile: { displayName: 'Ananya Rao', medicalInfo: { bloodGroup: 'O+', allergies: 'Penicillin' } },
    contact: { id: 'c1', name: 'Meera', priority: 1 },
    appBaseUrl: 'https://safeher.example',
  };

  const allowed = buildSosMessage({
    ...baseArgs,
    eventData: {
      shareMedicalInSos: true,
      medicalSnapshot: { bloodGroup: 'O+', allergies: 'Penicillin' },
      initialLocation: { lat: 12.97, lng: 77.59 },
      ackToken: 'tok123',
    },
  });
  const hidden = buildSosMessage({
    ...baseArgs,
    eventData: {
      shareMedicalInSos: false,
      medicalSnapshot: null,
      initialLocation: { lat: 12.97, lng: 77.59 },
      ackToken: 'tok123',
    },
  });

  assert.match(allowed.body, /Blood: O\+/);
  assert.match(allowed.body, /Penicillin/);
  assert.match(allowed.body, /ack=evt_1/);
  assert.doesNotMatch(hidden.body, /Penicillin/);
  assert.match(hidden.body, /Not shared/);

  const safeMsg = buildSafeUpdateMessage({ eventData: { userName: 'Ananya Rao' }, userProfile: {} });
  assert.match(safeMsg.body, /I am safe/);
});
