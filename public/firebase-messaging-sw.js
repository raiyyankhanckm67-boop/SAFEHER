/* SafeHer Phase 2 — Firebase Cloud Messaging Background Service Worker
 *
 * Replace the firebaseConfig placeholders below ONLY when deploying real FCM push
 * notifications (Firebase web config values are client identifiers, not server secrets).
 * Until configured, SafeHer runs push notifications in clearly labeled SIMULATION mode.
 */
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'SafeHer SOS Alert', body: event.data.text() } };
  }

  const title = payload.notification?.title || 'SafeHer SOS Alert';
  const options = {
    body: payload.notification?.body || 'Emergency alert received — open SafeHer immediately.',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: 'safeher-sos',
    requireInteraction: true,
    data: payload.data || {},
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.ackUrl || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) return client.focus();
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
      return null;
    })
  );
});
