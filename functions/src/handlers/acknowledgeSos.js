/**
 * Cloud Function 2: acknowledgeSos (HTTPS Callable)
 *
 * Security model:
 *   - Contacts do NOT need full read/write access to `sos_events`.
 *   - They submit `{ eventId, token, contactName, contactPhone, priority, channel, note }`.
 *   - Function verifies `ackToken` in constant time (`crypto.timingSafeEqual`),
 *     stops escalation, records `responseTimeSeconds`, notifies the user via FCM,
 *     and logs the acknowledgement in `alert_logs`.
 */
const crypto = require('node:crypto');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { COLLECTIONS, REGION } = require('../config');
const { claimIdempotencyKey, markIdempotencyDone } = require('../utils/idempotency');
const { logAlertDispatch } = require('../utils/logger');
const { sendPushNotification } = require('../providers/fcmProvider');

function tokensMatch(expected, received) {
  if (!expected || !received) return false;
  const a = Buffer.from(String(expected), 'utf8');
  const b = Buffer.from(String(received), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function createAcknowledgeSos({ admin, db }) {
  return onCall({ region: REGION, cors: true }, async (request) => {
    const data = request.data || {};
    const eventId = String(data.eventId || '').trim();
    const token = String(data.token || '').trim();

    if (!eventId || !token) {
      throw new HttpsError('invalid-argument', 'Missing eventId or acknowledgement token.');
    }

    const ref = db.collection(COLLECTIONS.SOS_EVENTS).doc(eventId);
    const snap = await ref.get();
    if (!snap.exists) {
      throw new HttpsError('not-found', 'SOS event not found.');
    }

    const eventData = snap.data();
    if (!tokensMatch(eventData.ackToken, token)) {
      throw new HttpsError('permission-denied', 'Invalid acknowledgement token.');
    }

    // Return existing acknowledgement idempotently if already acknowledged
    if (eventData.acknowledged) {
      return {
        ok: true,
        alreadyAcknowledged: true,
        acknowledgedBy: eventData.acknowledgedBy,
        responseTimeSeconds: eventData.responseTimeSeconds,
      };
    }

    const lock = await claimIdempotencyKey(db, admin, `sos_ack:${eventId}`, {
      eventId,
      function: 'acknowledgeSos',
    });
    if (!lock.claimed) {
      return { ok: true, alreadyAcknowledged: true };
    }

    const startedMs = eventData.startedAt?.toMillis ? eventData.startedAt.toMillis() : Date.now();
    const responseTimeSeconds = Math.max(1, Math.round((Date.now() - startedMs) / 1000));

    const acknowledgedBy = {
      contactId: String(data.contactId || '').slice(0, 100),
      name: String(data.contactName || 'Emergency Contact').slice(0, 100),
      phone: String(data.contactPhone || '').slice(0, 25),
      priority: Math.max(1, Math.min(20, Number(data.priority) || 1)),
      channel: String(data.channel || 'link').slice(0, 30),
      note: String(data.note || '').slice(0, 200),
    };

    const ackLogEntry = {
      channel: acknowledgedBy.channel,
      step: eventData.escalationStep || 1,
      priority: acknowledgedBy.priority,
      contactId: acknowledgedBy.contactId,
      contactName: acknowledgedBy.name,
      contactPhone: acknowledgedBy.phone,
      status: 'acknowledged',
      simulated: false,
      message: acknowledgedBy.note || 'Contact confirmed "I am responding"',
      timestamp: Date.now(),
    };

    await ref.update({
      acknowledged: true,
      acknowledgedBy,
      acknowledgedAt: admin.firestore.FieldValue.serverTimestamp(),
      responseTimeSeconds,
      nextEscalationAt: null, // Immediately stop 2-minute escalation
      alertLog: admin.firestore.FieldValue.arrayUnion(ackLogEntry),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    // Notify the user via FCM push that help is responding
    const userSnap = await db.collection(COLLECTIONS.USERS).doc(eventData.userId).get();
    const fcmToken = userSnap.exists ? userSnap.data().fcmToken : '';
    const notifyRes = await sendPushNotification({
      admin,
      token: fcmToken,
      title: 'SafeHer — Help is responding!',
      body: `${acknowledgedBy.name} confirmed they are responding (${responseTimeSeconds}s). Escalation stopped.`,
      data: { eventId, type: 'acknowledged' },
    });

    await logAlertDispatch(db, admin, {
      eventId,
      userId: eventData.userId,
      channel: notifyRes.channel,
      kind: 'ack_notification',
      step: eventData.escalationStep || 1,
      priority: acknowledgedBy.priority,
      contactId: acknowledgedBy.contactId,
      contactName: acknowledgedBy.name,
      contactPhone: acknowledgedBy.phone,
      status: notifyRes.status,
      simulated: notifyRes.simulated,
      provider: notifyRes.provider,
      attempts: notifyRes.attempts,
      messagePreview: notifyRes.messagePreview,
      error: notifyRes.error,
    });

    await markIdempotencyDone(lock.ref, admin, { responseTimeSeconds });

    return {
      ok: true,
      alreadyAcknowledged: false,
      acknowledgedBy,
      responseTimeSeconds,
    };
  });
}

module.exports = { createAcknowledgeSos, tokensMatch };
