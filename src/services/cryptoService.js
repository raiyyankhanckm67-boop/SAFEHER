/**
 * SafeHer Phase 3 — Client-Side AES-GCM 256-bit Encryption Service
 *
 * Encrypts evidence photo/audio files BEFORE uploading to Firebase Storage
 * or storing in local IndexedDB so raw media is never stored in plaintext.
 * Uses the native Web Crypto API (zero external crypto dependencies).
 *
 * Note: For Phase 3, the symmetric key is generated per user/device and stored
 * in localStorage (`safeher_vault_key_jwk`). Future phases can wrap this key
 * with a user passphrase or KMS for cross-device decryption.
 */
const KEY_STORAGE = 'safeher_vault_key_jwk';

function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBytes(b64) {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

export async function getOrCreateVaultKey() {
  if (!window.crypto?.subtle) {
    throw new Error('Web Crypto API is unavailable in this browser context.');
  }
  const saved = localStorage.getItem(KEY_STORAGE);
  if (saved) {
    const jwk = JSON.parse(saved);
    return crypto.subtle.importKey('jwk', jwk, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
  }

  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
  const jwk = await crypto.subtle.exportKey('jwk', key);
  localStorage.setItem(KEY_STORAGE, JSON.stringify(jwk));
  return key;
}

export async function encryptBlob(blob) {
  const key = await getOrCreateVaultKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = await blob.arrayBuffer();
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return {
    encryptedBlob: new Blob([ciphertext], { type: 'application/octet-stream' }),
    ivBase64: bytesToBase64(iv),
    algorithm: 'AES-GCM-256',
  };
}

export async function decryptBlob(encryptedBlob, ivBase64, mimeType) {
  const key = await getOrCreateVaultKey();
  const iv = base64ToBytes(ivBase64);
  const ciphertext = await encryptedBlob.arrayBuffer();
  const plaintext = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
  return new Blob([plaintext], { type: mimeType || 'application/octet-stream' });
}
