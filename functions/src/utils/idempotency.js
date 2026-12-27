/**
 * Atomic Idempotency Guard
 *
 * Cloud Functions (at-least-once delivery) may retry a Firestore trigger or
 * scheduled run. Recording an idempotency lock inside a Firestore transaction
 * guarantees the same SOS event/step never dispatches duplicate alerts.
 */
const { COLLECTIONS } = require('../config');

async function claimIdempotencyKey(db, admin, key, metadata = {}) {
  const safeKey = String(key).replace(/[^a-zA-Z0-9_.:-]/g, '_').slice(0, 200);
  const ref = db.collection(COLLECTIONS.IDEMPOTENCY_KEYS).doc(safeKey);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) {
      return { claimed: false, existing: snap.data() };
    }
    tx.set(ref, {
      key: safeKey,
      status: 'processing',
      metadata,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return { claimed: true, ref };
  });
}

async function markIdempotencyDone(ref, admin, summary = {}) {
  if (!ref) return;
  await ref.set(
    {
      status: 'completed',
      summary,
      completedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
}

async function releaseIdempotencyOnFatalError(ref) {
  // Optional helper if caller decides a retry should re-attempt execution
  if (!ref) return;
  await ref.delete();
}

module.exports = {
  claimIdempotencyKey,
  markIdempotencyDone,
  releaseIdempotencyOnFatalError,
};
