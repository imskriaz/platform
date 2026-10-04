import assert from 'node:assert/strict';
import test from 'node:test';
import { waitForReady } from './wait-for-ready.mjs';

test('polls through startup failures until readiness is reported', async () => {
  let attempts = 0;
  const body = await waitForReady({
    timeoutMs: 500,
    intervalMs: 1,
    fetchImpl: async () => {
      attempts += 1;
      if (attempts < 3) throw new Error('starting');
      return { ok: true, status: 200, json: async () => ({ status: 'ready' }) };
    },
  });
  assert.deepEqual(body, { status: 'ready' });
  assert.equal(attempts, 3);
});

test('fails with a bounded diagnostic when readiness never arrives', async () => {
  await assert.rejects(
    waitForReady({ timeoutMs: 10, intervalMs: 1, fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({ status: 'starting' }) }) }),
    /did not become ready within 10 ms/u,
  );
});
