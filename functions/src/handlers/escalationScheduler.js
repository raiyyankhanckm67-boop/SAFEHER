/**
 * Cloud Function 3: escalationScheduler
 *
 * Trigger: Cloud Scheduler every 1 minute.
 * Flow:
 *   1. Queries active SOS events with `acknowledged == false` and `nextEscalationAt <= now`.
 *   2. Uses per-event-per-step idempotency key (`sos_esc:{eventId}:step_{nextStep}`).
 *   3. Dispatches alerts to the next priority contact (FCM -> WhatsApp -> SMS fallback).
 *   4. Writes an escalated alert to `admin_alerts` and increments `escalationStep`.
 */
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { COLLECTIONS, DISPATCH_SECRETS, ESCALATION_DELAY_MS, REGION, getRuntimeConfig } = require('../config');
const { claimIdempotencyKey, markIdempotencyDone } = require('../utils/idempotency');
const { buildSosMessage } = require('../utils/messageBuilder');
const { dispatchToContact } = require('../providers/dispatcher');
const { logAlertDispatch } = require('../utils/logger');

function createEscalationScheduler({ admin, db }) {
  return onSchedule(
    {
      schedule: 'every 1 minutes',
      region: REGION,
      timeZone: 'Asia/Kolkata',
      secrets: DISPATCH_SECRETS,
      retryCount: 2,
    },
    async () => {
      const nowTs = admin.firestore.Timestamp.now();
      const dueSnap = await db
        .collection(COLLECTIONS.SOS_EVENTS)
        .where('status', '==', 'active')
        .where('acknowledged', '==', false)
        .where('nextEscalationAt', '<=', nowTs)
        .get();

      if (dueSnap.empty) return;

      const { appBaseUrl } = getRuntimeConfig();

      for (const docSnap of dueSnap.docs) {
        const eventId = docSnap.id;
        const eventData = docSnap.data();
        const nextStep = (eventData.escalationStep || 1) + 1;

        const lock = await claimIdempotencyKey(db, admin, `sos_esc:${eventId}:step_${nextStep}`, {
          eventId,
          step: nextStep,
          function: 'escalationScheduler',
        });
        if (!lock.claimed) continue;

        const contacts = Array.isArray(eventData.contactsSnapshot) ? eventData.contactsSnapshot : [];
        const nextContact = contacts[nextStep - 1] || null;
        const userSnap = await db.collection(COLLECTIONS.USERS).doc(eventData.userId).get();
        const userProfile = userSnap.exists ? userSnap.data() : {};

        const newSosLogs = [];
        let anyRealSent = Boolean(eventData.alertsSent);

        if (nextContact) {
          const msg = buildSosMessage({
            eventId,
            eventData,
            userProfile,
            contact: nextContact,
            appBaseUrl,
            isEscalation: true,
          });
          const res = await dispatchToContact({
            db,
            admin,
            eventId,
            userId: eventData.userId,
            contact: nextContact,
            step: nextStep,
            kind: 'escalation',
            messageTitle: msg.title,
            messageBody: msg.body,
            recipientFcmToken: '',
            ackUrl: msg.ackUrl,
          });
          newSosLogs.push(...res.sosLogEntries);
          if (res.anyRealSent) anyRealSent = true;
        }

        // Notify Admin on escalation
        await db.collection(COLLECTIONS.ADMIN_ALERTS).add({
          eventId,
          userId: eventData.userId,
          userName: userProfile.displayName || eventData.userName || 'SafeHer User',
          status: 'escalated',
          escalationStep: nextStep,
          lastLocation: eventData.lastLocation || eventData.initialLocation || null,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        await logAlertDispatch(db, admin, {
          eventId,
          userId: eventData.userId,
          channel: 'admin',
          kind: 'escalation',
          step: nextStep,
          priority: 0,
          contactName: 'SafeHer Admin',
          status: 'sent',
          simulated: false,
          provider: 'firestore_admin_alerts',
          attempts: 1,
          messagePreview: `Escalated SOS event ${eventId} (step ${nextStep}) posted to admin_alerts.`,
        });

        newSosLogs.push({
          channel: 'admin',
          step: nextStep,
          priority: 0,
          contactName: 'SafeHer Admin',
          status: 'sent',
          simulated: false,
          message: `Escalated to SafeHer Admin (step ${nextStep})`,
          timestamp: Date.now(),
        });

        const hasMoreContacts = nextStep < contacts.length;
        await docSnap.ref.update({
          alertsSent: anyRealSent,
          escalationStep: nextStep,
          adminNotified: true,
          adminNotifiedAt: eventData.adminNotifiedAt || admin.firestore.FieldValue.serverTimestamp(),
          nextEscalationAt: hasMoreContacts
            ? admin.firestore.Timestamp.fromMillis(Date.now() + ESCALATION_DELAY_MS)
            : null,
          alertLog: admin.firestore.FieldValue.arrayUnion(...newSosLogs),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        await markIdempotencyDone(lock.ref, admin, { nextStep, hasMoreContacts });
      }
    }
  );
}

module.exports = { createEscalationScheduler };
