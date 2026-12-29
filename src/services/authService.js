/**
 * Authentication Service (Phase 1)
 * Supports Email/Password and Phone OTP via Firebase Auth, with an honest
 * local demo-storage fallback when Firebase .env keys are still placeholders.
 */
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  RecaptchaVerifier,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signOut as firebaseSignOut,
  updateProfile,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from './firebase';

const DEMO_SESSION_KEY = 'safeher_demo_session';
const DEMO_ACCOUNTS_KEY = 'safeher_demo_accounts';

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // Ignore storage issues
  }
}

const demoListeners = new Set();

function notifyDemoListeners(user) {
  demoListeners.forEach((cb) => cb(user));
}

export function subscribeAuthState(callback) {
  if (isFirebaseConfigured) {
    return onAuthStateChanged(auth, callback);
  }
  const current = readJson(DEMO_SESSION_KEY, null);
  callback(current);
  demoListeners.add(callback);
  return () => demoListeners.delete(callback);
}

export async function registerWithEmail({ email, password, displayName }) {
  const cleanEmail = email.trim().toLowerCase();
  if (!isFirebaseConfigured) {
    const accounts = readJson(DEMO_ACCOUNTS_KEY, {});
    if (accounts[cleanEmail]) {
      throw new Error('An account with this email already exists in local demo storage.');
    }
    const uid = `demo_email_${Date.now()}`;
    const user = {
      uid,
      email: cleanEmail,
      displayName: displayName.trim() || cleanEmail.split('@')[0],
      phoneNumber: '',
      provider: 'email',
      isDemoUser: true,
    };
    accounts[cleanEmail] = { ...user, password };
    writeJson(DEMO_ACCOUNTS_KEY, accounts);
    writeJson(DEMO_SESSION_KEY, user);
    notifyDemoListeners(user);
    return user;
  }

  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  if (displayName.trim()) {
    await updateProfile(cred.user, { displayName: displayName.trim() });
  }
  return cred.user;
}

export async function signInWithEmail({ email, password }) {
  const cleanEmail = email.trim().toLowerCase();
  if (!isFirebaseConfigured) {
    const accounts = readJson(DEMO_ACCOUNTS_KEY, {});
    const found = accounts[cleanEmail];
    if (!found || found.password !== password) {
      throw new Error('Invalid email or password (local demo mode).');
    }
    const { password: _ignored, ...user } = found;
    writeJson(DEMO_SESSION_KEY, user);
    notifyDemoListeners(user);
    return user;
  }

  const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  return cred.user;
}

let recaptchaInstance = null;

function ensureRecaptcha(containerId) {
  if (!isFirebaseConfigured) return null;
  if (recaptchaInstance) return recaptchaInstance;
  recaptchaInstance = new RecaptchaVerifier(auth, containerId, {
    size: 'invisible',
  });
  return recaptchaInstance;
}

export async function sendPhoneOtp(phoneNumber, containerId = 'recaptcha-container') {
  const cleanPhone = phoneNumber.replace(/\s+/g, '');
  if (!cleanPhone || cleanPhone.length < 8) {
    throw new Error('Please enter a valid phone number including country code (e.g. +919876543210).');
  }

  if (!isFirebaseConfigured) {
    return {
      isDemo: true,
      phoneNumber: cleanPhone,
      confirm: async (code) => {
        if (String(code).trim() !== '123456') {
          throw new Error('Demo OTP is 123456 (no real SMS is sent in demo mode).');
        }
        const safeId = cleanPhone.replace(/[^a-zA-Z0-9]/g, '');
        const user = {
          uid: `demo_phone_${safeId}`,
          email: '',
          phoneNumber: cleanPhone,
          displayName: '',
          provider: 'phone',
          isDemoUser: true,
        };
        writeJson(DEMO_SESSION_KEY, user);
        notifyDemoListeners(user);
        return { user };
      },
    };
  }

  const verifier = ensureRecaptcha(containerId);
  const confirmation = await signInWithPhoneNumber(auth, cleanPhone, verifier);
  return {
    isDemo: false,
    phoneNumber: cleanPhone,
    confirm: (code) => confirmation.confirm(String(code).trim()),
  };
}

export async function signInAsAdmin({ email, password }) {
  const cleanEmail = email.trim().toLowerCase();
  if (!isFirebaseConfigured) {
    if (cleanEmail !== 'admin@safeher.demo' || password !== 'admin123') {
      throw new Error('Invalid demo admin credentials. Use admin@safeher.demo / admin123.');
    }
    const adminUser = {
      uid: 'demo_admin',
      email: cleanEmail,
      displayName: 'SafeHer Admin',
      phoneNumber: '',
      provider: 'email',
      isDemoUser: true,
      isDemoAdmin: true,
    };
    writeJson(DEMO_SESSION_KEY, adminUser);
    notifyDemoListeners(adminUser);
    return adminUser;
  }

  const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
  const { checkIsAdminUser } = await import('./adminService');
  const allowed = await checkIsAdminUser(cred.user);
  if (!allowed) {
    await firebaseSignOut(auth);
    throw new Error('This account does not have admin access.');
  }
  return cred.user;
}

export async function signOutUser() {
  if (!isFirebaseConfigured) {
    localStorage.removeItem(DEMO_SESSION_KEY);
    notifyDemoListeners(null);
    return;
  }
  await firebaseSignOut(auth);
}
