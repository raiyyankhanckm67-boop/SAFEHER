/**
 * Cloud Function 4: onSosResolved
 *
 * Trigger: Firestore `onDocumentUpdated` on `sos_events/{eventId}`.
 * Fires ONLY when `status` transitions from `active` -> `resolved` (user taps "I am safe").
 * Flow:
 *   1. Claims idempotency lock (`sos_resolved:{eventId}`).
 *   2. Stops escalation (`nextEscalationAt = null`).
 *   3. Sends "user is safe" update to every previously alerted contact (logged in `alert_logs`).
 *   4. Closes related `admin_alerts` docs.
 *   5. Archives the completed SOS event into `archived_sos_events/{eventId}`.
 */
const { onDocumentUpdated } = require('firebase-functions/v2/firestore');
const { COLLECTIONS, DISPATCH_SECRETS, REGION } = require('../config');
const { claimIdempotencyKey, markIdempotencyDone } = require('../utils/idempotency');
const { buildSafeUpdateMessage } = require('../utils/messageBuilder');
const { dispatchToContact } = require('../providers/dispatcher');

function createOnSosResolved({ admin, db }) {
  return onDocumentUpdated(
    {
      document: `${COLLECTIONS.SOS_EVENTS}/{eventId}`,
      region: REGION,
      secrets: DISPATCH_SECRETS,
      retry: true,
    },
    async (event) => {
      const before = event.data?.before?.data();
      const after = event.data?.after?.data();
      if (!before || !after) return;

      // Only react to active -> resolved transition
      if (before.status !== 'active' || after.status !== 'resolved') return;

      const eventId = event.params.eventId;
      const lock = await claimIdempotencyKey(db, admin, `sos_resolved:${eventId}`, {
        eventId,
        function: 'onSosResolved',
      });
      if (!lock.claimed) return;

      const userSnap = await db.collection(COLLECTIONS.USERS).doc(after.userId).get();
      const userProfile = userSnap.exists ? userSnap.data() : {};
      const safeMsg = buildSafeUpdateMessage({ eventData: after, userProfile });

      // Notify every contact up to the highest reached escalation step
      const contacts = Array.isArray(after.contactsSnapshot) ? after.contactsSnapshot : [];
      const maxStep = Math.min(contacts.length, Math.max(1, after.escalationStep || 1));
      const alertedContacts = contacts.slice(0, maxStep);

      const safeLogs = [];
      for (let i = 0; i < alertedContacts.length; i += 1) {
        const contact = alertedContacts[i];
        const res = await dispatchToContact({
          db,
          admin,
          eventId,
          userId: after.userId,
          contact,
          step: i + 1,
          kind: 'safe_update',
          messageTitle: safeMsg.title,
          messageBody: safeMsg.body,
          recipientFcmToken: '',
        });
        safeLogs.push(...res.sosLogEntries);
      }

      // Close open admin_alerts for this SOS event
      const openAdminAlerts = await db
        .collection(COLLECTIONS.ADMIN_ALERTS)
        .where('eventId', '==', eventId)
        .get();
      const batch = db.batch();
      openAdminAlerts.docs.forEach((docSnap) => {
        batch.update(docSnap.ref, {
          status: 'resolved',
          resolvedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      });

      // Archive the resolved event for long-term reporting & audit
      const archiveRef = db.collection(COLLECTIONS.ARCHIVED_SOS_EVENTS).doc(eventId);
      batch.set(archiveRef, {
        ...after,
        originalEventId: eventId,
        safeUpdateSentCount: alertedContacts.length,
        archivedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      // Ensure live tracking/escalation timer is cleared
      batch.update(event.data.after.ref, {
        nextEscalationAt: null,
        ...(safeLogs.length
          ? { alertLog: admin.firestore.FieldValue.arrayUnion(...safeLogs) }
          : {}),
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });

      await batch.commit();
      await markIdempotencyDone(lock.ref, admin, {
        archived: true,
        notifiedContacts: alertedContacts.length,
      });
    }
  );
}

module.exports = { createOnSosResolved };
