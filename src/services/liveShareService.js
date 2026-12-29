/**
 * SafeHer Live Location Share Service
 *
 * Creates 30-minute expiring live location sessions in the `location_shares`
 * collection (or local demo preview storage when Firebase is not configured).
 * Works on the free Spark plan with no Cloud Functions required.
 */
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { appBaseUrl, db, isFirebaseConfigured } from './firebase';

export const SHARE_DURATION_MS = 30 * 60 * 1000; // 30 minutes
const DEMO_SHARES_KEY = 'safeher_demo_location_shares';

const shareBus = new Set();

function notifyShareBus() {
  shareBus.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore listener errors
    }
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === DEMO_SHARES_KEY) notifyShareBus();
  });
}

function readDemoShares() {
  try {
    const raw = localStorage.getItem(DEMO_SHARES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeDemoShares(map) {
  try {
    localStorage.setItem(DEMO_SHARES_KEY, JSON.stringify(map));
    notifyShareBus();
  } catch {
    // Ignore quota issues in demo mode
  }
}

export function generateShareId() {
  const bytes = new Uint8Array(18);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 28);
}

export function buildShareUrl(shareId) {
  const base =
    appBaseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}/?share=${encodeURIComponent(shareId)}`;
}

export function toTimestampMs(value, fallback = 0) {
  if (!value) return fallback;
  if (typeof value === 'number') return value;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value === 'string') return Date.parse(value) || fallback;
  return fallback;
}

function sanitizeShareLocation(loc) {
  return {
    lat: Number(loc?.lat ?? 12.9716),
    lng: Number(loc?.lng ?? 77.5946),
    accuracy:
      typeof loc?.accuracy === 'number' && loc.accuracy >= 0
        ? Math.round(loc.accuracy)
        : null,
    timestamp: typeof loc?.timestamp === 'number' ? loc.timestamp : Date.now(),
    isDemoFallback: Boolean(loc?.isDemoFallback),
  };
}

export function isShareExpired(share, nowMs = Date.now()) {
  if (!share) return true;
  const expiresMs = toTimestampMs(share.expiresAt, 0);
  return expiresMs > 0 && nowMs >= expiresMs;
}

export async function createLocationShare({ uid, userName = 'SafeHer User', location }) {
  const shareId = generateShareId();
  const nowMs = Date.now();
  const expiresMs = nowMs + SHARE_DURATION_MS;
  const loc = sanitizeShareLocation(location);

  const payload = {
    userId: uid,
    userName: String(userName || 'SafeHer User').trim().slice(0, 100) || 'SafeHer User',
    status: 'active',
    startedAt: isFirebaseConfigured ? Timestamp.fromMillis(nowMs) : nowMs,
    expiresAt: isFirebaseConfigured ? Timestamp.fromMillis(expiresMs) : expiresMs,
    stoppedAt: null,
    lastLocation: loc,
    locationTrail: [loc],
    updatedAt: isFirebaseConfigured ? Timestamp.fromMillis(nowMs) : nowMs,
  };

  if (!isFirebaseConfigured) {
    const map = readDemoShares();
    map[shareId] = { id: shareId, ...payload };
    writeDemoShares(map);
    return map[shareId];
  }

  await setDoc(doc(db, 'location_shares', shareId), payload);
  return { id: shareId, ...payload };
}

export async function updateLocationShare(shareId, currentShare, location) {
  if (!shareId || !currentShare || currentShare.status !== 'active') return currentShare;
  if (isShareExpired(currentShare)) return currentShare;

  const loc = sanitizeShareLocation(location);
  const nowMs = Date.now();
  const prevTrail = Array.isArray(currentShare.locationTrail)
    ? currentShare.locationTrail
    : [];
  const nextTrail = [...prevTrail, loc].slice(-200);
  const updatedAt = isFirebaseConfigured ? Timestamp.fromMillis(nowMs) : nowMs;

  if (!isFirebaseConfigured) {
    const map = readDemoShares();
    if (map[shareId] && map[shareId].status === 'active') {
      map[shareId] = {
        ...map[shareId],
        lastLocation: loc,
        locationTrail: nextTrail,
        updatedAt,
      };
      writeDemoShares(map);
      return map[shareId];
    }
    return currentShare;
  }

  await updateDoc(doc(db, 'location_shares', shareId), {
    lastLocation: loc,
    locationTrail: nextTrail,
    updatedAt,
  });

  return {
    ...currentShare,
    lastLocation: loc,
    locationTrail: nextTrail,
    updatedAt,
  };
}

export async function stopLocationShare(shareId) {
  if (!shareId) return null;
  const nowMs = Date.now();
  const nowVal = isFirebaseConfigured ? Timestamp.fromMillis(nowMs) : nowMs;

  if (!isFirebaseConfigured) {
    const map = readDemoShares();
    if (map[shareId]) {
      map[shareId] = {
        ...map[shareId],
        status: 'stopped',
        stoppedAt: nowVal,
        updatedAt: nowVal,
      };
      writeDemoShares(map);
      return map[shareId];
    }
    return null;
  }

  await updateDoc(doc(db, 'location_shares', shareId), {
    status: 'stopped',
    stoppedAt: nowVal,
    updatedAt: nowVal,
  });
  return { id: shareId, status: 'stopped', stoppedAt: nowVal, updatedAt: nowVal };
}

export async function getActiveLocationShare(uid) {
  if (!uid) return null;
  const nowMs = Date.now();

  if (!isFirebaseConfigured) {
    const map = readDemoShares();
    const active = Object.values(map)
      .filter((s) => s.userId === uid && s.status === 'active' && !isShareExpired(s, nowMs))
      .sort((a, b) => toTimestampMs(b.startedAt) - toTimestampMs(a.startedAt));
    return active[0] || null;
  }

  // Single-field filter avoids needing a composite index deploy before working live
  const q = query(
    collection(db, 'location_shares'),
    where('userId', '==', uid),
    limit(15)
  );
  const snap = await getDocs(q);
  const active = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((s) => s.status === 'active' && !isShareExpired(s, nowMs))
    .sort((a, b) => toTimestampMs(b.startedAt) - toTimestampMs(a.startedAt));
  return active[0] || null;
}

export function subscribeLocationShare(shareId, onData, onError) {
  if (!shareId) {
    onData?.(null);
    return () => {};
  }

  if (!isFirebaseConfigured) {
    const emit = () => {
      const map = readDemoShares();
      onData?.(map[shareId] || null);
    };
    emit();
    shareBus.add(emit);
    return () => shareBus.delete(emit);
  }

  return onSnapshot(
    doc(db, 'location_shares', shareId),
    (snap) => {
      onData?.(snap.exists() ? { id: snap.id, ...snap.data() } : null);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export function formatRemainingTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
