/**
 * SafeHer Cloud Functions (Gen 2) — Modular Entrypoint
 *
 * Exports 6 showcase-quality cloud functions for Cloud Computing & Web Development:
 *   1. onSosCreated        — Firestore onCreate trigger -> priority dispatch (FCM / WhatsApp / SMS)
 *   2. acknowledgeSos      — HTTPS Callable -> secure token-verified acknowledgement
 *   3. escalationScheduler — Scheduled (1 min) -> escalates unacked SOS after 2 minutes + Admin
 *   4. onSosResolved       — Firestore onUpdate trigger -> "user is safe" updates + archive
 *   5. evidenceCleanup     — Scheduled (24 hr) -> privacy auto-delete for expired evidence
 *   6. riskScoreUpdater    — Scheduled (30 min) -> dynamic danger-zone risk recomputation
 */
const admin = require('firebase-admin');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

const { createOnSosCreated } = require('./src/handlers/onSosCreated');
const { createAcknowledgeSos } = require('./src/handlers/acknowledgeSos');
const { createEscalationScheduler } = require('./src/handlers/escalationScheduler');
const { createOnSosResolved } = require('./src/handlers/onSosResolved');
const { createEvidenceCleanup } = require('./src/handlers/evidenceCleanup');
const { createRiskScoreUpdater } = require('./src/handlers/riskScoreUpdater');

exports.onSosCreated = createOnSosCreated({ admin, db });
exports.acknowledgeSos = createAcknowledgeSos({ admin, db });
exports.escalationScheduler = createEscalationScheduler({ admin, db });
exports.onSosResolved = createOnSosResolved({ admin, db });
exports.evidenceCleanup = createEvidenceCleanup({ admin, db });
exports.riskScoreUpdater = createRiskScoreUpdater({ admin, db });
