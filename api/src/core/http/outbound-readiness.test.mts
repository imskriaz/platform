import assert from 'node:assert/strict';
import test from 'node:test';
import { OutboundHttpClient, OutboundTimeoutError, OutboundUnresponsiveError } from './outbound.ts';
import { applicationReady } from '../platform/readiness.ts';
import { registerRuntimeFailureHandler, runtimeFailed, type RuntimeFailureCode } from '../platform/runtime-failure.ts';

test('an unresponsive outbound dependency fails readiness once and cannot resume after late settlement', async () => {
  assert.equal(runtimeFailed(), false);
  const failures: RuntimeFailureCode[] = [];
  const unregister = registerRuntimeFailureHandler((code) => { failures.push(code); });
  let finish!: (response: Response) => void;
  const client = new OutboundHttpClient({ timeoutMs: 50, settlementGraceMs: 50,
    fetchImpl: async () => new Promise<Response>((resolve) => { finish = resolve; }),
  });
  const request = client.request('https://dependency.invalid');
  try {
    await assert.rejects(request, OutboundTimeoutError);
    assert.equal(runtimeFailed(), true);
    assert.deepEqual(failures, ['outbound_request_unresponsive']);
    assert.equal(await applicationReady({ query: async () => { throw new Error('Failed runtime must not query the database'); } }), false);
    assert.equal(client.snapshot().active, 1);
    await assert.rejects(client.request('https://dependency.invalid'), OutboundUnresponsiveError);
    assert.deepEqual(failures, ['outbound_request_unresponsive']);
  } finally {
    finish(new Response(null));
    await new Promise<void>((resolve) => setImmediate(resolve));
    unregister();
  }
  assert.equal(client.snapshot().active, 0);
  assert.equal(runtimeFailed(), true);
  const lateFailures: RuntimeFailureCode[] = [];
  const unregisterLate = registerRuntimeFailureHandler((code) => { lateFailures.push(code); });
  try { assert.deepEqual(lateFailures, ['outbound_request_unresponsive']); }
  finally { unregisterLate(); }
});
