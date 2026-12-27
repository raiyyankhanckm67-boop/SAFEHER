/**
 * WhatsApp Alert Provider (Meta WhatsApp Cloud API or Twilio WhatsApp)
 *
 * Uses retryWithBackoff for transient network/429/5xx failures.
 * When credentials are not configured in Firebase Secret Manager, runs in
 * clearly-marked SIMULATION mode and returns the exact message preview.
 */
const { RETRY_OPTIONS } = require('../config');
const { retryWithBackoff } = require('../utils/retry');

function toE164Digits(phone) {
  return String(phone || '').replace(/[^\d]/g, '');
}

async function sendMetaWhatsApp({ token, phoneNumberId, toPhone, text }) {
  const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: toE164Digits(toPhone),
      type: 'text',
      text: { preview_url: true, body: text },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    const err = new Error(`Meta WhatsApp HTTP ${resp.status}: ${errText.slice(0, 180)}`);
    err.status = resp.status;
    throw err;
  }
  return resp.json();
}

async function sendTwilioWhatsApp({ sid, authToken, from, toPhone, text }) {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;
  const toValue = String(toPhone || '').startsWith('whatsapp:') ? toPhone : `whatsapp:${toPhone}`;
  const fromValue = String(from || '').startsWith('whatsapp:') ? from : `whatsapp:${from}`;
  const body = new URLSearchParams({ From: fromValue, To: toValue, Body: text });
  const basicAuth = Buffer.from(`${sid}:${authToken}`).toString('base64');

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basicAuth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    const err = new Error(`Twilio WhatsApp HTTP ${resp.status}: ${errText.slice(0, 180)}`);
    err.status = resp.status;
    throw err;
  }
  return resp.json();
}

async function sendWhatsAppMessage({ toPhone, text, config, retryOptions = RETRY_OPTIONS }) {
  if (!config?.metaReady && !config?.twilioReady) {
    return {
      channel: 'whatsapp',
      provider: 'simulation',
      status: 'simulated',
      simulated: true,
      attempts: 1,
      messagePreview: `[SIMULATION → WhatsApp ${toPhone}]\n${text}`,
      error: null,
    };
  }

  const provider = config.metaReady ? 'meta_whatsapp' : 'twilio_whatsapp';
  const result = await retryWithBackoff(
    () =>
      config.metaReady
        ? sendMetaWhatsApp({
            token: config.whatsappCloudToken,
            phoneNumberId: config.whatsappPhoneNumberId,
            toPhone,
            text,
          })
        : sendTwilioWhatsApp({
            sid: config.twilioSid,
            authToken: config.twilioAuthToken,
            from: config.twilioWhatsappFrom,
            toPhone,
            text,
          }),
    retryOptions
  );

  return {
    channel: 'whatsapp',
    provider,
    status: result.ok ? 'sent' : 'failed',
    simulated: false,
    attempts: result.attempts,
    messagePreview: text,
    error: result.ok ? null : result.error?.message || 'WhatsApp send failed',
  };
}

module.exports = { sendWhatsAppMessage };
