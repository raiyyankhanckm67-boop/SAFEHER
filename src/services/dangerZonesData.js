/**
 * Sample Danger Zones — DEMO DATA ONLY (Bengaluru, India)
 *
 * IMPORTANT: These coordinates and risk scores are illustrative placeholders
 * for testing the Phase 1 heatmap and day/night risk toggle. They are NOT
 * live crime records, police feeds, or verified safety ratings.
 *
 * Schema matches Firestore `danger_zones/{zoneId}` documents.
 */
export const DEMO_MAP_CENTER = {
  lat: 12.9716,
  lng: 77.5946,
  accuracy: 120,
  isDemoFallback: true,
  label: 'Bengaluru City Center (Demo Fallback)',
};

export const SAMPLE_DANGER_ZONES = [
  {
    id: 'demo-zone-majestic',
    name: 'Kempegowda Bus Terminal Approach (Sample)',
    area: 'Majestic / Gandhinagar',
    lat: 12.9767,
    lng: 77.5713,
    radiusMeters: 420,
    dayRisk: 0.48,
    nightRisk: 0.88,
    factors: ['Heavy late-night transit crowd', 'Dimly lit underpass approaches'],
    isDemoData: true,
  },
  {
    id: 'demo-zone-krmarket',
    name: 'KR Market Rear Lanes (Sample)',
    area: 'KR Market',
    lat: 12.9634,
    lng: 77.5762,
    radiusMeters: 380,
    dayRisk: 0.56,
    nightRisk: 0.92,
    factors: ['Low foot traffic after 9 PM', 'Narrow unlit stretches'],
    isDemoData: true,
  },
  {
    id: 'demo-zone-shivajinagar',
    name: 'Shivajinagar Side Streets (Sample)',
    area: 'Shivajinagar',
    lat: 12.9857,
    lng: 77.6057,
    radiusMeters: 360,
    dayRisk: 0.36,
    nightRisk: 0.72,
    factors: ['Uneven street lighting', 'Limited open shops late at night'],
    isDemoData: true,
  },
  {
    id: 'demo-zone-silkboard',
    name: 'Silk Board Service Road (Sample)',
    area: 'BTM / Silk Board',
    lat: 12.9177,
    lng: 77.6238,
    radiusMeters: 450,
    dayRisk: 0.44,
    nightRisk: 0.84,
    factors: ['Isolated flyover service lanes', 'Fast traffic with sparse pedestrian paths'],
    isDemoData: true,
  },
  {
    id: 'demo-zone-hebbal',
    name: 'Hebbal Flyover Walkway (Sample)',
    area: 'Hebbal',
    lat: 13.0358,
    lng: 77.597,
    radiusMeters: 400,
    dayRisk: 0.30,
    nightRisk: 0.76,
    factors: ['Isolated bus stop pockets at night', 'Long unmonitored stretch'],
    isDemoData: true,
  },
  {
    id: 'demo-zone-kormangala',
    name: 'Koramangala 80ft Ring Edge (Sample)',
    area: 'Koramangala',
    lat: 12.9352,
    lng: 77.6245,
    radiusMeters: 340,
    dayRisk: 0.24,
    nightRisk: 0.58,
    factors: ['Active evening zone', 'Quieter interior cross-roads after midnight'],
    isDemoData: true,
  },
  {
    id: 'demo-zone-indiranagar',
    name: 'Indiranagar 100ft Side Lanes (Sample)',
    area: 'Indiranagar',
    lat: 12.9784,
    lng: 77.6408,
    radiusMeters: 340,
    dayRisk: 0.20,
    nightRisk: 0.46,
    factors: ['Well-lit main street', 'Moderate risk in quieter residential pockets'],
    isDemoData: true,
  },
  {
    id: 'demo-zone-jayanagar',
    name: 'Jayanagar 4th Block Park Edge (Sample)',
    area: 'Jayanagar',
    lat: 12.9299,
    lng: 77.5824,
    radiusMeters: 360,
    dayRisk: 0.18,
    nightRisk: 0.42,
    factors: ['Generally well-patrolled', 'Quiet park perimeter after closing'],
    isDemoData: true,
  },
  {
    id: 'demo-zone-whitefield',
    name: 'Whitefield Tech Park Link Road (Sample)',
    area: 'Whitefield',
    lat: 12.9698,
    lng: 77.7499,
    radiusMeters: 420,
    dayRisk: 0.26,
    nightRisk: 0.69,
    factors: ['Sparse pedestrian presence post office hours', 'Wide unlit median stretches'],
    isDemoData: true,
  },
  {
    id: 'demo-zone-yeshwanthpur',
    name: 'Yeshwanthpur Station East Gate (Sample)',
    area: 'Yeshwanthpur',
    lat: 13.0285,
    lng: 77.5406,
    radiusMeters: 380,
    dayRisk: 0.34,
    nightRisk: 0.78,
    factors: ['Late train arrivals', 'Industrial approach road'],
    isDemoData: true,
  },
];

export function getZoneRiskValue(zone, timeMode) {
  return timeMode === 'night' ? zone.nightRisk : zone.dayRisk;
}

export function getRiskLevel(score) {
  if (score >= 0.72) return 'high';
  if (score >= 0.45) return 'medium';
  return 'low';
}
