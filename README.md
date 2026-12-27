# SafeHer — Cloud-Native Women Safety PWA

**SafeHer** is a mobile-first, installable Progressive Web App (PWA) engineered around **event-driven Cloud Computing** using **React + Vite**, **Firebase Auth**, **Cloud Firestore**, **Firebase Cloud Functions (Gen 2, Node 22)**, **Firebase Cloud Messaging (FCM)**, **Cloud Storage**, and **Leaflet + OpenStreetMap**.

> **Honest Simulation Notice:** Whenever Firebase, FCM VAPID, WhatsApp, or SMS secrets are not configured, **both the client and Cloud Functions run in clearly labeled `SIMULATION` mode** and log exact message previews into `alert_logs` without ever pretending a real alert was delivered. Sample Bengaluru danger zones are marked **`DEMO DATA`**.

---

## Cloud Architecture

```mermaid
flowchart LR
  subgraph Client["Client PWA (React + Vite)"]
    UI["SOS / Map / History / Admin"]
    ACK["Contact Ack Link (/?ack=...)"]
  end

  subgraph Firebase["Google Cloud / Firebase (asia-south1)"]
    AUTH["Firebase Auth\n(Email / Phone OTP / Admin Claim)"]
    FS[("Cloud Firestore\nusers · contacts · sos_events\nalert_logs · admin_alerts\narchived_sos_events · danger_zones\nreports · evidence · idempotency_keys")]
    ST[("Cloud Storage\nEncrypted Evidence Files")]
    SM["Secret Manager\n(Twilio / Meta WA / MSG91)"]
    SCH["Cloud Scheduler\n(1m · 30m · 24h)"]

    subgraph CF["Cloud Functions (Gen 2)"]
      F1["onSosCreated\n(Firestore onCreate)"]
      F2["acknowledgeSos\n(HTTPS Callable)"]
      F3["escalationScheduler\n(Every 1 min)"]
      F4["onSosResolved\n(Firestore onUpdate)"]
      F5["evidenceCleanup\n(Every 24 hr)"]
      F6["riskScoreUpdater\n(Every 30 min)"]
    end
  end

  subgraph External["External Delivery Channels"]
    FCM["Firebase Cloud Messaging\n(Push Notifications)"]
    WA["WhatsApp\n(Meta Cloud API / Twilio)"]
    SMS["SMS Fallback\n(Twilio / MSG91)"]
  end

  UI -->|"Auth Token"| AUTH
  UI -->|"Create SOS / Live GPS / Safe"| FS
  ACK -->|"Secure token verify"| F2
  FS -->|"onCreate"| F1
  FS -->|"onUpdate (resolved)"| F4
  SCH --> F3
  SCH --> F5
  SCH --> F6
  SM -.->|"Runtime Secrets"| CF
  F1 & F3 & F4 -->|"Idempotency + Backoff Retry"| External
  F1 & F2 & F3 & F4 -->|"Audit Logs"| FS
  F5 -->|"Auto-Delete Expired"| ST
  F6 -->|"Recompute Risk"| FS
  F2 -->|"Notify User"| FCM
```

### Why Cloud Functions Instead of Client-Side Hacks?
- **Reliability & Security:** Clients cannot reliably keep a 2-minute escalation timer running if a phone battery dies, screen locks, or browser closes. Server-side triggers + Cloud Scheduler guarantee execution regardless of client state.
- **Zero Exposed Secrets:** Twilio, Meta WhatsApp Cloud API, and MSG91 credentials live exclusively in **Firebase Secret Manager** (`defineSecret`) — never in browser bundles or Git.
- **Automatic Scalability:** Gen 2 serverless functions scale from 0 to thousands of concurrent SOS events automatically with zero servers to patch or manage.
- **Idempotency & Auditability:** Every alert trigger acquires an atomic Firestore transaction lock (`idempotency_keys`) so cloud retries never spam duplicate alerts, and every dispatch attempt (including retries and simulations) is recorded in **`alert_logs`**.
- **Privacy & Compliance:** `acknowledgeSos` verifies a constant-time token (`crypto.timingSafeEqual`) so contacts never need direct Firestore access to user records, and `evidenceCleanup` auto-deletes expired evidence files.

---

## Cloud Functions (`functions/`)

| Function | Trigger | Purpose |
|---|---|---|
| `onSosCreated` | Firestore `onDocumentCreated` (`sos_events/{eventId}`) | Loads user profile & priority contacts, dispatches Push (FCM) → WhatsApp → SMS fallback, writes status & `+2 min` escalation timer back to SOS doc |
| `acknowledgeSos` | HTTPS Callable (`onCall`) | Verifies `ackToken` in constant time, stops escalation, logs `responseTimeSeconds`, notifies user via FCM |
| `escalationScheduler` | Scheduled (`every 1 minutes`) | Checks active unacknowledged SOS events past `nextEscalationAt`, alerts next priority contact + posts to `admin_alerts`, increments `escalationStep` |
| `onSosResolved` | Firestore `onDocumentUpdated` (`sos_events/{eventId}`) | Detects `active → resolved` ("I am safe"), sends "user is safe" updates to all alerted contacts, closes `admin_alerts`, archives doc to `archived_sos_events` |
| `evidenceCleanup` | Scheduled (`every 24 hours`) | Deletes expired files from Cloud Storage and marks metadata `deleted: true` in `evidence` |
| `riskScoreUpdater` | Scheduled (`every 30 minutes`) | Recomputes `danger_zones` day/night risk scores from **admin-approved** `reports`, recent `sos_events`, and IST time of day (seed of SafeHer AI risk prediction) |

### Backend Module Layout
```
functions/
├── index.js                      # Exports all 6 Gen 2 functions
├── package.json                  # Node 22 + unit test scripts
├── src/
│   ├── config.js                 # Secret Manager definitions & constants
│   ├── utils/
│   │   ├── retry.js              # Exponential backoff with jitter (retries 5xx/429, skips 4xx)
│   │   ├── idempotency.js        # Atomic Firestore transaction locks
│   │   ├── logger.js             # Writes every dispatch attempt to alert_logs
│   │   └── messageBuilder.js     # Medical-consent-aware alert & safe-update messages
│   ├── providers/
│   │   ├── fcmProvider.js        # FCM push + simulation fallback
│   │   ├── whatsappProvider.js   # Meta Cloud / Twilio WhatsApp + retry + simulation
│   │   ├── smsProvider.js        # Twilio / MSG91 SMS + retry + simulation
│   │   └── dispatcher.js         # Orchestrates Push → WhatsApp → SMS + audit logs
│   └── handlers/                 # All 6 Cloud Function handlers
└── test/                         # Built-in node:test unit tests
```

---

## Firestore Security Rules Overview
Authored in [`firestore.rules`](./firestore.rules):
- **`users`, `contacts`**: Owner-only access (`list` denied on `users`). Medical info stays private and is included in alerts only when `shareMedicalInSos == true`.
- **`sos_events`**: Owner creates (`alertsSent == false`, `escalationStep == 0`) and updates live GPS / `"I am safe"`; **`isAdmin()` custom claim** can read for the Admin Alert View; client deletes denied; contact acknowledgement goes **only** through `acknowledgeSos` callable verifying `ackToken`.
- **`alert_logs`, `archived_sos_events`**: Read by owner or `isAdmin()`; **all client writes denied** (Admin SDK only).
- **`idempotency_keys`, `admin_alerts`**: Server/Admin-only (`idempotency_keys` completely hidden from clients).
- **`evidence`**: Owner-only create/read/delete; `evidenceCleanup` deletes expired files via Admin SDK (7-day auto-delete).
- **`reports`**: Reporter/Admin read only (keeps anonymous reporter identity private); users create with `status: 'pending'` only; **`isAdmin()`** approves/rejects; approved reports feed `danger_zones` via `riskScoreUpdater`.
- **`danger_zones`**: Public read-only; recomputed by `riskScoreUpdater`.

---

## Key Features (PWA Frontend — Phases 1–3)
- Deep plum/purple & coral-pink mobile-first design with full **Dark Mode**
- Installable PWA (`manifest.webmanifest`, PNG icons, `sw.js`, `offline.html` with `112` / `1091`)
- Email & Phone OTP Auth + private medical profile with `shareMedicalInSos` consent toggle
- Prioritized emergency contacts (`1st`, `2nd`, `3rd`)
- Pulsing SOS button → 5s false-alarm cancel countdown → live GPS sharing until **"I am safe"**
- Contact Acknowledgement page (`/?ack=...`), live 2-minute escalation view, SOS History, and Admin Alert View (**Active SOS + Report Moderation**)
- **Safe Route** (Phase 3): OSRM walking routing + danger-zone risk weighting comparing **Safest Route (green)** vs **Shortest Route (dashed)** with risk score, ETA & distance
- **Evidence Vault** (Phase 3): One-tap photo/audio capture, client-side **AES-GCM 256-bit** encryption before Firebase Storage upload (IndexedDB in Demo Mode), **7-day auto-delete**
- **Anonymous Reports** (Phase 3): Report unsafe spots without sharing your name; feeds the danger heatmap after Admin approval
- **Offline SOS Queue** (Phase 3): Queues SOS locally in **IndexedDB** when offline, auto-replays on reconnect, and provides one-tap **SMS fallback with GPS coordinates**
- Leaflet + OpenStreetMap heatmap with **Day / Night Risk toggle** & Home mini map preview
- Multilingual UI (**English** default / **Hindi** / **Kannada** — never forced) + voice language/gender choice & single-language voice SOS trigger

## Setup & Verification
- Firebase Auth & Firestore setup: [`FIREBASE_SETUP.md`](./FIREBASE_SETUP.md)
- FCM, WhatsApp, SMS, Secret Manager, Cloud Functions & Admin claim setup: [`PHASE2_SETUP.md`](./PHASE2_SETUP.md)

Run frontend locally:
```bash
npm install
cp .env.example .env   # optional — works in Simulation mode without keys
npm run dev
npm run build
```

Run Cloud Functions unit tests & syntax checks:
```bash
cd functions
npm run lint:syntax
npm test
```
