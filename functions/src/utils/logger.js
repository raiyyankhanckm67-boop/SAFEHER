/**
 * Dispatch Audit Logger (`alert_logs` collection)
 *
 * Writes EVERY outbound dispatch attempt (push, WhatsApp, SMS, admin escalation,
 * and "user is safe" updates) including retry count, simulation flag, and errors.
 * Only Cloud Functions (Admin SDK) can write to `alert_logs`.
 */
const { COLLECTIONS } = require('../config');

async function logAlertDispatch(db, admin, entry) {
  const payload = {
    eventId: String(entry.eventId || ''),
    userId: String(entry.userId || ''),
    channel: String(entry.channel || 'unknown'),
    kind: String(entry.kind || 'sos_alert'), // 'sos_alert' | 'escalation' | 'safe_update' | 'ack_notification'
    step: Number(entry.step || 0),
    priority: Number(entry.priority || 0),
    contactId: String(entry.contactId || ''),
    contactName: String(entry.contactName || '').slice(0, 100),
    contactPhone: String(entry.contactPhone || '').slice(0, 25),
    status: String(entry.status || 'unknown'), // 'sent' | 'simulated' | 'failed' | 'skipped'
    simulated: Boolean(entry.simulated),
    provider: String(entry.provider || 'none'),
    attempts: Number(entry.attempts || 1),
    messagePreview: String(entry.messagePreview || '').slice(0, 800),
    error: entry.error ? String(entry.error).slice(0, 300) : null,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  };

  await db.collection(COLLECTIONS.ALERT_LOGS).add(payload);
  return payload;
}

module.exports = { logAlertDispatch };
