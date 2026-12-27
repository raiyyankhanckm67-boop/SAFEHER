/**
 * SafeHer Phase 3 — Evidence Vault Service
 *
 * Encrypts photos & audio recordings client-side with AES-GCM 256-bit BEFORE upload.
 * - Live Firebase Mode: uploads ciphertext to Firebase Storage (`evidence/{uid}/{eventId}/{id}.enc`)
 *   and saves metadata + 7-day `expiresAt` in Firestore `evidence` collection.
 * - Demo Mode: saves encrypted blobs in IndexedDB (`safeher_evidence_db`) so binary
 *   media works cleanly locally with zero backend keys required.
 */
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import { deleteObject, getBytes, ref, uploadBytes } from 'firebase/storage';
import { db, isStorageEnabled, storage } from './firebase';
import { decryptBlob, encryptBlob } from './cryptoService';

const RETENTION_DAYS = 7;
const DEMO_DB_NAME = 'safeher_evidence_db';
const DEMO_STORE = 'encrypted_files';
const DEMO_META_KEY = 'safeher_demo_evidence_meta';

function openDemoEvidenceDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DEMO_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(DEMO_STORE)) {
        idb.createObjectStore(DEMO_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function readDemoMeta() {
  try {
    return JSON.parse(localStorage.getItem(DEMO_META_KEY) || '[]');
  } catch {
    return [];
  }
}

function writeDemoMeta(list) {
  try {
    localStorage.setItem(DEMO_META_KEY, JSON.stringify(list));
  } catch {
    // Ignore
  }
}

export function formatBytes(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getDaysRemaining(expiresAtMs) {
  const ms = typeof expiresAtMs === 'number' ? expiresAtMs : expiresAtMs?.toMillis?.() || Date.now();
  const diffDays = (ms - Date.now()) / (24 * 60 * 60 * 1000);
  return Math.max(0, Math.ceil(diffDays));
}

export async function saveEvidenceItem({ uid, eventId, blob, kind = 'photo', mimeType }) {
  if (!uid || !blob) throw new Error('Missing user or media file.');
  const safeEventId = String(eventId || 'general').replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const effectiveMime = mimeType || blob.type || (kind === 'audio' ? 'audio/webm' : 'image/jpeg');

  const { encryptedBlob, ivBase64, algorithm } = await encryptBlob(blob);
  const nowMs = Date.now();
  const expiresMs = nowMs + RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const storagePath = `evidence/${uid}/${safeEventId}/${fileId}.enc`;

  if (!isStorageEnabled || !storage) {
    // Store encrypted binary inside IndexedDB (free Spark plan & Demo Mode)
    const idb = await openDemoEvidenceDb();
    await new Promise((resolve, reject) => {
      const tx = idb.transaction(DEMO_STORE, 'readwrite');
      tx.objectStore(DEMO_STORE).put({ id: fileId, blob: encryptedBlob });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();

    const meta = {
      id: fileId,
      userId: uid,
      eventId: safeEventId,
      storagePath,
      kind,
      mimeType: effectiveMime,
      sizeBytes: encryptedBlob.size,
      ivBase64,
      algorithm,
      retentionDays: RETENTION_DAYS,
      expiresAt: expiresMs,
      deleted: false,
      simulated: true,
      createdAt: nowMs,
    };
    writeDemoMeta([meta, ...readDemoMeta()]);
    return meta;
  }

  // Firebase Live Mode: upload encrypted ciphertext to Cloud Storage
  const storageRef = ref(storage, storagePath);
  await uploadBytes(storageRef, encryptedBlob, {
    contentType: 'application/octet-stream',
    customMetadata: { ivBase64, algorithm, originalMime: effectiveMime },
  });

  const payload = {
    userId: uid,
    eventId: safeEventId,
    storagePath,
    mimeType: effectiveMime,
    sizeBytes: encryptedBlob.size,
    retentionDays: RETENTION_DAYS,
    expiresAt: Timestamp.fromMillis(expiresMs),
    deleted: false,
    createdAt: Timestamp.fromMillis(nowMs),
  };

  const docRef = await addDoc(collection(db, 'evidence'), payload);
  // Keep IV locally mapped for same-device preview (Phase 4 can wrap with KMS)
  try {
    const ivs = JSON.parse(localStorage.getItem('safeher_evidence_ivs') || '{}');
    ivs[docRef.id] = ivBase64;
    localStorage.setItem('safeher_evidence_ivs', JSON.stringify(ivs));
  } catch {
    // Ignore
  }

  return { id: docRef.id, kind, ivBase64, algorithm, simulated: false, ...payload };
}

export async function listEvidenceForUser(uid) {
  if (!uid) return [];
  if (!isStorageEnabled) {
    return readDemoMeta()
      .filter((item) => item.userId === uid && !item.deleted && item.expiresAt > Date.now())
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  const q = query(collection(db, 'evidence'), where('userId', '==', uid));
  const snap = await getDocs(q);
  const ivs = (() => {
    try {
      return JSON.parse(localStorage.getItem('safeher_evidence_ivs') || '{}');
    } catch {
      return {};
    }
  })();

  return snap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ...data,
        kind: (data.mimeType || '').startsWith('audio') ? 'audio' : 'photo',
        ivBase64: ivs[d.id] || '',
        createdAt: data.createdAt?.toMillis?.() || Date.now(),
        expiresAt: data.expiresAt?.toMillis?.() || Date.now(),
      };
    })
    .filter((item) => !item.deleted)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function decryptEvidenceToUrl(item) {
  if (!item?.ivBase64) throw new Error('Encryption IV unavailable on this device.');

  let encryptedBlob;
  if (!isStorageEnabled || item.simulated) {
    const idb = await openDemoEvidenceDb();
    const rec = await new Promise((resolve, reject) => {
      const tx = idb.transaction(DEMO_STORE, 'readonly');
      const req = tx.objectStore(DEMO_STORE).get(item.id);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    idb.close();
    if (!rec?.blob) throw new Error('Encrypted file not found in local IndexedDB.');
    encryptedBlob = rec.blob;
  } else {
    const bytes = await getBytes(ref(storage, item.storagePath));
    encryptedBlob = new Blob([bytes], { type: 'application/octet-stream' });
  }

  const plainBlob = await decryptBlob(encryptedBlob, item.ivBase64, item.mimeType);
  return URL.createObjectURL(plainBlob);
}

export async function deleteEvidenceItem(item) {
  if (!item) return;
  if (!isStorageEnabled || item.simulated) {
    try {
      const idb = await openDemoEvidenceDb();
      await new Promise((resolve, reject) => {
        const tx = idb.transaction(DEMO_STORE, 'readwrite');
        tx.objectStore(DEMO_STORE).delete(item.id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      idb.close();
    } catch {
      // Ignore
    }
    writeDemoMeta(readDemoMeta().filter((m) => m.id !== item.id));
    return;
  }

  try {
    await deleteObject(ref(storage, item.storagePath));
  } catch {
    // Already removed
  }
  await deleteDoc(doc(db, 'evidence', item.id));
}
