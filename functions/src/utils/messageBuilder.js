/**
 * Alert Message Builders
 * Ensures medical info is included ONLY when `shareMedicalInSos === true`.
 */
function buildOsmUrl(location) {
  if (!location || typeof location.lat !== 'number' || typeof location.lng !== 'number') {
    return 'Location unavailable';
  }
  return `https://www.openstreetmap.org/?mlat=${location.lat}&mlon=${location.lng}#map=16/${location.lat}/${location.lng}`;
}

function buildAckUrl({ appBaseUrl, eventId, contact, ackToken }) {
  const base = String(appBaseUrl || 'https://your-safeher-app.web.app').replace(/\/+$/, '');
  const contactId = contact?.id || contact?.priority || '1';
  const params = new URLSearchParams({
    ack: String(eventId || ''),
    contact: String(contactId),
    token: String(ackToken || ''),
  });
  return `${base}/?${params.toString()}`;
}

function buildSosMessage({ eventId, eventData, userProfile, contact, appBaseUrl, isEscalation = false }) {
  const userName = userProfile?.displayName || eventData?.userName || 'SafeHer User';
  const loc = eventData?.lastLocation || eventData?.initialLocation || null;
  const mapUrl = buildOsmUrl(loc);
  const ackUrl = buildAckUrl({
    appBaseUrl,
    eventId,
    contact,
    ackToken: eventData?.ackToken,
  });

  const startedDate =
    eventData?.startedAt && typeof eventData.startedAt.toDate === 'function'
      ? eventData.startedAt.toDate()
      : new Date();
  const timeStr = startedDate.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const header = isEscalation
    ? `🚨 SafeHer ESCALATED SOS Alert (no reply in 2 min)`
    : `🚨 SafeHer SOS Emergency Alert`;

  const lines = [
    header,
    `User: ${userName}`,
    `Time (IST): ${timeStr}`,
    `Live Map: ${mapUrl}`,
  ];

  const allowMedical = Boolean(eventData?.shareMedicalInSos);
  const med = allowMedical ? eventData?.medicalSnapshot || userProfile?.medicalInfo : null;

  if (allowMedical && med) {
    const parts = [
      med.bloodGroup ? `Blood: ${med.bloodGroup}` : '',
      med.allergies ? `Allergies: ${med.allergies}` : '',
      med.conditions ? `Conditions: ${med.conditions}` : '',
      med.medications ? `Meds: ${med.medications}` : '',
      med.emergencyNote ? `Note: ${med.emergencyNote}` : '',
    ].filter(Boolean);
    if (parts.length > 0) {
      lines.push(`Medical Info: ${parts.join(' | ')}`);
    }
  } else {
    lines.push('Medical Info: Not shared (user privacy preference)');
  }

  lines.push(`Confirm you are responding: ${ackUrl}`);

  return {
    title: isEscalation ? 'SafeHer Escalated SOS' : 'SafeHer SOS Alert',
    body: lines.join('\n'),
    ackUrl,
    mapUrl,
  };
}

function buildSafeUpdateMessage({ eventData, userProfile }) {
  const userName = userProfile?.displayName || eventData?.userName || 'SafeHer User';
  const timeStr = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  return {
    title: 'SafeHer Update — User is Safe',
    body: `✅ SafeHer Update: ${userName} has marked "I am safe" at ${timeStr} (IST). Live tracking has stopped. Thank you for being ready to help.`,
  };
}

module.exports = {
  buildOsmUrl,
  buildAckUrl,
  buildSosMessage,
  buildSafeUpdateMessage,
};
