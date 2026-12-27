const test = require('node:test');
const assert = require('node:assert/strict');
const { claimIdempotencyKey, markIdempotencyDone } = require('../src/utils/idempotency');
const { tokensMatch } = require('../src/handlers/acknowledgeSos');

function createMockDb() {
  const store = new Map();
  return {
    store,
    collection: (name) => ({
      doc: (id) => {
        const path = `${name}/${id}`;
        return {
          path,
          set: async (data, opts) => {
            const prev = opts?.merge ? store.get(path) || {} : {};
            store.set(path, { ...prev, ...data });
          },
          delete: async () => store.delete(path),
        };
      },
    }),
    runTransaction: async (fn) => {
      const tx = {
        get: async (ref) => ({
          exists: store.has(ref.path),
          data: () => store.get(ref.path),
        }),
        set: (ref, data) => {
          store.set(ref.path, data);
        },
      };
      return fn(tx);
    },
  };
}

const mockAdmin = {
  firestore: { FieldValue: { serverTimestamp: () => 'SERVER_TS' } },
};

test('claimIdempotencyKey prevents duplicate alert dispatch on retry', async () => {
  const db = createMockDb();
  const first = await claimIdempotencyKey(db, mockAdmin, 'sos_created:evt_123', { step: 1 });
  const second = await claimIdempotencyKey(db, mockAdmin, 'sos_created:evt_123', { step: 1 });

  assert.equal(first.claimed, true);
  assert.equal(second.claimed, false);

  await markIdempotencyDone(first.ref, mockAdmin, { sent: 1 });
  assert.equal(db.store.get('idempotency_keys/sos_created:evt_123').status, 'completed');
});

test('tokensMatch validates acknowledgement tokens safely', () => {
  assert.equal(tokensMatch('secret_abc_123', 'secret_abc_123'), true);
  assert.equal(tokensMatch('secret_abc_123', 'secret_abc_124'), false);
  assert.equal(tokensMatch('secret_abc_123', 'short'), false);
  assert.equal(tokensMatch('', ''), false);
});
