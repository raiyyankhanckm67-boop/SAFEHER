/**
 * SMS Fallback Provider (Twilio SMS or MSG91 for India)
 *
 * Uses retryWithBackoff for transient failures.
 * Runs in clearly-marked SIMULATION mode when secrets are not set.
 */
const { RETRY_OPTIONS } = require('../config');
const { retryWithBackoff } = require('../utils/retry');

async function sendTwilioSms({ sid, authToken, from, toPhone, text }) {
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;
  const body = new URLSearchParams({ From: from, To: toPhone, Body: text });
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
    const err = new Error(`Twilio SMS HTTP ${resp.status}: ${errText.slice(0, 180)}`);
    err.status = resp.status;
    throw err;
  }
  return resp.json();
}

async function sendMsg91Sms({ authKey, toPhone, text }) {
  const mobiles = String(toPhone || '').replace(/[^\d]/g, '');
  const resp = await fetch('https://control.msg91.com/api/v5/flow/', {
    method: 'POST',
    headers: {
      authkey: authKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      recipients: [{ mobiles, message: text }],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    const err = new Error(`MSG91 HTTP ${resp.status}: ${errText.slice(0, 180)}`);
    err.status = resp.status;
    throw err;
  }
  return resp.json();
}

async function sendSmsMessage({ toPhone, text, config, retryOptions = RETRY_OPTIONS }) {
  if (!config?.twilioReady && !config?.msg91Ready) {
    return {
      channel: 'sms',
      provider: 'simulation',
      status: 'simulated',
      simulated: true,
      attempts: 1,
      messagePreview: `[SIMULATION → SMS ${toPhone}]\n${text}`,
      error: null,
    };
  }

  const provider = config.twilioReady ? 'twilio_sms' : 'msg91';
  const result = await retryWithBackoff(
    () =>
      config.twilioReady
        ? sendTwilioSms({
            sid: config.twilioSid,
            authToken: config.twilioAuthToken,
            from: config.twilioSmsFrom,
            toPhone,
            text,
          })
        : sendMsg91Sms({
            authKey: config.msg91AuthKey,
            toPhone,
            text,
          }),
    retryOptions
  );

  return {
    channel: 'sms',
    provider,
    status: result.ok ? 'sent' : 'failed',
    simulated: false,
    attempts: result.attempts,
    messagePreview: text,
    error: result.ok ? null : result.error?.message || 'SMS send failed',
  };
}

module.exports = { sendSmsMessage };
