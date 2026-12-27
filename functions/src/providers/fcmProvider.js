/**
 * Firebase Cloud Messaging (FCM) Push Provider
 * Sends push notifications to a registered device token via Firebase Admin SDK.
 * Falls back honestly to `simulated` when no token is present.
 */
async function sendPushNotification({ admin, token, title, body, data = {} }) {
  if (!token || !String(token).trim()) {
    return {
      channel: 'push',
      provider: 'fcm',
      status: 'simulated',
      simulated: true,
      attempts: 1,
      messagePreview: `[SIMULATION] ${title}: ${body}`,
      error: null,
    };
  }

  try {
    await admin.messaging().send({
      token: String(token).trim(),
      notification: { title, body: body.slice(0, 220) },
      data: Object.fromEntries(
        Object.entries(data).map(([k, v]) => [k, String(v ?? '')])
      ),
      android: { priority: 'high' },
    });
    return {
      channel: 'push',
      provider: 'fcm',
      status: 'sent',
      simulated: false,
      attempts: 1,
      messagePreview: `${title}: ${body.slice(0, 220)}`,
      error: null,
    };
  } catch (err) {
    return {
      channel: 'push',
      provider: 'fcm',
      status: 'failed',
      simulated: false,
      attempts: 1,
      messagePreview: `${title}: ${body.slice(0, 220)}`,
      error: err?.message || 'FCM send failed',
    };
  }
}

module.exports = { sendPushNotification };
