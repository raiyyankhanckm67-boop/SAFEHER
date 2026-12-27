/**
 * SafeHer Phase 2 — Alert Dispatch, Escalation & FCM Service
 *
 * Strictly honest: when FCM / WhatsApp / SMS backend keys are NOT configured,
 * every alert channel explicitly marks `simulated: true` and `status: 'simulated'`.
 * SafeHer never pretends a real alert was delivered.
 */
import { app, appBaseUrl, isFcmConfigured, isFunctionsConfigured, vapidKey } from './firebase';
import { getOsmUrl } from './locationService';

export const ESCALATION_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes

export function generateAckToken() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `ack_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export function getPublicAppBaseUrl() {
  if (appBaseUrl) return appBaseUrl;
  if (typeof window !== 'undefined') return window.location.origin;
  return 'http://localhost:5173';
}

export function buildAckUrl(eventId, contact, ackToken) {
  const base = getPublicAppBaseUrl();
  const cId = contact?.id || contact?.priority || '1';
  const params = new URLSearchParams({
    ack: String(eventId),
    contact: String(cId),
    token: String(ackToken || ''),
  });
  return `${base}/?${params.toString()}`;
}

export function buildAlertMessage({ event, contact }) {
  const loc = event?.lastLocation || event?.initialLocation;
  const osmUrl = getOsmUrl(loc);
  const ackUrl = buildAckUrl(event?.id, contact, event?.ackToken);
  const startedMs =
    typeof event?.startedAt === 'number'
      ? event.startedAt
      : typeof event?.startedAt?.toMillis === 'function'
        ? event.startedAt.toMillis()
        : Date.now();
  const timeStr = new Date(startedMs).toLocaleString();

  const lines = [
    `🚨 SafeHer SOS Alert`,
    `From: ${event?.userName || 'SafeHer User'}`,
    `Time: ${timeStr}`,
    `Live Location: ${osmUrl}`,
  ];

  if (event?.shareMedicalInSos && event?.medicalSnapshot) {
    const m = event.medicalSnapshot;
    const medParts = [
      m.bloodGroup ? `Blood: ${m.bloodGroup}` : '',
      m.allergies ? `Allergies: ${m.allergies}` : '',
      m.conditions ? `Conditions: ${m.conditions}` : '',
      m.medications ? `Meds: ${m.medications}` : '',
      m.emergencyNote ? `Note: ${m.emergencyNote}` : '',
    ].filter(Boolean);
    if (medParts.length > 0) {
      lines.push(`Medical Info (shared by user): ${medParts.join(' | ')}`);
    }
  } else {
    lines.push(`Medical Info: Not shared (user preference)`);
  }

  lines.push(`Respond here: ${ackUrl}`);
  return lines.join('\n');
}

export function getAlertChannelStatus() {
  return {
    push: {
      configured: isFcmConfigured,
      mode: isFcmConfigured ? 'live_ready' : 'simulation',
      label: isFcmConfigured ? 'FCM Ready' : 'Simulation',
    },
    whatsapp: {
      configured: isFunctionsConfigured,
      mode: isFunctionsConfigured ? 'cloud_function' : 'simulation',
      label: isFunctionsConfigured ? 'Cloud Function' : 'Simulation',
    },
    sms: {
      configured: isFunctionsConfigured,
      mode: isFunctionsConfigured ? 'cloud_function' : 'simulation',
      label: isFunctionsConfigured ? 'Cloud Function' : 'Simulation',
    },
  };
}

/**
 * Generates priority-order alert dispatch records for Push (FCM) -> WhatsApp -> SMS fallback.
 * In demo mode / without Cloud Functions, every record is explicitly `simulated: true`.
 */
export function buildSimulatedContactDispatch({ event, contact, step }) {
  const now = Date.now();
  const channels = ['push', 'whatsapp', 'sms'];
  const ackUrl = buildAckUrl(event.id, contact, event.ackToken);

  return channels.map((channel) => ({
    channel,
    step,
    priority: Number(contact?.priority || step),
    contactId: String(contact?.id || contact?.priority || step),
    contactName: String(contact?.name || `Contact #${step}`).slice(0, 100),
    contactPhone: String(contact?.phone || '').slice(0, 25),
    status: 'simulated',
    simulated: true,
    message:
      (channel === 'push'
        ? `SIMULATION: Push notification queued (FCM unconfigured). Ack: ${ackUrl}`
        : channel === 'whatsapp'
          ? `SIMULATION: WhatsApp message queued (API key missing). Ack: ${ackUrl}`
          : `SIMULATION: SMS fallback queued (API key missing). Ack: ${ackUrl}`
      ).slice(0, 280),
    timestamp: now,
  }));
}

export function buildAdminEscalationEntry(step) {
  return {
    channel: 'admin',
    step,
    priority: 0,
    contactName: 'SafeHer Admin',
    contactPhone: '',
    status: isFunctionsConfigured ? 'queued' : 'simulated',
    simulated: !isFunctionsConfigured,
    message: isFunctionsConfigured
      ? 'Queued for admin alert feed'
      : 'SIMULATION: Escalated to local Admin Alert View',
    timestamp: Date.now(),
  };
}

/**
 * Calls the `acknowledgeSos` HTTPS Callable Cloud Function securely with token verification.
 */
export async function submitRemoteAcknowledgement({
  eventId,
  token,
  contactId,
  contactName,
  contactPhone,
  priority,
  channel,
  note,
}) {
  if (!isFunctionsConfigured) {
    throw new Error('Cloud Functions not enabled (set VITE_USE_CLOUD_FUNCTIONS=true in .env).');
  }
  const { httpsCallable } = await import('firebase/functions');
  const { functions } = await import('./firebase');
  if (!functions) {
    throw new Error('Firebase Functions client is unavailable.');
  }
  const ackFn = httpsCallable(functions, 'acknowledgeSos');
  const result = await ackFn({
    eventId,
    token,
    contactId,
    contactName,
    contactPhone,
    priority,
    channel,
    note,
  });
  return result.data;
}

/**
 * Registers browser for Firebase Cloud Messaging push notifications when VAPID key is set.
 */
export async function requestFcmToken() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { token: '', status: 'unsupported', message: 'Notifications are not supported in this browser.' };
  }
  if (!isFcmConfigured || !app) {
    return {
      token: '',
      status: 'simulation',
      message: 'FCM VAPID key not configured in .env — push alerts stay in simulation mode.',
    };
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { token: '', status: 'denied', message: 'Notification permission was denied.' };
  }
  try {
    const { getMessaging, getToken } = await import('firebase/messaging');
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: registration,
    });
    return {
      token: token || '',
      status: token ? 'granted' : 'empty',
      message: token ? 'Push notifications enabled.' : 'Could not obtain FCM token.',
    };
  } catch (err) {
    return { token: '', status: 'error', message: err?.message || 'FCM setup failed.' };
  }
}

export function formatDuration(totalSeconds) {
  if (totalSeconds === null || totalSeconds === undefined || Number.isNaN(totalSeconds)) return '—';
  const secs = Math.max(0, Math.round(totalSeconds));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  if (mins < 60) return `${mins}m ${rem}s`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}
