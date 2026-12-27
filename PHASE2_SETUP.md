# SafeHer — Phase 2 Setup Guide (FCM, WhatsApp, SMS & Admin View)

SafeHer Phase 2 works **immediately in simulation mode** if API keys are missing. Every simulated delivery is clearly tagged **`SIMULATION`** — the app never pretends a real alert was delivered.

## 1. Push Notifications (Firebase Cloud Messaging — FCM)
1. Open [Firebase Console](https://console.firebase.google.com/) → **Project Settings → Cloud Messaging**.
2. Under **Web Push certificates**, click **Generate key pair**.
3. Copy the public VAPID key into your `.env`:
   ```env
   VITE_FIREBASE_VAPID_KEY=your_web_push_vapid_key_here
   ```
4. Users can then tap **Enable Push Notifications** in **Settings → Alert Channels** to save their `fcmToken` in `users/{uid}`.
5. Background notifications are handled by `public/firebase-messaging-sw.js`.

## 2. WhatsApp Alerts (Twilio or Meta WhatsApp Cloud API)
1. Choose one provider:
   - **Meta WhatsApp Cloud API:** Create a Meta Developer app, enable WhatsApp, get a permanent access token and Phone Number ID, and register an approved SOS template message.
   - **Twilio WhatsApp:** Create a Twilio account, enable WhatsApp Sandbox (testing) or a verified sender, and note Account SID, Auth Token, and sender number (`whatsapp:+14155238886`).
2. Save secrets in **Firebase Secret Manager** (never in code or Git):
   ```bash
   firebase functions:secrets:set WHATSAPP_CLOUD_TOKEN
   firebase functions:secrets:set WHATSAPP_PHONE_NUMBER_ID
   # or for Twilio:
   firebase functions:secrets:set TWILIO_ACCOUNT_SID
   firebase functions:secrets:set TWILIO_AUTH_TOKEN
   firebase functions:secrets:set TWILIO_WHATSAPP_FROM
   ```

## 3. SMS Fallback (Twilio or MSG91)
1. For India, **MSG91** (DLT-registered template required) or **Twilio SMS** works reliably.
2. Store credentials in Secret Manager:
   ```bash
   firebase functions:secrets:set MSG91_AUTH_KEY
   # or Twilio SMS sender:
   firebase functions:secrets:set TWILIO_SMS_FROM
   ```

## 4. Deploy Cloud Functions (Real Dispatch, 2-Min Escalation & Ack Link)
1. Upgrade your Firebase project to the **Blaze** plan (required for Cloud Functions outbound calls and Cloud Scheduler).
2. Set your deployed app URL:
   ```bash
   firebase functions:secrets:set APP_BASE_URL
   ```
3. Install and deploy functions + rules + indexes:
   ```bash
   cd functions && npm install && cd ..
   npx firebase-tools deploy --only firestore:rules,firestore:indexes,functions
   ```
4. Copy your Cloud Functions base URL into `.env`:
   ```env
   VITE_FUNCTIONS_BASE_URL=https://asia-south1-YOUR_PROJECT_ID.cloudfunctions.net
   ```

## 5. Admin Alert View Access
- In **Local Demo Mode**, the Admin tab shows a clearly labeled **Demo Admin Preview** using your local browser SOS events.
- In **Firebase Live Mode**, grant admin custom claims securely via the Firebase Admin SDK:
  ```js
  await admin.auth().setCustomUserClaims(ADMIN_UID, { admin: true });
  ```
  Users without the `admin: true` claim are denied read access to other users' `sos_events` by `firestore.rules`.
