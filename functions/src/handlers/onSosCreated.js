/**
 * Cloud Function 1: onSosCreated
 *
 * Trigger: Firestore `onDocumentCreated` on `sos_events/{eventId}`.
 * Flow:
 *   1. Claims an atomic idempotency lock (`sos_created:{eventId}`) so retries never duplicate alerts.
 *   2. Loads the user profile (`users/{uid}`) and priority-ordered contacts (`contacts`).
 *   3. Dispatches Push (FCM) -> WhatsApp -> SMS fallback to Priority #1 contact.
 *   4. Writes dispatch status, escalation step, and `nextEscalationAt` (+2 min) back to `sos_events`.
 */
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { COLLECTIONS, DISPATCH_SECRETS, ESCALATION_DELAY_MS, REGION, getRuntimeConfig } = require('../config');
const { claimIdempotencyKey, markIdempotencyDone } = require('../utils/idempotency');
const { buildSosMessage } = require('../utils/messageBuilder');
const { dispatchToContact } = require('../providers/dispatcher');

function createOnSosCreated({ admin, db }) {
  return onDocumentCreated(
    {
      document: `${COLLECTIONS.SOS_EVENTS}/{eventId}`,
      region: REGION,
      secrets: DISPATCH_SECRETS,
      retry: true,
    },
    async (event) => {
      const snap = event.data;
      if (!snap) return;

      const eventId = event.params.eventId;
      const eventData = snap.data();
      if (!eventData || eventData.status !== 'active') return;

      // Idempotency guard: prevent duplicate alerts if Firestore retries this trigger
      const lock = await claimIdempotencyKey(db, admin, `sos_created:${eventId}`, {
        eventId,
        userId: eventData.userId,
        function: 'onSosCreated',
      });
      if (!lock.claimed) {
        return;
      }

      // 1) Load user profile
      const userSnap = await db.collection(COLLECTIONS.USERS).doc(eventData.userId).get();
      const userProfile = userSnap.exists ? userSnap.data() : {};

      // 2) Load priority-ordered emergency contacts from Firestore (authoritative source)
      const contactsSnap = await db
        .collection(COLLECTIONS.CONTACTS)
        .where('userId', '==', eventData.userId)
        .orderBy('priority', 'asc')
        .get();

      const contacts = !contactsSnap.empty
        ? contactsSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
        : Array.isArray(eventData.contactsSnapshot)
          ? eventData.contactsSnapshot
          : [];

      if (!contacts.length) {
        await snap.ref.update({
          escalationStep: 0,
          adminNotified: false,
          nextEscalationAt: null,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
        await markIdempotencyDone(lock.ref, admin, { dispatched: 0, reason: 'no_contacts' });
        return;
      }

      const firstContact = contacts[0];
      const { appBaseUrl } = getRuntimeConfig();
      const msg = buildSosMessage({
        eventId,
        eventData,
        userProfile,
        contact: firstContact,
        appBaseUrl,
        isEscalation: false,
      });

      // 3) Dispatch Push (FCM) -> WhatsApp -> SMS fallback & log every attempt in `alert_logs`
      const dispatchResult = await dispatchToContact({
        db,
        admin,
        eventId,
        userId: eventData.userId,
        contact: firstContact,
        step: 1,
        kind: 'sos_alert',
        messageTitle: msg.title,
        messageBody: msg.body,
        recipientFcmToken: userProfile.fcmToken || '',
        ackUrl: msg.ackUrl,
      });

      // 4) Persist status + schedule escalation in 2 minutes if unacknowledged
      await snap.ref.update({
        userName: userProfile.displayName || eventData.userName || 'SafeHer User',
        contactsSnapshot: contacts.slice(0, 20).map((c, idx) => ({
          id: String(c.id || `c_${idx + 1}`),
          name: String(c.name || '').slice(0, 100),
          phone: String(c.phone || '').slice(0, 25),
          priority: Number(c.priority || idx + 1),
          relationship: String(c.relationship || '').slice(0, 60),
        })),
        alertsSent: dispatchResult.anyRealSent,
        escalationStep: 1,
        nextEscalationAt: admin.firestore.Timestamp.fromMillis(Date.now() + ESCALATION_DELAY_MS),
        alertLog: admin.firestore.FieldValue.arrayUnion(...dispatchResult.sosLogEntries),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      await markIdempotencyDone(lock.ref, admin, {
        step: 1,
        contactId: firstContact.id || '',
        anyRealSent: dispatchResult.anyRealSent,
      });
    }
  );
}

module.exports = { createOnSosCreated };
