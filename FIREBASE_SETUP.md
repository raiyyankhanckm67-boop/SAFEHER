# SafeHer — Firebase Setup Guide (Phase 1)

SafeHer keeps **zero hardcoded API keys** in the repository. Until you fill in your `.env` file, the app runs safely in **Local Demo Storage** mode and clearly displays a banner.

## 1. Create a Firebase Project
1. Go to the [Firebase Console](https://console.firebase.google.com/).
2. Click **Add project** and create a project (e.g., `safeher-app`).
3. Register a **Web app** (`</>`) inside Project Settings and copy the config values.

## 2. Configure Environment Variables
1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Fill in your Firebase web app values:
   ```env
   VITE_FIREBASE_API_KEY=...
   VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
   VITE_FIREBASE_PROJECT_ID=your-project
   VITE_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
   VITE_FIREBASE_MESSAGING_SENDER_ID=...
   VITE_FIREBASE_APP_ID=...
   ```
3. **Never commit `.env`** (it is already listed in `.gitignore`).

## 3. Enable Firebase Authentication
In **Authentication → Sign-in method**:
1. Enable **Email/Password**.
2. Enable **Phone** (optional for SMS OTP login; requires authorized domains and Firebase SMS quotas/billing in production — you can also configure test phone numbers inside the Firebase Console for free development testing).
3. Under **Authentication → Settings → Authorized domains**, ensure `localhost` and your production hosting domain are listed (without `http://` or port).

## 4. Create Cloud Firestore Database
1. Go to **Firestore Database → Create database**.
2. Choose a region close to your users (e.g., `asia-south1` Mumbai for India).
3. Start in **production mode**, then deploy the included security rules and indexes:
   ```bash
   npx firebase-tools login
   npx firebase-tools use --add
   npx firebase-tools deploy --only firestore:rules,firestore:indexes
   ```

## 5. Firestore Collections Used in Phase 1
- `users/{userId}` — Profile, medical info, app language & voice preferences (owner-only).
- `contacts/{contactId}` — Emergency contacts with `userId` and `priority` (`1`, `2`, `3`…) (owner-only).
- `sos_events/{eventId}` — Active/resolved SOS logs, live GPS trail, `alertsSent: false` enforced on client create (owner-only, deletes denied).
- `danger_zones/{zoneId}` — Public non-PII risk zones for the heatmap (read-only for clients; falls back to clearly labeled Bengaluru demo zones when empty).

## 6. Deploy to Firebase Hosting (Optional)
```bash
npm run build
npx firebase-tools deploy --only hosting
```
Note: Installable PWA features (service worker & microphone voice SOS trigger) require **HTTPS** (or `http://localhost`).
