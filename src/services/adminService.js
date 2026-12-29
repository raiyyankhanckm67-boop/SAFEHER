/**
 * SafeHer Admin Access Check
 *
 * Works on the free Spark plan without Cloud Functions:
 * Checks whether `admins/{lowercaseEmail}` exists with `enabled === true`
 * (locked read-only to the matching signed-in email in Firestore rules).
 * Also accepts an optional `admin: true` auth claim for compatibility.
 */
import { doc, getDoc } from 'firebase/firestore';
import { db, isFirebaseConfigured } from './firebase';

export function normalizeEmailKey(email) {
  return String(email || '').trim().toLowerCase();
}

export async function checkIsAdminUser(user) {
  if (!user) return false;

  if (!isFirebaseConfigured) {
    return Boolean(user.isDemoAdmin);
  }

  const emailKey = normalizeEmailKey(user.email);
  if (emailKey && db) {
    try {
      const snap = await getDoc(doc(db, 'admins', emailKey));
      if (snap.exists() && snap.data()?.enabled === true) {
        return true;
      }
    } catch {
      // Permission-denied or missing doc means not an admin; fall through safely.
    }
  }

  if (typeof user.getIdTokenResult === 'function') {
    try {
      const tokenRes = await user.getIdTokenResult();
      if (tokenRes?.claims?.admin === true) {
        return true;
      }
    } catch {
      // Ignore token lookup failures
    }
  }

  return false;
}
