/**
 * SafeHer Phase 2 — Firebase Bootstrap
 * No hardcoded API keys. Reads exclusively from Vite env variables.
 */
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import { getStorage } from 'firebase/storage';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

export const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY || '';
export const functionsBaseUrl = (import.meta.env.VITE_FUNCTIONS_BASE_URL || '').replace(/\/+$/, '');
export const functionsRegion = import.meta.env.VITE_FUNCTIONS_REGION || 'asia-south1';
export const appBaseUrl = (import.meta.env.VITE_APP_BASE_URL || '').replace(/\/+$/, '');

const forceDemo = String(import.meta.env.VITE_FORCE_DEMO_MODE || '').toLowerCase() === 'true';

function looksConfigured(cfg) {
  if (forceDemo) return false;
  const required = [cfg.apiKey, cfg.authDomain, cfg.projectId, cfg.appId];
  return required.every(
    (val) =>
      typeof val === 'string' &&
      val.trim().length > 0 &&
      !val.includes('your_') &&
      !val.includes('PLACEHOLDER')
  );
}

export const isFirebaseConfigured = looksConfigured(firebaseConfig);
export const isFcmConfigured =
  isFirebaseConfigured &&
  typeof vapidKey === 'string' &&
  vapidKey.trim().length > 0 &&
  !vapidKey.includes('your_');
export const isFunctionsConfigured =
  isFirebaseConfigured &&
  (String(import.meta.env.VITE_USE_CLOUD_FUNCTIONS || '').toLowerCase() === 'true' ||
    (typeof functionsBaseUrl === 'string' && functionsBaseUrl.startsWith('http')));

export const isStorageEnabled =
  isFirebaseConfigured &&
  String(import.meta.env.VITE_STORAGE_ENABLED || '').toLowerCase() === 'true';

let app = null;
let auth = null;
let db = null;
let functions = null;
let storage = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  functions = getFunctions(app, functionsRegion);
  if (isStorageEnabled) {
    storage = getStorage(app);
  }
}

export { app, auth, db, functions, storage, firebaseConfig };
