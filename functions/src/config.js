/**
 * SafeHer Cloud Functions — Centralized Configuration & Secret Definitions
 *
 * SECURITY RULE:
 *   Never hardcode API keys or credentials. All provider secrets are declared
 *   with Firebase Secret Manager (`defineSecret`) so Cloud Functions mount them
 *   securely at runtime only in functions that declare them.
 *
 * Set secrets once with:
 *   firebase functions:secrets:set TWILIO_ACCOUNT_SID
 *   firebase functions:secrets:set TWILIO_AUTH_TOKEN
 *   firebase functions:secrets:set TWILIO_WHATSAPP_FROM
 *   firebase functions:secrets:set TWILIO_SMS_FROM
 *   firebase functions:secrets:set WHATSAPP_CLOUD_TOKEN
 *   firebase functions:secrets:set WHATSAPP_PHONE_NUMBER_ID
 *   firebase functions:secrets:set MSG91_AUTH_KEY
 *   firebase functions:secrets:set APP_BASE_URL
 */
const { defineSecret } = require('firebase-functions/params');

const REGION = 'asia-south1'; // Mumbai — low latency for India

// Timing & retry policies
const ESCALATION_DELAY_MS = 2 * 60 * 1000; // 2 minutes without acknowledgement
const RETRY_OPTIONS = {
  maxAttempts: 3,
  baseDelayMs: 400,
  maxDelayMs: 4000,
};

const COLLECTIONS = {
  USERS: 'users',
  CONTACTS: 'contacts',
  SOS_EVENTS: 'sos_events',
  ARCHIVED_SOS_EVENTS: 'archived_sos_events',
  ALERT_LOGS: 'alert_logs',
  ADMIN_ALERTS: 'admin_alerts',
  IDEMPOTENCY_KEYS: 'idempotency_keys',
  EVIDENCE: 'evidence',
  REPORTS: 'reports',
  DANGER_ZONES: 'danger_zones',
};

// Firebase Secret Manager declarations
const SECRETS = {
  TWILIO_ACCOUNT_SID: defineSecret('TWILIO_ACCOUNT_SID'),
  TWILIO_AUTH_TOKEN: defineSecret('TWILIO_AUTH_TOKEN'),
  TWILIO_WHATSAPP_FROM: defineSecret('TWILIO_WHATSAPP_FROM'),
  TWILIO_SMS_FROM: defineSecret('TWILIO_SMS_FROM'),
  WHATSAPP_CLOUD_TOKEN: defineSecret('WHATSAPP_CLOUD_TOKEN'),
  WHATSAPP_PHONE_NUMBER_ID: defineSecret('WHATSAPP_PHONE_NUMBER_ID'),
  MSG91_AUTH_KEY: defineSecret('MSG91_AUTH_KEY'),
  APP_BASE_URL: defineSecret('APP_BASE_URL'),
};

const DISPATCH_SECRETS = [
  SECRETS.TWILIO_ACCOUNT_SID,
  SECRETS.TWILIO_AUTH_TOKEN,
  SECRETS.TWILIO_WHATSAPP_FROM,
  SECRETS.TWILIO_SMS_FROM,
  SECRETS.WHATSAPP_CLOUD_TOKEN,
  SECRETS.WHATSAPP_PHONE_NUMBER_ID,
  SECRETS.MSG91_AUTH_KEY,
  SECRETS.APP_BASE_URL,
];

function readSecretValue(secretObj, envName) {
  try {
    const val = secretObj && typeof secretObj.value === 'function' ? secretObj.value() : '';
    if (val && String(val).trim()) return String(val).trim();
  } catch {
    // Secret not bound in local unit tests or unconfigured environment
  }
  const fallback = process.env[envName];
  return fallback && String(fallback).trim() ? String(fallback).trim() : '';
}

function getRuntimeConfig() {
  const appBaseUrl =
    readSecretValue(SECRETS.APP_BASE_URL, 'APP_BASE_URL') || 'https://your-safeher-app.web.app';

  const whatsappCloudToken = readSecretValue(SECRETS.WHATSAPP_CLOUD_TOKEN, 'WHATSAPP_CLOUD_TOKEN');
  const whatsappPhoneNumberId = readSecretValue(SECRETS.WHATSAPP_PHONE_NUMBER_ID, 'WHATSAPP_PHONE_NUMBER_ID');
  const twilioSid = readSecretValue(SECRETS.TWILIO_ACCOUNT_SID, 'TWILIO_ACCOUNT_SID');
  const twilioAuthToken = readSecretValue(SECRETS.TWILIO_AUTH_TOKEN, 'TWILIO_AUTH_TOKEN');
  const twilioWhatsappFrom = readSecretValue(SECRETS.TWILIO_WHATSAPP_FROM, 'TWILIO_WHATSAPP_FROM');
  const twilioSmsFrom = readSecretValue(SECRETS.TWILIO_SMS_FROM, 'TWILIO_SMS_FROM');
  const msg91AuthKey = readSecretValue(SECRETS.MSG91_AUTH_KEY, 'MSG91_AUTH_KEY');

  return {
    appBaseUrl: appBaseUrl.replace(/\/+$/, ''),
    whatsapp: {
      metaReady: Boolean(whatsappCloudToken && whatsappPhoneNumberId),
      twilioReady: Boolean(twilioSid && twilioAuthToken && twilioWhatsappFrom),
      whatsappCloudToken,
      whatsappPhoneNumberId,
      twilioSid,
      twilioAuthToken,
      twilioWhatsappFrom,
    },
    sms: {
      twilioReady: Boolean(twilioSid && twilioAuthToken && twilioSmsFrom),
      msg91Ready: Boolean(msg91AuthKey),
      twilioSid,
      twilioAuthToken,
      twilioSmsFrom,
      msg91AuthKey,
    },
  };
}

module.exports = {
  REGION,
  ESCALATION_DELAY_MS,
  RETRY_OPTIONS,
  COLLECTIONS,
  SECRETS,
  DISPATCH_SECRETS,
  getRuntimeConfig,
};
