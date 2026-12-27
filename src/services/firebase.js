/**
 * Firebase Initialization (Phase 1)
 *
 * Uses Vite environment variables only — NO hardcoded API keys.
 * Copy .env.example to .env and fill in your Firebase web app config.
 *
 * If keys are missing or still set to placeholders, SafeHer automatically
 * falls back to local browser demo storage so Phase 1 can be explored safely.
 */
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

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

let app = null;
let auth = null;
let db = null;

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
}

export { app, auth, db, firebaseConfig };
