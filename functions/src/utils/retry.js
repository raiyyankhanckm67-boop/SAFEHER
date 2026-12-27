/**
 * Retry Helper with Exponential Backoff & Full Jitter
 *
 * Used around outbound WhatsApp/SMS HTTP provider calls so transient network
 * blips or 429/5xx responses recover automatically without dropping an SOS alert.
 */
function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(err) {
  if (!err) return false;
  if (err.retryable === false) return false;
  if (err.status && err.status >= 400 && err.status < 500 && err.status !== 429) {
    return false; // Client/auth/bad-number errors should not be retried blindly
  }
  return true;
}

async function retryWithBackoff(
  operation,
  {
    maxAttempts = 3,
    baseDelayMs = 400,
    maxDelayMs = 4000,
    sleepFn = defaultSleep,
    onRetry = null,
    randomFn = Math.random,
  } = {}
) {
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const value = await operation(attempt);
      return { ok: true, value, attempts: attempt };
    } catch (err) {
      lastError = err;
      const canRetry = attempt < maxAttempts && isRetryableError(err);
      if (!canRetry) {
        return { ok: false, error: lastError, attempts: attempt };
      }

      const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
      const jitteredDelay = Math.round(exp * (0.5 + randomFn() * 0.5));
      if (typeof onRetry === 'function') {
        await onRetry({ attempt, delayMs: jitteredDelay, error: err });
      }
      await sleepFn(jitteredDelay);
    }
  }

  return { ok: false, error: lastError, attempts: maxAttempts };
}

module.exports = { retryWithBackoff, isRetryableError };
