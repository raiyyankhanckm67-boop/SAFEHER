const test = require('node:test');
const assert = require('node:assert/strict');
const { retryWithBackoff } = require('../src/utils/retry');

test('retryWithBackoff succeeds after transient failures', async () => {
  let calls = 0;
  const delays = [];

  const result = await retryWithBackoff(
    async () => {
      calls += 1;
      if (calls < 3) {
        const err = new Error('temporary network hiccup');
        err.status = 503;
        throw err;
      }
      return 'delivered';
    },
    {
      maxAttempts: 3,
      baseDelayMs: 100,
      maxDelayMs: 1000,
      randomFn: () => 1, // deterministic max jitter
      sleepFn: async (ms) => {
        delays.push(ms);
      },
    }
  );

  assert.equal(result.ok, true);
  assert.equal(result.value, 'delivered');
  assert.equal(result.attempts, 3);
  assert.deepEqual(delays, [100, 200]);
});

test('retryWithBackoff stops immediately on non-retryable 4xx errors', async () => {
  let calls = 0;
  const result = await retryWithBackoff(
    async () => {
      calls += 1;
      const err = new Error('bad phone number');
      err.status = 400;
      throw err;
    },
    { maxAttempts: 3, sleepFn: async () => {} }
  );

  assert.equal(result.ok, false);
  assert.equal(calls, 1);
  assert.equal(result.attempts, 1);
});

test('retryWithBackoff retries HTTP 429 rate limits up to maxAttempts', async () => {
  let calls = 0;
  const result = await retryWithBackoff(
    async () => {
      calls += 1;
      const err = new Error('rate limited');
      err.status = 429;
      throw err;
    },
    { maxAttempts: 3, baseDelayMs: 50, sleepFn: async () => {} }
  );

  assert.equal(result.ok, false);
  assert.equal(calls, 3);
  assert.equal(result.attempts, 3);
});
