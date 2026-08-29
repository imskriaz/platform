import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OutboundBulkheadError,
  OutboundCircuitOpenError,
  OutboundHttpClient,
  OutboundTimeoutError,
} from './outbound.ts';

test('retries only idempotent requests and drains retry responses', async () => {
  let attempts = 0;
  let cancelled = 0;
  const client = new OutboundHttpClient({
    maxRetries: 2,
    sleep: async () => {},
    fetchImpl: async () => {
      attempts += 1;
      if (attempts < 3) return new Response(new ReadableStream({ cancel: () => { cancelled += 1; } }), { status: 503 });
      return new Response('ok');
    },
  });
  assert.equal((await client.request('https://dependency.invalid')).status, 200);
  assert.equal(attempts, 3);
  assert.equal(cancelled, 2);

  attempts = 0;
  const unsafe = new OutboundHttpClient({ maxRetries: 2, fetchImpl: async () => { attempts += 1; return new Response(null, { status: 503 }); } });
  assert.equal((await unsafe.request('https://dependency.invalid', { method: 'POST' })).status, 503);
  assert.equal(attempts, 1);
});

test('enforces a fail-fast concurrency bulkhead', async () => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const client = new OutboundHttpClient({ maxConcurrent: 1, fetchImpl: async () => { await pending; return new Response('ok'); } });
  const first = client.request('https://dependency.invalid');
  await assert.rejects(client.request('https://dependency.invalid'), OutboundBulkheadError);
  assert.equal(client.snapshot().active, 1);
  release();
  await first;
  assert.equal(client.snapshot().active, 0);
});

test('opens the circuit and permits one recovery probe after cooldown', async () => {
  let now = 0;
  let fail = true;
  const client = new OutboundHttpClient({
    maxRetries: 0,
    failureThreshold: 2,
    cooldownMs: 100,
    now: () => now,
    fetchImpl: async () => fail ? new Response(null, { status: 503 }) : new Response('ok'),
  });
  await client.request('https://dependency.invalid');
  await client.request('https://dependency.invalid');
  await assert.rejects(client.request('https://dependency.invalid'), OutboundCircuitOpenError);
  now = 100;
  fail = false;
  assert.equal((await client.request('https://dependency.invalid')).status, 200);
  assert.equal(client.snapshot().circuit, 'closed');
});

test('converts its deadline abort into a stable timeout error', async () => {
  const client = new OutboundHttpClient({
    timeoutMs: 50,
    maxRetries: 0,
    fetchImpl: async (_url, init) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
    }),
  });
  await assert.rejects(client.request('https://dependency.invalid'), OutboundTimeoutError);
  assert.equal(client.snapshot().active, 0);
});

test('caller cancellation stops retry backoff and releases the bulkhead', async () => {
  const controller = new AbortController();
  let attempts = 0;
  const client = new OutboundHttpClient({
    fetchImpl: async () => {
      attempts += 1;
      controller.abort(new Error('caller stopped')); 
      return new Response(null, { status: 503 });
    },
    sleep: async () => { throw new Error('sleep should not run after cancellation'); },
  });
  await assert.rejects(client.request('https://dependency.invalid', { signal: controller.signal }), /caller stopped/u);
  assert.equal(attempts, 1);
  assert.equal(client.snapshot().active, 0);
});

test('keeps per-request overhead bounded under a local microbenchmark', async () => {
  const client = new OutboundHttpClient({ fetchImpl: async () => new Response(null, { status: 204 }) });
  const started = performance.now();
  for (let index = 0; index < 1_000; index += 1) await client.request('https://dependency.invalid');
  assert.ok(performance.now() - started < 2_000);
});
