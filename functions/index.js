/**
 * SafeHer Phase 2 — Firebase Cloud Functions Scaffold
 *
 * IMPORTANT: No hardcoded API keys! Configure secrets via Firebase Secret Manager:
 *   firebase functions:secrets:set TWILIO_ACCOUNT_SID
 *   firebase functions:secrets:set TWILIO_AUTH_TOKEN
 *   firebase functions:secrets:set TWILIO_WHATSAPP_FROM
 *   firebase functions:secrets:set TWILIO_SMS_FROM
 *   firebase functions:secrets:set WHATSAPP_CLOUD_TOKEN
 *   firebase functions:secrets:set WHATSAPP_PHONE_NUMBER_ID
 *   firebase functions:secrets:set MSG91_AUTH_KEY
 *   firebase functions:secrets:set APP_BASE_URL
 *
 * What these functions do when deployed:
 *  1. dispatchSosAlerts   — Firestore onDocumentCreated trigger for `sos_events/{eventId}`.
 *                           Sends FCM Push -> WhatsApp -> SMS fallback to priority #1 contact.
 *  2. escalateSosAlerts   — Scheduled every 1 minute to check active unacknowledged SOS events
 *                           whose `nextEscalationAt <= now`, then alerts the next contact + admin.
 *  3. acknowledgeSosAlert — HTTPS endpoint verifying `ackToken` and recording `I am responding`,
 *                           acknowledged contact info, and `responseTimeSeconds`.
 */
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { onRequest } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');

admin.initializeApp();
const db = admin.firestore();

const ESCALATION_DELAY_MS = 2 * 60 * 1000; // 2 minutes

function buildAlertMessage(event, contact, appBaseUrl) {
  const loc = event.lastLocation || event.initialLocation || {};
  const osmUrl =
    typeof loc.lat === 'number' && typeof loc.lng === 'number'
      ? `https://www.openstreetmap.org/?mlat=${loc.lat}&mlon=${loc.lng}#map=16/${loc.lat}/${loc.lng}`
      : 'Location unavailable';
  const ackUrl = `${appBaseUrl}/?ack=${encodeURIComponent(event.id)}&contact=${encodeURIComponent(
    contact.id || contact.priority
  )}&token=${encodeURIComponent(event.ackToken || '')}`;
  const timeStr = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

  const lines = [
    `🚨 SafeHer SOS Alert`,
    `User: ${event.userName || 'SafeHer User'}`,
    `Time: ${timeStr}`,
    `Live Map: ${osmUrl}`,
  ];

  if (event.shareMedicalInSos && event.medicalSnapshot) {
    const m = event.medicalSnapshot;
    const medParts = [
      m.bloodGroup ? `Blood: ${m.bloodGroup}` : '',
      m.allergies ? `Allergies: ${m.allergies}` : '',
      m.conditions ? `Conditions: ${m.conditions}` : '',
      m.medications ? `Meds: ${m.medications}` : '',
    ].filter(Boolean);
    if (medParts.length) lines.push(`Medical: ${medParts.join(' | ')}`);
  }

  lines.push(`Tap to confirm you are responding: ${ackUrl}`);
  return lines.join('\n');
}

async function sendViaProviders({ contact, message, userFcmToken }) {
  const entries = [];
  const now = Date.now();

  // 1) Push notification (Firebase Cloud Messaging)
  if (userFcmToken) {
    try {
      await admin.messaging().send({
        token: userFcmToken,
        notification: {
          title: 'SafeHer SOS Alert',
          body: `SOS triggered — alerting ${contact.name} (#${contact.priority})`,
        },
      });
      entries.push({ channel: 'push', status: 'sent', simulated: false, timestamp: now });
    } catch (err) {
      entries.push({
        channel: 'push',
        status: 'failed',
        simulated: false,
        error: err.message,
        timestamp: now,
      });
    }
  } else {
    entries.push({
      channel: 'push',
      status: 'simulated',
      simulated: true,
      note: 'No FCM token registered for recipient',
      timestamp: now,
    });
  }

  // 2) WhatsApp (Meta WhatsApp Cloud API or Twilio WhatsApp)
  const hasWhatsAppKeys =
    Boolean(process.env.WHATSAPP_CLOUD_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) ||
    Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_WHATSAPP_FROM);

  if (!hasWhatsAppKeys) {
    entries.push({
      channel: 'whatsapp',
      status: 'simulated',
      simulated: true,
      note: 'WhatsApp API secrets not configured — simulation only',
      timestamp: now,
    });
  } else {
    // Wire provider HTTP call here using fetch() once secrets are set.
    entries.push({
      channel: 'whatsapp',
      status: 'pending_provider_impl',
      simulated: true,
      note: 'Add provider call body after configuring secrets (see PHASE2_SETUP.md)',
      timestamp: now,
    });
  }

  // 3) SMS fallback (Twilio or MSG91)
  const hasSmsKeys =
    Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_SMS_FROM) ||
    Boolean(process.env.MSG91_AUTH_KEY);

  if (!hasSmsKeys) {
    entries.push({
      channel: 'sms',
      status: 'simulated',
      simulated: true,
      note: 'SMS API secrets not configured — simulation only',
      timestamp: now,
    });
  } else {
    entries.push({
      channel: 'sms',
      status: 'pending_provider_impl',
      simulated: true,
      note: 'Add provider call body after configuring secrets (see PHASE2_SETUP.md)',
      timestamp: now,
    });
  }

  return entries;
}

exports.dispatchSosAlerts = onDocumentCreated('sos_events/{eventId}', async (event) => {
  const snap = event.data;
  if (!snap) return;
  const data = { id: snap.id, ...snap.data() };
  if (data.status !== 'active') return;

  const contacts = Array.isArray(data.contactsSnapshot) ? data.contactsSnapshot : [];
  if (!contacts.length) return;

  const first = contacts[0];
  const appBaseUrl = process.env.APP_BASE_URL || 'https://your-safeher-domain.web.app';
  const message = buildAlertMessage(data, first, appBaseUrl);

  const userDoc = await db.collection('users').doc(data.userId).get();
  const userFcmToken = userDoc.exists ? userDoc.data().fcmToken : '';

  const results = await sendViaProviders({ contact: first, message, userFcmToken });
  const anyRealSent = results.some((r) => r.status === 'sent' && !r.simulated);

  const logEntries = results.map((r) => ({
    ...r,
    contactName: first.name,
    contactPhone: first.phone,
    priority: first.priority || 1,
    step: 1,
    target: 'contact',
  }));

  await snap.ref.update({
    alertsSent: anyRealSent,
    escalationStep: 1,
    nextEscalationAt: admin.firestore.Timestamp.fromMillis(Date.now() + ESCALATION_DELAY_MS),
    alertLog: admin.firestore.FieldValue.arrayUnion(...logEntries),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
});

exports.escalateSosAlerts = onSchedule('every 1 minutes', async () => {
  const now = admin.firestore.Timestamp.now();
  const activeSnap = await db
    .collection('sos_events')
    .where('status', '==', 'active')
    .where('acknowledged', '==', false)
    .get();

  const appBaseUrl = process.env.APP_BASE_URL || 'https://your-safeher-domain.web.app';

  for (const docSnap of activeSnap.docs) {
    const data = { id: docSnap.id, ...docSnap.data() };
    if (!data.nextEscalationAt || data.nextEscalationAt.toMillis() > now.toMillis()) {
      continue;
    }

    const contacts = Array.isArray(data.contactsSnapshot) ? data.contactsSnapshot : [];
    const nextStep = (data.escalationStep || 1) + 1;
    const nextContact = contacts[nextStep - 1];
    const logEntries = [];

    if (nextContact) {
      const msg = buildAlertMessage(data, nextContact, appBaseUrl);
      const results = await sendViaProviders({ contact: nextContact, message: msg });
      results.forEach((r) =>
        logEntries.push({
          ...r,
          contactName: nextContact.name,
          contactPhone: nextContact.phone,
          priority: nextContact.priority || nextStep,
          step: nextStep,
          target: 'contact',
        })
      );
    }

    // Notify Admin on escalation
    await db.collection('admin_alerts').add({
      eventId: docSnap.id,
      userName: data.userName || 'SafeHer User',
      status: 'escalated',
      escalationStep: nextStep,
      lastLocation: data.lastLocation || data.initialLocation || null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    logEntries.push({
      channel: 'admin',
      status: 'sent',
      simulated: false,
      target: 'admin',
      contactName: 'SafeHer Admin',
      step: nextStep,
      timestamp: Date.now(),
    });

    await docSnap.ref.update({
      escalationStep: nextStep,
      adminNotified: true,
      adminNotifiedAt: admin.firestore.FieldValue.serverTimestamp(),
      nextEscalationAt: nextStep < contacts.length
        ? admin.firestore.Timestamp.fromMillis(Date.now() + ESCALATION_DELAY_MS)
        : null,
      alertLog: admin.firestore.FieldValue.arrayUnion(...logEntries),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }
});

exports.acknowledgeSosAlert = onRequest({ cors: true }, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const { eventId, token, contactName, contactPhone, priority, channel, note } = req.body || {};
  if (!eventId || !token) {
    res.status(400).json({ error: 'Missing eventId or acknowledgement token.' });
    return;
  }

  const ref = db.collection('sos_events').doc(String(eventId));
  const snap = await ref.get();
  if (!snap.exists) {
    res.status(404).json({ error: 'SOS event not found.' });
    return;
  }

  const data = snap.data();
  if (!data.ackToken || data.ackToken !== token) {
    res.status(403).json({ error: 'Invalid acknowledgement token.' });
    return;
  }

  const startedMs = data.startedAt?.toMillis ? data.startedAt.toMillis() : Date.now();
  const responseTimeSeconds = Math.max(0, Math.round((Date.now() - startedMs) / 1000));

  await ref.update({
    acknowledged: true,
    acknowledgedBy: {
      name: String(contactName || 'Emergency Contact').slice(0, 100),
      phone: String(contactPhone || '').slice(0, 25),
      priority: Number(priority || 1),
      channel: String(channel || 'link').slice(0, 30),
      note: String(note || '').slice(0, 200),
    },
    acknowledgedAt: admin.firestore.FieldValue.serverTimestamp(),
    responseTimeSeconds,
    nextEscalationAt: null,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  res.status(200).json({ ok: true, responseTimeSeconds });
});
