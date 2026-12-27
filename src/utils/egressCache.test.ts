import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TtlCache,
  canAttemptAfterBackoff,
  createBackoffState,
  dedupeInFlight,
  recordBackoffFailure,
  recordBackoffSuccess,
} from './egressCache';

test('TtlCache returns cached data before expiry and drops it on invalidation', () => {
  const cache = new TtlCache<string>(5_000);
  cache.set('questions:all', 'batch-1');
  assert.equal(cache.get('questions:all'), 'batch-1');

  cache.invalidatePrefix('questions:');
  assert.equal(cache.get('questions:all'), undefined);
});

test('dedupeInFlight collapses concurrent identical requests into 1 execution', async () => {
  let calls = 0;
  const run = () =>
    dedupeInFlight('supabase:questions:all', async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return ['q1', 'q2'];
    });

  const [a, b, c] = await Promise.all([run(), run(), run()]);
  assert.equal(calls, 1);
  assert.deepEqual(a, ['q1', 'q2']);
  assert.deepEqual(b, ['q1', 'q2']);
  assert.deepEqual(c, ['q1', 'q2']);
});

test('exponential backoff scales retry delay and resets on success', () => {
  const state = createBackoffState();
  assert.equal(canAttemptAfterBackoff(state), true);

  const d1 = recordBackoffFailure(state, 5_000, 60_000);
  const d2 = recordBackoffFailure(state, 5_000, 60_000);
  const d3 = recordBackoffFailure(state, 5_000, 60_000);
  assert.equal(d1, 5_000);
  assert.equal(d2, 10_000);
  assert.equal(d3, 20_000);
  assert.equal(canAttemptAfterBackoff(state), false);

  recordBackoffSuccess(state);
  assert.equal(canAttemptAfterBackoff(state), true);
  assert.equal(state.failures, 0);
});
