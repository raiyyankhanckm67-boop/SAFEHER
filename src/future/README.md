# Future Phases — Extension Boundaries (NOT Implemented in Phase 1)

This folder reserves clean module contracts so later SafeHer phases can plug in
without rewriting Phase 1 code:

- `alerts`: WhatsApp / SMS / Push alert dispatch with acknowledgement & escalation (Cloud Functions + Admin SDK)
- `safeRoute`: Daylight/nighttime weighted safe-route navigation
- `evidenceVault`: Encrypted audio/photo/video evidence capture & upload
- `reports`: Anonymous community safety reports (with moderation queue)
- `offlineQueue`: IndexedDB persistent SOS queue synced via Background Sync when connectivity returns
- `admin`: Responder & moderator dashboard (role-gated via Firebase Custom Claims)
- `native`: Android wrapper / Capacitor bridge for hardware shake trigger
- `aiAssistant`: SafeHer AI assistant reusing the user's chosen `voiceLanguage` and `voiceGender`
