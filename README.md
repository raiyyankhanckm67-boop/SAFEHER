# SafeHer — Phase 2 (Women Safety PWA)

**SafeHer** is a mobile-first, installable Progressive Web App (PWA) built with **React + Vite**, **Firebase Auth**, **Cloud Firestore**, **Cloud Functions**, and **Leaflet + OpenStreetMap**, featuring a **deep plum & coral-pink design with full dark mode**.

> **Honest Simulation Notice:** When Firebase, FCM VAPID, WhatsApp, or SMS API keys are not configured, SafeHer runs cleanly in local **Simulation Mode** and labels every simulated channel **`SIMULATION`**. It never pretends a real alert was delivered. Sample Bengaluru danger zones on the map are marked **DEMO DATA**.

## Phase 1 Features (All Preserved)
- Installable PWA (manifest, PNG icons, service worker offline shell, `offline.html` with `112` / `1091` dial links)
- Email & Phone OTP Auth + private medical profile
- Priority-ordered emergency contacts (add/edit/delete/reorder `1st`, `2nd`, `3rd`)
- Big pulsing SOS button with 5-second false-alarm cancel countdown & live GPS sharing until **"I am safe"**
- Leaflet + OpenStreetMap safety heatmap with **Day / Night Risk toggle**
- Multilingual UI (**English** default / **Hindi** / **Kannada**) — never forced
- Voice language & gender preference + single-language voice SOS trigger

## Phase 2 Features (New)
- **Priority-Ordered Alert Dispatch:** Push (FCM) → WhatsApp → SMS fallback (`src/services/alertService.js` + `functions/index.js` scaffold)
- **Alert Payload & Privacy:** Includes user name, live location link, timestamp, and **medical info only if the user allows it** (`shareMedicalInSos` toggle)
- **Contact Acknowledgement Link/Page (`/?ack=...`):** Contacts tap **"I am responding"**; acknowledgement & response time update live on the user's SOS screen
- **2-Minute Escalation Engine:** Automatically alerts the next priority contact + Admin after 2 minutes without acknowledgement (with a labeled **Fast-forward 2m** button for demo testing)
- **SOS History Screen:** Past SOS events, who acknowledged, response time, duration, and alert status
- **Admin Alert View:** Live list of active SOS events, escalation counters, coordinates, and status (role-gated via `admin: true` claim in Firebase Live mode; Demo Admin Preview in local mode)
- **Rich Plum/Coral Redesign & Dark Mode:** Soft lavender-plum gradients, animated coral-pink SOS rings, quick-action tiles (`Safe Route` & `Report` honest Phase 3 previews), Home mini map preview, icon badges on every header, smooth transitions, and full midnight-plum dark mode

## Setup Guides
- Phase 1 Firebase Auth & Firestore setup: [`FIREBASE_SETUP.md`](./FIREBASE_SETUP.md)
- Phase 2 FCM Push, WhatsApp, SMS, Cloud Functions & Admin claim setup: [`PHASE2_SETUP.md`](./PHASE2_SETUP.md)

## Running Locally
```bash
npm install
cp .env.example .env   # optional — runs in Simulation mode without keys
npm run dev
```

Build production bundle:
```bash
npm run build
```
