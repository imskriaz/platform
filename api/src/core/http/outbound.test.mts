import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OutboundBulkheadError,
  OutboundCircuitOpenError,
  OutboundHttpClient,
  OutboundTimeoutError,
  OutboundUnresponsiveError,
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

test('body consumption retains admission until completion and permits recovery', async () => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const client = new OutboundHttpClient({ maxConcurrent: 1, fetchImpl: async () => new Response('complete') });
  const request = client.requestBody('https://dependency.invalid', {}, async (response) => {
    entered(); await gate; return response.text();
  });
  try {
    await started;
    assert.equal(client.snapshot().active, 1);
    await assert.rejects(client.request('https://dependency.invalid'), OutboundBulkheadError);
  } finally { release(); }
  assert.equal(await request, 'complete');
  assert.equal(client.snapshot().active, 0);
  assert.equal((await client.request('https://dependency.invalid')).status, 200);
});

test('invalid or partial bodies fail once without transport replay', async () => {
  let attempts = 0;
  const client = new OutboundHttpClient({ fetchImpl: async () => {
    attempts += 1;
    return new Response(new ReadableStream({ start(controller) {
      controller.enqueue(new Uint8Array([1])); controller.error(new Error('partial body'));
    } }));
  } });
  await assert.rejects(client.requestBody('https://dependency.invalid', {}, (response) => response.arrayBuffer()), /partial body/u);
  assert.equal(attempts, 1);
  assert.equal(client.snapshot().active, 0);
  const malformed = new OutboundHttpClient({ fetchImpl: async () => { attempts += 1; return new Response('{'); } });
  await assert.rejects(malformed.requestBody('https://dependency.invalid', {}, (response) => response.json()), SyntaxError);
  assert.equal(attempts, 2);
});

test('the deadline includes responsive body cancellation', async () => {
  let cancelled = 0;
  const client = new OutboundHttpClient({ timeoutMs: 50, maxRetries: 0,
    fetchImpl: async () => new Response(new ReadableStream({ cancel() { cancelled += 1; } })),
  });
  await assert.rejects(client.requestBody('https://dependency.invalid', {}, async (response, signal) => {
    const reader = response.body!.getReader();
    const abort = () => { void reader.cancel(); };
    signal.addEventListener('abort', abort, { once: true });
    try { await reader.read(); signal.throwIfAborted(); return 'unexpected'; }
    finally { signal.removeEventListener('abort', abort); reader.releaseLock(); }
  }), OutboundTimeoutError);
  assert.equal(cancelled, 1);
  assert.equal(client.snapshot().active, 0);
  assert.equal(client.snapshot().unresponsive, false);
});

test('unresponsive fetch retains physical admission, rejects new work and drains late responses', async () => {
  let release!: (response: Response) => void;
  let reports = 0;
  let consumed = 0;
  let cancelled = 0;
  const client = new OutboundHttpClient({ timeoutMs: 50, settlementGraceMs: 50, maxConcurrent: 1,
    onUnresponsive: () => { reports += 1; },
    fetchImpl: async () => new Promise<Response>((resolve) => { release = resolve; }),
  });
  const pending = client.requestBody('https://dependency.invalid', {}, async () => { consumed += 1; return true; });
  try {
    await assert.rejects(pending, OutboundTimeoutError);
    assert.equal(client.snapshot().active, 1);
    assert.equal(client.snapshot().unresponsive, true);
    await assert.rejects(client.request('https://dependency.invalid'), OutboundUnresponsiveError);
    assert.equal(reports, 1);
  } finally {
    release(new Response(new ReadableStream({ cancel() { cancelled += 1; } })));
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  assert.equal(consumed, 0);
  assert.equal(cancelled, 1);
  assert.equal(client.snapshot().active, 0);
  await assert.rejects(client.request('https://dependency.invalid'), OutboundUnresponsiveError);
});

test('a stalled cancellation keeps its body lease after the public timeout', async () => {
  let finishCancellation!: () => void;
  const cancellation = new Promise<void>((resolve) => { finishCancellation = resolve; });
  let reports = 0;
  const client = new OutboundHttpClient({ timeoutMs: 50, settlementGraceMs: 50,
    onUnresponsive: () => { reports += 1; },
    fetchImpl: async () => new Response(new ReadableStream({ cancel: () => cancellation })),
  });
  const pending = client.requestBody('https://dependency.invalid', {}, async (response, signal) => {
    const reader = response.body!.getReader();
    let cleanup: Promise<void> | undefined;
    const abort = () => { cleanup = reader.cancel(); };
    signal.addEventListener('abort', abort, { once: true });
    try { await reader.read(); signal.throwIfAborted(); return true; }
    finally {
      signal.removeEventListener('abort', abort);
      if (cleanup) await cleanup;
      reader.releaseLock();
    }
  });
  try {
    await assert.rejects(pending, OutboundTimeoutError);
    assert.equal(reports, 1);
    assert.equal(client.snapshot().active, 1);
  } finally {
    finishCancellation();
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  assert.equal(client.snapshot().active, 0);
});

test('half-open recovery remains exclusive throughout body consumption', async () => {
  let now = 0;
  let recovering = false;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const client = new OutboundHttpClient({ failureThreshold: 1, maxRetries: 0, cooldownMs: 100, now: () => now,
    fetchImpl: async () => new Response('body', { status: recovering ? 200 : 503 }),
  });
  await client.request('https://dependency.invalid');
  now = 100; recovering = true;
  const probe = client.requestBody('https://dependency.invalid', {}, async (response) => {
    entered(); await gate; return response.text();
  });
  try {
    await started;
    assert.equal(client.snapshot().circuit, 'half-open');
    await assert.rejects(client.request('https://dependency.invalid'), OutboundCircuitOpenError);
  } finally { release(); }
  assert.equal(await probe, 'body');
  assert.equal(client.snapshot().circuit, 'closed');
});

test('injected retry work that ignores cancellation retains admission until settlement', async () => {
  const controller = new AbortController();
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => { finish = resolve; });
  let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  let attempts = 0;
  const client = new OutboundHttpClient({ settlementGraceMs: 50, onUnresponsive: () => {},
    fetchImpl: async () => { attempts += 1; return new Response(null, { status: 503 }); },
    sleep: async () => { entered(); await gate; },
  });
  const pending = client.request('https://dependency.invalid', { signal: controller.signal });
  try {
    await started; controller.abort(new Error('caller stopped'));
    await assert.rejects(pending, /caller stopped/u);
    assert.equal(client.snapshot().active, 1);
  } finally { finish(); await new Promise<void>((resolve) => setImmediate(resolve)); }
  assert.equal(attempts, 1);
  assert.equal(client.snapshot().active, 0);
});

test('an older successful body cannot close a running probe and failed probes renew cooldown', async () => {
  let now = 0;
  let requests = 0;
  let releaseOlder!: () => void;
  const olderGate = new Promise<void>((resolve) => { releaseOlder = resolve; });
  let releaseProbe!: () => void;
  const probeGate = new Promise<void>((resolve) => { releaseProbe = resolve; });
  let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const client = new OutboundHttpClient({ failureThreshold: 1, maxRetries: 0, cooldownMs: 100, now: () => now,
    fetchImpl: async () => { requests += 1; return new Response('body', { status: requests === 2 ? 503 : 200 }); },
  });
  const older = client.requestBody('https://dependency.invalid', {}, async (response) => {
    await olderGate; return response.text();
  });
  let probe: Promise<string> | undefined;
  try {
    await client.request('https://dependency.invalid');
    now = 100;
    probe = client.requestBody('https://dependency.invalid', {}, async () => {
      entered(); await probeGate; throw new Error('probe body failed');
    });
    await started;
    releaseOlder(); await older;
    assert.equal(client.snapshot().circuit, 'half-open');
    assert.equal(client.snapshot().consecutiveFailures, 1);
    await assert.rejects(client.request('https://dependency.invalid'), OutboundCircuitOpenError);
    const rejected = assert.rejects(probe, /probe body failed/u);
    releaseProbe(); await rejected;
    assert.equal(client.snapshot().circuit, 'open');
    assert.equal(client.snapshot().openedAtMs, 100);
    await assert.rejects(client.request('https://dependency.invalid'), OutboundCircuitOpenError);
    now = 200;
    assert.equal((await client.request('https://dependency.invalid')).status, 200);
    assert.equal(client.snapshot().circuit, 'closed');
  } finally {
    releaseOlder(); releaseProbe();
    await Promise.allSettled([older, ...(probe ? [probe] : [])]);
  }
});

test('invalid resource configuration and pre-aborted callers never start transport work', async () => {
  for (const options of [{ timeoutMs: NaN }, { timeoutMs: 49 }, { maxRetries: 1.5 }, { maxConcurrent: 0 },
    { failureThreshold: 101 }, { cooldownMs: Infinity }, { settlementGraceMs: 5_001 }]) {
    assert.throws(() => new OutboundHttpClient(options), TypeError);
  }
  let attempts = 0;
  const client = new OutboundHttpClient({ fetchImpl: async () => { attempts += 1; return new Response(null); } });
  await assert.rejects(client.request('https://dependency.invalid', { signal: AbortSignal.abort(new Error('cancelled')) }), /cancelled/u);
  assert.equal(attempts, 0);
  assert.equal(client.snapshot().active, 0);
});

test('native retry backoff cancels its timer and returns physical admission', async () => {
  let attempts = 0;
  const client = new OutboundHttpClient({ timeoutMs: 50, maxRetries: 1,
    fetchImpl: async () => { attempts += 1; return new Response(null, { status: 503 }); },
  });
  await assert.rejects(client.request('https://dependency.invalid'), OutboundTimeoutError);
  assert.equal(attempts, 1);
  assert.equal(client.snapshot().active, 0);
  assert.equal(client.snapshot().unresponsive, false);
});

test('backoff consuming the remaining budget cannot retry when its timer fires early', async () => {
  let now = 0; let attempts = 0; let cancelled = 0;
  const delays: number[] = [];
  const client = new OutboundHttpClient({ timeoutMs: 50, maxRetries: 1, now: () => now,
    sleep: async (delay) => { delays.push(delay); now += delay - 1; },
    fetchImpl: async () => { attempts += 1; return new Response(new ReadableStream({ cancel: () => { cancelled += 1; } }), { status: 503 }); },
  });
  await assert.rejects(client.request('https://dependency.invalid'), OutboundTimeoutError);
  assert.deepEqual(delays, [50]); assert.equal(attempts, 1); assert.equal(cancelled, 1);
  assert.equal(client.snapshot().active, 0); assert.equal(client.snapshot().unresponsive, false);
});

test('elapsed deadlines reject late transport and body success without waiting for timer dispatch', async () => {
  for (const phase of ['transport', 'body'] as const) {
    let now = 0; let cancelled = 0;
    const client = new OutboundHttpClient({ timeoutMs: 50, now: () => now,
      fetchImpl: async () => {
        if (phase === 'transport') now = 50;
        return new Response(new ReadableStream({ cancel: () => { cancelled += 1; } }));
      },
    });
    await assert.rejects(client.requestBody('https://dependency.invalid', {}, async () => { now = 50; return 'late'; }), OutboundTimeoutError);
    assert.equal(cancelled, 1); assert.equal(client.snapshot().active, 0);
    now = 0;
    assert.equal((await client.request('https://dependency.invalid').catch((error) => error)) instanceof OutboundTimeoutError, phase === 'transport');
  }
});

test('caller cancellation remains the owning error throughout cleanup grace', async () => {
  const caller = new AbortController();
  let finish!: (response: Response) => void;
  const client = new OutboundHttpClient({ timeoutMs: 50, settlementGraceMs: 100, onUnresponsive: () => {},
    fetchImpl: async () => new Promise<Response>((resolve) => { finish = resolve; }),
  });
  const pending = client.request('https://dependency.invalid', { signal: caller.signal });
  const reason = new Error('caller cancelled');
  try {
    caller.abort(reason);
    await assert.rejects(pending, (error) => error === reason);
    assert.equal(client.snapshot().active, 1);
    assert.equal(client.snapshot().unresponsive, true);
  } finally {
    finish(new Response(null));
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  assert.equal(client.snapshot().active, 0);
});

test('a nested owner waits for physical settlement even after HTTP cleanup grace fails', async () => {
  let finish!: (response: Response) => void;
  let reports = 0;
  let consumed = 0;
  let publiclySettled = false;
  let report!: () => void;
  const failedCleanup = new Promise<void>((resolve) => { report = resolve; });
  const client = new OutboundHttpClient({ timeoutMs: 50, settlementGraceMs: 50,
    onUnresponsive: () => { reports += 1; report(); },
    fetchImpl: async () => new Promise<Response>((resolve) => { finish = resolve; }),
  });
  const pending = client.requestBody('https://dependency.invalid', {}, async () => { consumed += 1; return true; }, { waitForSettlement: true });
  const observed = pending.then(() => { publiclySettled = true; }, () => { publiclySettled = true; });
  try {
    await failedCleanup;
    assert.equal(publiclySettled, false);
    assert.equal(client.snapshot().active, 1);
    assert.equal(reports, 1);
    await assert.rejects(client.request('https://dependency.invalid'), OutboundUnresponsiveError);
  } finally { finish(new Response(null)); }
  await assert.rejects(pending, OutboundTimeoutError); await observed;
  assert.equal(client.snapshot().active, 0);
  assert.equal(consumed, 0);
});
