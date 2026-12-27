/**
 * Unified Data Repository (Phase 1 + Phase 2)
 *
 * Firestore collections:
 *   - users/{uid}
 *   - contacts/{contactId}
 *   - sos_events/{eventId}
 *   - danger_zones/{zoneId}
 *   - admin_alerts/{alertId} (read-only for admin claim; written by Cloud Functions)
 *
 * Falls back cleanly to namespaced localStorage demo collections when Firebase keys
 * are still placeholders, broadcasting updates across tabs for live Ack & Admin testing.
 */
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, isFirebaseConfigured, isFunctionsConfigured } from './firebase';
import { SAMPLE_DANGER_ZONES } from './dangerZonesData';
import { DEFAULT_VOICE_KEYWORDS } from './voiceService';
import {
  buildAdminEscalationEntry,
  buildSimulatedContactDispatch,
  ESCALATION_INTERVAL_MS,
  generateAckToken,
  submitRemoteAcknowledgement,
} from './alertService';
import { isNightHourIst, recomputeAllZones } from './riskEngine';

const DEMO_KEYS = {
  users: 'safeher_demo_users',
  contacts: 'safeher_demo_contacts',
  sos_events: 'safeher_demo_sos_events',
  danger_zones: 'safeher_demo_danger_zones',
};

export const DEFAULT_PREFERENCES = {
  language: 'en',
  voiceLanguage: 'en-IN',
  voiceGender: 'female',
  voiceSosEnabled: false,
  voiceKeywords: DEFAULT_VOICE_KEYWORDS['en-IN'],
  shareMedicalInSos: true,
  theme: 'light',
};

export const DEFAULT_MEDICAL_INFO = {
  bloodGroup: '',
  allergies: '',
  conditions: '',
  medications: '',
  emergencyNote: '',
  city: '',
};

const localBus = new Set();

function notifyLocalBus() {
  localBus.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore listener errors
    }
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === DEMO_KEYS.sos_events) notifyLocalBus();
  });
}

function readDemoMap(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeDemoMap(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    if (key === DEMO_KEYS.sos_events) notifyLocalBus();
  } catch {
    // Ignore storage quota issues in demo mode
  }
}

function makeId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeMedicalInfo(input = {}) {
  return {
    bloodGroup: String(input.bloodGroup || '').slice(0, 15),
    allergies: String(input.allergies || '').slice(0, 500),
    conditions: String(input.conditions || '').slice(0, 500),
    medications: String(input.medications || '').slice(0, 500),
    emergencyNote: String(input.emergencyNote || '').slice(0, 1000),
    city: String(input.city || '').slice(0, 100),
  };
}

function sanitizePreferences(input = {}) {
  const validLangs = ['en', 'hi', 'kn'];
  const validVoiceLangs = ['en-IN', 'en-US', 'hi-IN', 'kn-IN'];
  const validGenders = ['female', 'male', 'any'];
  const language = validLangs.includes(input.language) ? input.language : 'en';
  const voiceLanguage = validVoiceLangs.includes(input.voiceLanguage) ? input.voiceLanguage : 'en-IN';
  const voiceGender = validGenders.includes(input.voiceGender) ? input.voiceGender : 'female';
  const rawKeywords = Array.isArray(input.voiceKeywords)
    ? input.voiceKeywords
    : DEFAULT_VOICE_KEYWORDS[voiceLanguage];
  const voiceKeywords = rawKeywords
    .map((k) => String(k || '').trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 15);

  return {
    language,
    voiceLanguage,
    voiceGender,
    voiceSosEnabled: Boolean(input.voiceSosEnabled),
    voiceKeywords: voiceKeywords.length ? voiceKeywords : DEFAULT_VOICE_KEYWORDS[voiceLanguage],
    shareMedicalInSos:
      input.shareMedicalInSos === undefined ? true : Boolean(input.shareMedicalInSos),
    theme: input.theme === 'dark' ? 'dark' : 'light',
  };
}

function sanitizeLocation(loc) {
  return {
    lat: Number(loc?.lat ?? 12.9716),
    lng: Number(loc?.lng ?? 77.5946),
    accuracy: typeof loc?.accuracy === 'number' && loc.accuracy >= 0 ? Math.round(loc.accuracy) : null,
    timestamp: typeof loc?.timestamp === 'number' ? loc.timestamp : Date.now(),
    isDemoFallback: Boolean(loc?.isDemoFallback),
  };
}

export function normalizeTimestampMs(value) {
  if (!value) return Date.now();
  if (typeof value === 'number') return value;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value === 'string') return Date.parse(value) || Date.now();
  return Date.now();
}

/* ==================== USERS COLLECTION ==================== */

export async function getUserProfile(uid) {
  if (!uid) return null;
  if (!isFirebaseConfigured) {
    const users = readDemoMap(DEMO_KEYS.users);
    return users[uid] || null;
  }
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? snap.data() : null;
}

export async function ensureUserProfile(authUser, extra = {}) {
  const existing = await getUserProfile(authUser.uid);
  if (existing) return existing;

  const payload = {
    uid: authUser.uid,
    displayName: String(extra.displayName || authUser.displayName || '').slice(0, 100),
    email: String(authUser.email || extra.email || '').slice(0, 254),
    phoneNumber: String(authUser.phoneNumber || extra.phoneNumber || '').slice(0, 25),
    fcmToken: String(extra.fcmToken || '').slice(0, 512),
    medicalInfo: sanitizeMedicalInfo(extra.medicalInfo || DEFAULT_MEDICAL_INFO),
    preferences: sanitizePreferences(extra.preferences || DEFAULT_PREFERENCES),
    createdAt: isFirebaseConfigured ? Timestamp.now() : Date.now(),
    updatedAt: isFirebaseConfigured ? Timestamp.now() : Date.now(),
  };

  if (!isFirebaseConfigured) {
    const users = readDemoMap(DEMO_KEYS.users);
    users[authUser.uid] = payload;
    writeDemoMap(DEMO_KEYS.users, users);
    return payload;
  }

  await setDoc(doc(db, 'users', authUser.uid), payload);
  return payload;
}

export async function updateUserProfile(uid, updates) {
  const existing = (await getUserProfile(uid)) || {
    uid,
    displayName: '',
    email: '',
    phoneNumber: '',
    fcmToken: '',
    medicalInfo: DEFAULT_MEDICAL_INFO,
    preferences: DEFAULT_PREFERENCES,
    createdAt: isFirebaseConfigured ? Timestamp.now() : Date.now(),
  };

  const next = {
    uid,
    displayName: String(updates.displayName ?? existing.displayName ?? '').slice(0, 100),
    email: String(updates.email ?? existing.email ?? '').slice(0, 254),
    phoneNumber: String(updates.phoneNumber ?? existing.phoneNumber ?? '').slice(0, 25),
    fcmToken: String(updates.fcmToken ?? existing.fcmToken ?? '').slice(0, 512),
    medicalInfo: sanitizeMedicalInfo(updates.medicalInfo ?? existing.medicalInfo),
    preferences: sanitizePreferences(updates.preferences ?? existing.preferences),
    createdAt: existing.createdAt,
    updatedAt: isFirebaseConfigured ? Timestamp.now() : Date.now(),
  };

  if (!isFirebaseConfigured) {
    const users = readDemoMap(DEMO_KEYS.users);
    users[uid] = next;
    writeDemoMap(DEMO_KEYS.users, users);
    return next;
  }

  await setDoc(doc(db, 'users', uid), next, { merge: false });
  return next;
}

/* ==================== CONTACTS COLLECTION ==================== */

export async function listContacts(uid) {
  if (!uid) return [];
  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_KEYS.contacts);
    return Object.values(map)
      .filter((c) => c.userId === uid)
      .sort((a, b) => (a.priority || 99) - (b.priority || 99));
  }

  const q = query(
    collection(db, 'contacts'),
    where('userId', '==', uid),
    orderBy('priority', 'asc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function addContact(uid, contactData) {
  const existing = await listContacts(uid);
  const nextPriority = Math.min(20, existing.length + 1);
  const now = isFirebaseConfigured ? Timestamp.now() : Date.now();
  const payload = {
    userId: uid,
    name: String(contactData.name || '').trim().slice(0, 100),
    phone: String(contactData.phone || '').trim().slice(0, 25),
    relationship: String(contactData.relationship || '').trim().slice(0, 60),
    priority: Math.max(1, Math.min(20, Number(contactData.priority) || nextPriority)),
    note: String(contactData.note || '').trim().slice(0, 200),
    createdAt: now,
    updatedAt: now,
  };

  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_KEYS.contacts);
    const id = makeId('contact');
    map[id] = { id, ...payload };
    writeDemoMap(DEMO_KEYS.contacts, map);
    return map[id];
  }

  const ref = await addDoc(collection(db, 'contacts'), payload);
  return { id: ref.id, ...payload };
}

export async function updateContact(contactId, existingContact, updates) {
  const now = isFirebaseConfigured ? Timestamp.now() : Date.now();
  const payload = {
    userId: existingContact.userId,
    name: String(updates.name ?? existingContact.name).trim().slice(0, 100),
    phone: String(updates.phone ?? existingContact.phone).trim().slice(0, 25),
    relationship: String(updates.relationship ?? existingContact.relationship ?? '').trim().slice(0, 60),
    priority: Math.max(1, Math.min(20, Number(updates.priority ?? existingContact.priority ?? 1))),
    note: String(updates.note ?? existingContact.note ?? '').trim().slice(0, 200),
    createdAt: existingContact.createdAt,
    updatedAt: now,
  };

  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_KEYS.contacts);
    map[contactId] = { id: contactId, ...payload };
    writeDemoMap(DEMO_KEYS.contacts, map);
    return map[contactId];
  }

  await updateDoc(doc(db, 'contacts', contactId), payload);
  return { id: contactId, ...payload };
}

export async function deleteContact(contactId, uid) {
  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_KEYS.contacts);
    delete map[contactId];
    writeDemoMap(DEMO_KEYS.contacts, map);
  } else {
    await deleteDoc(doc(db, 'contacts', contactId));
  }
  const remaining = await listContacts(uid);
  await reorderContacts(remaining);
}

export async function reorderContacts(orderedContacts) {
  const now = isFirebaseConfigured ? Timestamp.now() : Date.now();
  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_KEYS.contacts);
    orderedContacts.forEach((c, idx) => {
      if (map[c.id]) {
        map[c.id] = { ...map[c.id], priority: idx + 1, updatedAt: now };
      }
    });
    writeDemoMap(DEMO_KEYS.contacts, map);
    return orderedContacts.map((c, idx) => ({ ...c, priority: idx + 1 }));
  }

  const batch = writeBatch(db);
  orderedContacts.forEach((c, idx) => {
    batch.update(doc(db, 'contacts', c.id), { priority: idx + 1, updatedAt: now });
  });
  await batch.commit();
  return orderedContacts.map((c, idx) => ({ ...c, priority: idx + 1 }));
}

/* ==================== SOS EVENTS COLLECTION (PHASE 1 + 2) ==================== */

export async function createSosEvent({
  uid,
  userName = '',
  location,
  contacts = [],
  triggerSource = 'button',
  language = 'en',
  shareMedicalInSos = true,
  medicalInfo = null,
}) {
  const loc = sanitizeLocation(location);
  const nowMs = Date.now();
  const nowTs = isFirebaseConfigured ? Timestamp.now() : nowMs;
  const ackToken = generateAckToken();
  const contactsSnapshot = contacts.slice(0, 20).map((c, idx) => ({
    id: String(c.id || `c_${idx + 1}`),
    name: String(c.name || '').slice(0, 100),
    phone: String(c.phone || '').slice(0, 25),
    priority: Number(c.priority || idx + 1),
    relationship: String(c.relationship || '').slice(0, 60),
  }));

  const eventId = isFirebaseConfigured ? null : makeId('sos');
  const nextEscMs = contactsSnapshot.length > 0 ? nowMs + ESCALATION_INTERVAL_MS : null;
  const firstContact = contactsSnapshot[0] || null;

  const initialAlertLog = firstContact
    ? buildSimulatedContactDispatch({
        event: { id: eventId || 'pending', ackToken },
        contact: firstContact,
        step: 1,
      })
    : [];

  const payload = {
    userId: uid,
    userName: String(userName || 'SafeHer User').slice(0, 100),
    status: 'active',
    triggerSource: triggerSource === 'voice' ? 'voice' : 'button',
    startedAt: nowTs,
    endedAt: null,
    initialLocation: loc,
    lastLocation: loc,
    locationTrail: [loc],
    contactsSnapshot,
    shareMedicalInSos: Boolean(shareMedicalInSos),
    medicalSnapshot: shareMedicalInSos && medicalInfo ? sanitizeMedicalInfo(medicalInfo) : null,
    language: ['en', 'hi', 'kn'].includes(language) ? language : 'en',
    alertsSent: false, // Enforced false on client create; real Cloud Functions flip to true
    mode: isFirebaseConfigured ? 'firebase' : 'demo_local',
    ackToken,
    escalationStep: isFirebaseConfigured ? 0 : firstContact ? 1 : 0,
    nextEscalationAt: nextEscMs ? (isFirebaseConfigured ? Timestamp.fromMillis(nextEscMs) : nextEscMs) : null,
    adminNotified: false,
    adminNotifiedAt: null,
    acknowledged: false,
    acknowledgedBy: null,
    acknowledgedAt: null,
    responseTimeSeconds: null,
    alertLog: isFirebaseConfigured ? [] : initialAlertLog.slice(0, 100),
    updatedAt: nowTs,
  };

  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_KEYS.sos_events);
    map[eventId] = { id: eventId, ...payload };
    writeDemoMap(DEMO_KEYS.sos_events, map);
    return map[eventId];
  }

  const ref = await addDoc(collection(db, 'sos_events'), payload);
  // Patch generated eventId into simulated alertLog when Cloud Functions aren't deployed
  if (firstContact && !isFunctionsConfigured) {
    const fixedLog = buildSimulatedContactDispatch({
      event: { id: ref.id, ackToken },
      contact: firstContact,
      step: 1,
    });
    await updateDoc(ref, {
      escalationStep: 1,
      alertLog: fixedLog,
      updatedAt: Timestamp.now(),
    });
    return { id: ref.id, ...payload, escalationStep: 1, alertLog: fixedLog };
  }
  return { id: ref.id, ...payload };
}

export async function appendSosLocation(eventId, currentEvent, location) {
  const loc = sanitizeLocation(location);
  const now = isFirebaseConfigured ? Timestamp.now() : Date.now();
  const prevTrail = Array.isArray(currentEvent?.locationTrail) ? currentEvent.locationTrail : [];
  const nextTrail = [...prevTrail, loc].slice(-200);

  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_KEYS.sos_events);
    if (map[eventId] && map[eventId].status === 'active') {
      map[eventId] = {
        ...map[eventId],
        lastLocation: loc,
        locationTrail: nextTrail,
        updatedAt: now,
      };
      writeDemoMap(DEMO_KEYS.sos_events, map);
      return map[eventId];
    }
    return currentEvent;
  }

  await updateDoc(doc(db, 'sos_events', eventId), {
    lastLocation: loc,
    locationTrail: nextTrail,
    updatedAt: now,
  });

  return {
    ...currentEvent,
    lastLocation: loc,
    locationTrail: nextTrail,
    updatedAt: now,
  };
}

export async function escalateSosEvent(currentEvent) {
  if (!currentEvent || currentEvent.status !== 'active' || currentEvent.acknowledged) {
    return currentEvent;
  }
  const contacts = Array.isArray(currentEvent.contactsSnapshot) ? currentEvent.contactsSnapshot : [];
  const nextStep = (currentEvent.escalationStep || 0) + 1;
  const nextContact = contacts[nextStep - 1] || null;
  const prevLog = Array.isArray(currentEvent.alertLog) ? currentEvent.alertLog : [];
  const newEntries = [];

  if (nextContact) {
    newEntries.push(
      ...buildSimulatedContactDispatch({
        event: currentEvent,
        contact: nextContact,
        step: nextStep,
      })
    );
  }

  // Always escalate to Admin after 2 minutes without acknowledgement
  newEntries.push(buildAdminEscalationEntry(nextStep));

  const nextLog = [...prevLog, ...newEntries].slice(-100);
  const hasMoreContacts = nextStep < contacts.length;
  const nextEscMs = hasMoreContacts ? Date.now() + ESCALATION_INTERVAL_MS : null;
  const nowTs = isFirebaseConfigured ? Timestamp.now() : Date.now();

  const patch = {
    escalationStep: nextStep,
    adminNotified: true,
    adminNotifiedAt: currentEvent.adminNotifiedAt || nowTs,
    nextEscalationAt: nextEscMs ? (isFirebaseConfigured ? Timestamp.fromMillis(nextEscMs) : nextEscMs) : null,
    alertLog: nextLog,
    updatedAt: nowTs,
  };

  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_KEYS.sos_events);
    if (map[currentEvent.id]) {
      map[currentEvent.id] = { ...map[currentEvent.id], ...patch };
      writeDemoMap(DEMO_KEYS.sos_events, map);
      return map[currentEvent.id];
    }
    return currentEvent;
  }

  await updateDoc(doc(db, 'sos_events', currentEvent.id), patch);
  return { ...currentEvent, ...patch };
}

export async function acknowledgeSosEvent({ eventId, contact, channel = 'link', note = '', token = '' }) {
  if (isFirebaseConfigured && isFunctionsConfigured) {
    return submitRemoteAcknowledgement({
      eventId,
      token,
      contactId: contact?.id,
      contactName: contact?.name,
      contactPhone: contact?.phone,
      priority: contact?.priority,
      channel,
      note,
    });
  }

  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_KEYS.sos_events);
    const existing = map[eventId];
    if (!existing) throw new Error('SOS event not found in local demo storage.');
    const nowMs = Date.now();
    const startedMs = normalizeTimestampMs(existing.startedAt);
    const responseTimeSeconds = Math.max(1, Math.round((nowMs - startedMs) / 1000));
    const ackEntry = {
      channel,
      step: existing.escalationStep || 1,
      priority: Number(contact?.priority || 1),
      contactId: String(contact?.id || ''),
      contactName: String(contact?.name || 'Emergency Contact').slice(0, 100),
      contactPhone: String(contact?.phone || '').slice(0, 25),
      status: 'acknowledged',
      simulated: true,
      message: note || 'Contact tapped "I am responding"',
      timestamp: nowMs,
    };

    map[eventId] = {
      ...existing,
      acknowledged: true,
      acknowledgedBy: {
        contactId: String(contact?.id || ''),
        name: String(contact?.name || 'Emergency Contact').slice(0, 100),
        phone: String(contact?.phone || '').slice(0, 25),
        priority: Number(contact?.priority || 1),
        channel,
        note: String(note || '').slice(0, 200),
      },
      acknowledgedAt: nowMs,
      responseTimeSeconds,
      nextEscalationAt: null,
      alertLog: [...(existing.alertLog || []), ackEntry].slice(-100),
      updatedAt: nowMs,
    };
    writeDemoMap(DEMO_KEYS.sos_events, map);
    return map[eventId];
  }

  // Firebase Live Mode without Cloud Functions URL: owner-only update for demo/self-test
  const ref = doc(db, 'sos_events', eventId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('SOS event not found.');
  const existing = snap.data();
  const startedMs = normalizeTimestampMs(existing.startedAt);
  const responseTimeSeconds = Math.max(1, Math.round((Date.now() - startedMs) / 1000));
  const nowTs = Timestamp.now();

  const patch = {
    acknowledged: true,
    acknowledgedBy: {
      contactId: String(contact?.id || ''),
      name: String(contact?.name || 'Emergency Contact').slice(0, 100),
      phone: String(contact?.phone || '').slice(0, 25),
      priority: Number(contact?.priority || 1),
      channel,
      note: String(note || '').slice(0, 200),
    },
    acknowledgedAt: nowTs,
    responseTimeSeconds,
    nextEscalationAt: null,
    updatedAt: nowTs,
  };
  await updateDoc(ref, patch);
  return { id: eventId, ...existing, ...patch };
}

export async function resolveSosEvent(eventId, status = 'resolved') {
  const nextStatus = status === 'cancelled' ? 'cancelled' : 'resolved';
  const now = isFirebaseConfigured ? Timestamp.now() : Date.now();

  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_KEYS.sos_events);
    if (map[eventId]) {
      map[eventId] = {
        ...map[eventId],
        status: nextStatus,
        endedAt: now,
        nextEscalationAt: null,
        updatedAt: now,
      };
      writeDemoMap(DEMO_KEYS.sos_events, map);
      return map[eventId];
    }
    return null;
  }

  await updateDoc(doc(db, 'sos_events', eventId), {
    status: nextStatus,
    endedAt: now,
    nextEscalationAt: null,
    updatedAt: now,
  });
  return { id: eventId, status: nextStatus, endedAt: now, updatedAt: now };
}

export async function getSosEventById(eventId) {
  if (!eventId) return null;
  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_KEYS.sos_events);
    return map[eventId] || null;
  }
  const snap = await getDoc(doc(db, 'sos_events', eventId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function listSosEvents(uid, maxItems = 30) {
  if (!uid) return [];
  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_KEYS.sos_events);
    return Object.values(map)
      .filter((e) => e.userId === uid)
      .sort((a, b) => normalizeTimestampMs(b.startedAt) - normalizeTimestampMs(a.startedAt))
      .slice(0, maxItems);
  }

  const q = query(
    collection(db, 'sos_events'),
    where('userId', '==', uid),
    orderBy('startedAt', 'desc'),
    limit(maxItems)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getActiveSosEvent(uid) {
  const events = await listSosEvents(uid, 10);
  return events.find((e) => e.status === 'active') || null;
}

export function subscribeSosEvent(eventId, callback) {
  if (!eventId) return () => {};
  if (!isFirebaseConfigured) {
    const emit = () => {
      const map = readDemoMap(DEMO_KEYS.sos_events);
      callback(map[eventId] || null);
    };
    emit();
    localBus.add(emit);
    return () => localBus.delete(emit);
  }
  return onSnapshot(doc(db, 'sos_events', eventId), (snap) => {
    callback(snap.exists() ? { id: snap.id, ...snap.data() } : null);
  });
}

export function subscribeAllSosEventsForAdmin(callback) {
  if (!isFirebaseConfigured) {
    const emit = () => {
      const map = readDemoMap(DEMO_KEYS.sos_events);
      const list = Object.values(map).sort(
        (a, b) => normalizeTimestampMs(b.startedAt) - normalizeTimestampMs(a.startedAt)
      );
      callback({ events: list, isDemoPreview: true, error: '' });
    };
    emit();
    localBus.add(emit);
    return () => localBus.delete(emit);
  }

  const q = query(collection(db, 'sos_events'), orderBy('startedAt', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      callback({
        events: snap.docs.map((d) => ({ id: d.id, ...d.data() })),
        isDemoPreview: false,
        error: '',
      });
    },
    (err) => {
      callback({
        events: [],
        isDemoPreview: false,
        error:
          err?.code === 'permission-denied'
            ? 'This account does not have permission to view admin alerts.'
            : err?.message || 'Unable to load admin alerts.',
      });
    }
  );
}

/* ==================== ANONYMOUS REPORTS COLLECTION (PHASE 3) ==================== */

const DEMO_REPORTS_KEY = 'safeher_demo_reports';

export async function createAnonymousReport({
  uid,
  lat,
  lng,
  category,
  severity = 0.6,
  description = '',
  incidentTime = '',
}) {
  const nowMs = Date.now();
  const payload = {
    userId: uid, // Stored for ownership/rate-limit rules only; NEVER exposed on public/admin anonymous view
    lat: Number(lat),
    lng: Number(lng),
    category: String(category || 'Other').slice(0, 60),
    severity: Math.max(0.1, Math.min(1, Number(severity) || 0.6)),
    description: String(description || '').trim().slice(0, 500),
    incidentTime: String(incidentTime || new Date(nowMs).toISOString()).slice(0, 40),
    anonymous: true,
    status: 'pending', // Must be approved by Admin before feeding danger heatmap
    reviewedAt: null,
    reviewedBy: null,
    createdAt: isFirebaseConfigured ? Timestamp.now() : nowMs,
  };

  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_REPORTS_KEY);
    const id = makeId('report');
    map[id] = { id, ...payload };
    writeDemoMap(DEMO_REPORTS_KEY, map);
    return map[id];
  }

  const ref = await addDoc(collection(db, 'reports'), payload);
  return { id: ref.id, ...payload };
}

export async function listReportsForAdmin() {
  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_REPORTS_KEY);
    return Object.values(map)
      .sort((a, b) => normalizeTimestampMs(b.createdAt) - normalizeTimestampMs(a.createdAt))
      .map(({ userId: _hidden, ...anon }) => anon); // Strip identity even in demo Admin view
  }

  const q = query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(50));
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const { userId: _hidden, ...anon } = d.data();
    return { id: d.id, ...anon };
  });
}

export async function moderateReport({ reportId, decision, adminUid = 'demo_admin' }) {
  const nextStatus = decision === 'approved' ? 'approved' : 'rejected';
  const now = isFirebaseConfigured ? Timestamp.now() : Date.now();

  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_REPORTS_KEY);
    if (map[reportId]) {
      map[reportId] = {
        ...map[reportId],
        status: nextStatus,
        reviewedAt: now,
        reviewedBy: adminUid,
      };
      writeDemoMap(DEMO_REPORTS_KEY, map);
      notifyZonesUpdated();
      return map[reportId];
    }
    return null;
  }

  await updateDoc(doc(db, 'reports', reportId), {
    status: nextStatus,
    reviewedAt: now,
    reviewedBy: adminUid,
  });
  notifyZonesUpdated();
  return { id: reportId, status: nextStatus, reviewedAt: now, reviewedBy: adminUid };
}

/* ==================== DANGER ZONES & HEATMAP MANAGER (PHASE 4) ==================== */

const MANAGED_ZONES_KEY = 'safeher_managed_danger_zones';
const zoneListeners = new Set();

function notifyZonesUpdated() {
  zoneListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore listener errors
    }
  });
}

export function subscribeDangerZones(callback) {
  zoneListeners.add(callback);
  return () => zoneListeners.delete(callback);
}

function readManagedZonesOverride() {
  try {
    const raw = localStorage.getItem(MANAGED_ZONES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeManagedZonesOverride(zones) {
  try {
    localStorage.setItem(MANAGED_ZONES_KEY, JSON.stringify(zones));
  } catch {
    // Ignore storage issues
  }
  notifyZonesUpdated();
}

function getBaseZonesSync() {
  const override = readManagedZonesOverride();
  if (override && override.length >= 0) return override;
  return SAMPLE_DANGER_ZONES.map((z) => ({
    ...z,
    baseDayRisk: z.dayRisk,
    baseNightRisk: z.nightRisk,
  }));
}

export async function saveManagedZone(zoneInput) {
  const current = getBaseZonesSync();
  const id = zoneInput.id || makeId('zone');
  const dayVal = Math.max(0.05, Math.min(0.95, Number(zoneInput.baseDayRisk ?? zoneInput.dayRisk ?? 0.35)));
  const nightVal = Math.max(0.05, Math.min(0.99, Number(zoneInput.baseNightRisk ?? zoneInput.nightRisk ?? 0.65)));

  const normalized = {
    id,
    name: String(zoneInput.name || 'Custom Risk Zone').trim().slice(0, 100),
    area: String(zoneInput.area || 'Bengaluru').trim().slice(0, 100),
    lat: Number(Number(zoneInput.lat).toFixed(6)),
    lng: Number(Number(zoneInput.lng).toFixed(6)),
    radiusMeters: Math.max(100, Math.min(2000, Math.round(Number(zoneInput.radiusMeters) || 350))),
    baseDayRisk: dayVal,
    baseNightRisk: nightVal,
    dayRisk: dayVal,
    nightRisk: nightVal,
    factors: Array.isArray(zoneInput.factors)
      ? zoneInput.factors.filter(Boolean).slice(0, 5)
      : String(zoneInput.factors || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 5),
    isDemoData: true,
    isCustomManaged: true,
  };

  const idx = current.findIndex((z) => z.id === id);
  const next = idx >= 0
    ? current.map((z, i) => (i === idx ? normalized : z))
    : [normalized, ...current];

  writeManagedZonesOverride(next);
  return normalized;
}

export async function deleteManagedZone(zoneId) {
  const current = getBaseZonesSync();
  const next = current.filter((z) => z.id !== zoneId);
  writeManagedZonesOverride(next);
  return next;
}

export async function resetManagedZones() {
  try {
    localStorage.removeItem(MANAGED_ZONES_KEY);
  } catch {
    // Ignore
  }
  notifyZonesUpdated();
  return listDangerZones();
}

function mergeApprovedReportsAsStandaloneZones(baseZones, approvedReports) {
  if (!approvedReports.length) return baseZones;
  const reportZones = approvedReports.map((r) => ({
    id: `approved-report-${r.id}`,
    name: `${r.category} (Approved Report)`,
    area: 'Community report (Admin approved)',
    lat: Number(r.lat),
    lng: Number(r.lng),
    radiusMeters: 300,
    baseDayRisk: Math.min(0.95, Number((0.25 + (r.severity || 0.6) * 0.55).toFixed(2))),
    baseNightRisk: Math.min(0.98, Number((0.4 + (r.severity || 0.6) * 0.55).toFixed(2))),
    dayRisk: Math.min(0.95, Number((0.25 + (r.severity || 0.6) * 0.55).toFixed(2))),
    nightRisk: Math.min(0.98, Number((0.4 + (r.severity || 0.6) * 0.55).toFixed(2))),
    factors: [r.description || 'Anonymous community incident report'],
    isDemoData: true,
    isApprovedReport: true,
  }));
  return [...baseZones, ...reportZones];
}

export async function listDangerZones({ forceTimeMode = null } = {}) {
  const isNight =
    forceTimeMode === 'night'
      ? true
      : forceTimeMode === 'day'
        ? false
        : isNightHourIst();

  // Gather base zones (local managed override > Firestore danger_zones > Bengaluru sample defaults)
  let baseZones = readManagedZonesOverride();
  if (!baseZones) {
    if (!isFirebaseConfigured) {
      const cached = readDemoMap(DEMO_KEYS.danger_zones);
      if (!Object.keys(cached).length) {
        const seeded = {};
        SAMPLE_DANGER_ZONES.forEach((z) => {
          seeded[z.id] = z;
        });
        writeDemoMap(DEMO_KEYS.danger_zones, seeded);
      }
      baseZones = SAMPLE_DANGER_ZONES.map((z) => ({
        ...z,
        baseDayRisk: z.dayRisk,
        baseNightRisk: z.nightRisk,
      }));
    } else {
      try {
        const snap = await getDocs(collection(db, 'danger_zones'));
        if (!snap.empty) {
          baseZones = snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              ...data,
              baseDayRisk: data.baseDayRisk ?? data.dayRisk ?? 0.3,
              baseNightRisk: data.baseNightRisk ?? data.nightRisk ?? 0.55,
            };
          });
        }
      } catch {
        // Fallback cleanly to sample demo zones
      }
      if (!baseZones) {
        baseZones = SAMPLE_DANGER_ZONES.map((z) => ({
          ...z,
          baseDayRisk: z.dayRisk,
          baseNightRisk: z.nightRisk,
        }));
      }
    }
  }

  // Gather approved reports & recent SOS events for client-side riskScoreUpdater math
  let approvedReports = [];
  let recentIncidents = [];

  if (!isFirebaseConfigured) {
    const reportsMap = readDemoMap(DEMO_REPORTS_KEY);
    approvedReports = Object.values(reportsMap).filter((r) => r.status === 'approved');
    const sosMap = readDemoMap(DEMO_KEYS.sos_events);
    recentIncidents = Object.values(sosMap);
  } else {
    // On Spark plan without admin claim, these reads may be permission-denied — ignore gracefully
    try {
      const repSnap = await getDocs(
        query(collection(db, 'reports'), where('status', '==', 'approved'), limit(50))
      );
      approvedReports = repSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch {
      // Non-admin clients cannot list reports collection directly (privacy rule)
    }
  }

  const combined = mergeApprovedReportsAsStandaloneZones(baseZones, approvedReports);
  try {
    return recomputeAllZones({
      zones: combined,
      reports: approvedReports,
      recentIncidents,
      isNight,
    });
  } catch (err) {
    console.error('Risk engine computation failed, returning base zones:', err);
    return combined;
  }
}
