/**
 * Cloud Function 5: evidenceCleanup (Privacy Auto-Delete Rule)
 *
 * Trigger: Cloud Scheduler daily (`every 24 hours`).
 * Deletes expired evidence files from Cloud Storage and marks their Firestore
 * metadata record `deleted: true` so sensitive recordings are never retained past
 * their user-configured retention window.
 */
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { COLLECTIONS, REGION } = require('../config');

function createEvidenceCleanup({ admin, db }) {
  return onSchedule(
    {
      schedule: 'every 24 hours',
      region: REGION,
      timeZone: 'Asia/Kolkata',
      retryCount: 2,
    },
    async () => {
      const nowTs = admin.firestore.Timestamp.now();
      const expiredSnap = await db
        .collection(COLLECTIONS.EVIDENCE)
        .where('deleted', '==', false)
        .where('expiresAt', '<=', nowTs)
        .limit(200)
        .get();

      if (expiredSnap.empty) return;

      const bucket = admin.storage().bucket();
      let deletedFiles = 0;

      for (const docSnap of expiredSnap.docs) {
        const meta = docSnap.data();
        const storagePath = String(meta.storagePath || '').trim();

        if (storagePath) {
          try {
            await bucket.file(storagePath).delete({ ignoreNotFound: true });
            deletedFiles += 1;
          } catch (err) {
            console.error(`Failed deleting evidence file ${storagePath}:`, err.message);
            continue; // Leave `deleted: false` so the next scheduled run retries
          }
        }

        await docSnap.ref.update({
          deleted: true,
          deletedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }

      console.log(`evidenceCleanup processed ${expiredSnap.size} records (${deletedFiles} files removed).`);
    }
  );
}

module.exports = { createEvidenceCleanup };
