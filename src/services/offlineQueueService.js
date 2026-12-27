/**
 * SafeHer Phase 3 — Offline SOS Queue (IndexedDB) + SMS Fallback
 *
 * When a user triggers SOS with no internet (or Firestore write fails),
 * the event payload is saved durably in IndexedDB (`safeher_offline_db`)
 * and replayed automatically once connectivity returns.
 */
const DB_NAME = 'safeher_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'sos_queue';

function openOfflineDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'localId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueOfflineSos(payload) {
  const localId = `offline_sos_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const record = {
    localId,
    queuedAt: Date.now(),
    syncStatus: 'queued', // 'queued' | 'syncing' | 'failed'
    payload,
  };

  try {
    const db = await openOfflineDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback to localStorage if IndexedDB is blocked in private mode
    try {
      const list = JSON.parse(localStorage.getItem('safeher_offline_fallback_q') || '[]');
      list.push(record);
      localStorage.setItem('safeher_offline_fallback_q', JSON.stringify(list));
    } catch {
      // Ignore
    }
  }
  return record;
}

export async function listQueuedOfflineSos() {
  try {
    const db = await openOfflineDb();
    const items = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => (b.queuedAt || 0) - (a.queuedAt || 0));
  } catch {
    try {
      return JSON.parse(localStorage.getItem('safeher_offline_fallback_q') || '[]');
    } catch {
      return [];
    }
  }
}

export async function removeQueuedOfflineSos(localId) {
  try {
    const db = await openOfflineDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(localId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    try {
      const list = JSON.parse(localStorage.getItem('safeher_offline_fallback_q') || '[]');
      localStorage.setItem(
        'safeher_offline_fallback_q',
        JSON.stringify(list.filter((i) => i.localId !== localId))
      );
    } catch {
      // Ignore
    }
  }
}

/**
 * Generates a native cellular SMS fallback link containing GPS coordinates.
 * Works even without mobile data / Wi-Fi when cellular signal is available.
 */
export function buildSmsFallbackHref({ phone, userName, location }) {
  const cleanPhone = String(phone || '').replace(/[^\d+]/g, '');
  const lat = location?.lat?.toFixed?.(6) ?? '12.971600';
  const lng = location?.lng?.toFixed?.(6) ?? '77.594600';
  const mapUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`;
  const body = `SOS! I need help (${userName || 'SafeHer User'}). Location: ${lat}, ${lng} ${mapUrl}`;
  const encoded = encodeURIComponent(body);
  // Most modern Android/iOS dialers accept `?body=`
  return `sms:${cleanPhone}?body=${encoded}`;
}
