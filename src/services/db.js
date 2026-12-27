/**
 * Unified Data Repository (Phase 1)
 *
 * Matches the 4 Firestore collections exactly:
 *   - users/{uid}
 *   - contacts/{contactId}
 *   - sos_events/{eventId}
 *   - danger_zones/{zoneId}
 *
 * Uses Cloud Firestore when configured in .env.
 * Falls back cleanly to namespaced localStorage demo collections when
 * Firebase keys are still placeholders.
 */
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';
import { SAMPLE_DANGER_ZONES } from './dangerZonesData';
import { DEFAULT_VOICE_KEYWORDS } from './voiceService';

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
};

export const DEFAULT_MEDICAL_INFO = {
  bloodGroup: '',
  allergies: '',
  conditions: '',
  medications: '',
  emergencyNote: '',
  city: '',
};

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

function normalizeTimestampMs(value) {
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
    medicalInfo: DEFAULT_MEDICAL_INFO,
    preferences: DEFAULT_PREFERENCES,
    createdAt: isFirebaseConfigured ? Timestamp.now() : Date.now(),
  };

  const next = {
    uid,
    displayName: String(updates.displayName ?? existing.displayName ?? '').slice(0, 100),
    email: String(updates.email ?? existing.email ?? '').slice(0, 254),
    phoneNumber: String(updates.phoneNumber ?? existing.phoneNumber ?? '').slice(0, 25),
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
  // Re-normalize priority numbers to keep 1st, 2nd, 3rd sequential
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

/* ==================== SOS EVENTS COLLECTION ==================== */

export async function createSosEvent({ uid, location, contacts = [], triggerSource = 'button', language = 'en' }) {
  const loc = sanitizeLocation(location);
  const now = isFirebaseConfigured ? Timestamp.now() : Date.now();
  const payload = {
    userId: uid,
    status: 'active',
    triggerSource: triggerSource === 'voice' ? 'voice' : 'button',
    startedAt: now,
    endedAt: null,
    initialLocation: loc,
    lastLocation: loc,
    locationTrail: [loc],
    contactsSnapshot: contacts.slice(0, 20).map((c) => ({
      name: String(c.name || '').slice(0, 100),
      phone: String(c.phone || '').slice(0, 25),
      priority: Number(c.priority || 1),
      relationship: String(c.relationship || '').slice(0, 60),
    })),
    language: ['en', 'hi', 'kn'].includes(language) ? language : 'en',
    alertsSent: false, // Phase 1 honest flag: never pretend real SMS/WhatsApp/push were sent
    mode: isFirebaseConfigured ? 'firebase' : 'demo_local',
    updatedAt: now,
  };

  if (!isFirebaseConfigured) {
    const map = readDemoMap(DEMO_KEYS.sos_events);
    const id = makeId('sos');
    map[id] = { id, ...payload };
    writeDemoMap(DEMO_KEYS.sos_events, map);
    return map[id];
  }

  const ref = await addDoc(collection(db, 'sos_events'), payload);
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
    updatedAt: now,
  });
  return { id: eventId, status: nextStatus, endedAt: now, updatedAt: now };
}

export async function listSosEvents(uid, maxItems = 10) {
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
  const events = await listSosEvents(uid, 5);
  return events.find((e) => e.status === 'active') || null;
}

/* ==================== DANGER ZONES COLLECTION ==================== */

export async function listDangerZones() {
  if (!isFirebaseConfigured) {
    const cached = readDemoMap(DEMO_KEYS.danger_zones);
    if (!Object.keys(cached).length) {
      const seeded = {};
      SAMPLE_DANGER_ZONES.forEach((z) => {
        seeded[z.id] = z;
      });
      writeDemoMap(DEMO_KEYS.danger_zones, seeded);
    }
    return SAMPLE_DANGER_ZONES;
  }

  try {
    const snap = await getDocs(collection(db, 'danger_zones'));
    if (!snap.empty) {
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    }
  } catch {
    // Fallback cleanly to sample demo zones if Firestore collection isn't seeded yet
  }
  return SAMPLE_DANGER_ZONES;
}

export { normalizeTimestampMs };
