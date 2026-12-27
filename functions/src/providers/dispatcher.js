/**
 * Multi-Channel Priority Alert Dispatcher
 *
 * Orchestrates:
 *   1. Push notification via FCM
 *   2. WhatsApp message (with exponential backoff retry)
 *   3. SMS fallback (with exponential backoff retry)
 *
 * Every single dispatch attempt is written to `alert_logs` AND summarized
 * inside the SOS document's `alertLog` array.
 */
const { getRuntimeConfig } = require('../config');
const { sendPushNotification } = require('./fcmProvider');
const { sendWhatsAppMessage } = require('./whatsappProvider');
const { sendSmsMessage } = require('./smsProvider');
const { logAlertDispatch } = require('../utils/logger');

async function dispatchToContact({
  db,
  admin,
  eventId,
  userId,
  contact,
  step,
  kind = 'sos_alert',
  messageTitle,
  messageBody,
  recipientFcmToken = '',
  ackUrl = '',
}) {
  const config = getRuntimeConfig();
  const results = [];

  // 1) Push Notification (FCM)
  const pushRes = await sendPushNotification({
    admin,
    token: recipientFcmToken,
    title: messageTitle,
    body: messageBody,
    data: { eventId, kind, ackUrl },
  });
  results.push(pushRes);

  // 2) WhatsApp Message
  const waRes = await sendWhatsAppMessage({
    toPhone: contact.phone,
    text: messageBody,
    config: config.whatsapp,
  });
  results.push(waRes);

  // 3) SMS Fallback (always sent on simulation/SOS or when WhatsApp fails)
  const smsRes = await sendSmsMessage({
    toPhone: contact.phone,
    text: messageBody,
    config: config.sms,
  });
  results.push(smsRes);

  const sosLogEntries = [];
  for (const res of results) {
    await logAlertDispatch(db, admin, {
      eventId,
      userId,
      channel: res.channel,
      kind,
      step,
      priority: Number(contact.priority || step),
      contactId: contact.id || String(step),
      contactName: contact.name,
      contactPhone: contact.phone,
      status: res.status,
      simulated: res.simulated,
      provider: res.provider,
      attempts: res.attempts,
      messagePreview: res.messagePreview,
      error: res.error,
    });

    // Strict allowlist matching firestore.rules `isValidAlertLogEntry()`
    sosLogEntries.push({
      channel: res.channel,
      step,
      priority: Number(contact.priority || step),
      contactId: String(contact.id || step),
      contactName: String(contact.name || '').slice(0, 100),
      contactPhone: String(contact.phone || '').slice(0, 25),
      status: res.status,
      simulated: Boolean(res.simulated),
      message: String(res.messagePreview || '').slice(0, 280),
      ...(res.error ? { error: String(res.error).slice(0, 200) } : {}),
      timestamp: Date.now(),
    });
  }

  return {
    results,
    sosLogEntries,
    anyRealSent: results.some((r) => r.status === 'sent' && !r.simulated),
  };
}

module.exports = { dispatchToContact };
