# SafeHer — Phase 1 (Women Safety PWA)

**SafeHer** is a mobile-first, installable Progressive Web App (PWA) built with **React + Vite**, **Firebase Auth**, **Cloud Firestore**, and **Leaflet + OpenStreetMap**.

> **Honest Phase 1 Notice:** Phase 1 records SOS events and live GPS coordinates in Firestore (or local browser demo storage when Firebase keys are placeholders). **Real SMS, WhatsApp, and push alerts are NOT sent in Phase 1.** Danger-zone heatmap points are clearly marked **sample demo data** (Bengaluru, India).

## Phase 1 Features
1. **Installable PWA** — Web App Manifest, custom PNG icons (192, 512, maskable), service worker offline shell, offline fallback page with direct `112` / `1091` call buttons, and install banner.
2. **Auth & Medical Profile** — Email/password and phone OTP sign-in/registration, plus private profile with blood group, allergies, medical conditions, medications, and emergency notes.
3. **Prioritized Emergency Contacts** — Add, edit, delete, quick-call (`tel:`), and reorder contacts (`1st`, `2nd`, `3rd` priority).
4. **SOS with False-Alarm Protection** — Giant high-contrast SOS button triggers a **5-second cancel countdown** (with haptic vibration & optional spoken cue) before logging an `sos_events` record.
5. **Safety Heatmap (Leaflet + OpenStreetMap)** — Live user location, sample danger heatmap layer (`leaflet.heat`) clearly marked as demo data, clickable zone details, and **Day / Night Risk toggle**.
6. **Multilingual UI (Not Forced)** — Instant UI switching between **English** (default), **Hindi (हिन्दी)**, and **Kannada (ಕನ್ನಡ)** in Settings.
7. **Voice Choice & Single-Language Voice SOS** — Pick voice language (`en-IN`, `en-US`, `hi-IN`, `kn-IN`) and preferred gender (Female/Male/System Default). Voice SOS trigger listens **only** in your selected language and starts the same 5-second countdown.
8. **Live Location Sharing** — Continuous GPS tracking updates `lastLocation` and `locationTrail` (throttled for low-end phones) until you tap **"I am safe"**, with copy/share coordinate buttons and direct helpline dialing (`112`, `1091`).

## Firestore Collections & Rules
- `users`, `contacts`, `sos_events`, `danger_zones`
- Security rules live in [`firestore.rules`](./firestore.rules)
- Composite indexes live in [`firestore.indexes.json`](./firestore.indexes.json)

See [`FIREBASE_SETUP.md`](./FIREBASE_SETUP.md) for step-by-step Firebase configuration.

## Running Locally
```bash
npm install
cp .env.example .env   # optional — works in local Demo Mode without keys
npm run dev
```

Build production bundle:
```bash
npm run build
npm run preview
```

## Planned Later Phases (Not Built Yet)
Clean module boundaries are reserved under `src/future/`:
- WhatsApp / SMS / Push alerts with acknowledgement & escalation
- Safe route calculation
- Encrypted evidence vault
- Anonymous community safety reports
- Offline SOS queue (IndexedDB + Background Sync)
- Admin monitoring dashboard
- Android companion app with shake trigger
- SafeHer AI assistant using the user's chosen voice
