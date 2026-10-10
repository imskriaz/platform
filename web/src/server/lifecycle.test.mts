import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { createRuntimeLifecycle, installRuntimeShutdownSignals } from './lifecycle.ts';

test('startup failure disposes all partially acquired resources in reverse order even when a close fails', async () => {
  const closed: string[] = [];
  const lifecycle = createRuntimeLifecycle({ initialize: async () => { throw new Error('startup failed'); }, timeoutMs: 1000, onTimeout: () => {},
    dispose: [() => { closed.push('database'); }, () => { closed.push('plugins'); throw new Error('provider close failed'); }, () => { closed.push('listener'); }] });
  await assert.rejects(lifecycle.start(), (error: unknown) => error instanceof AggregateError
    && error.errors[0].message === 'startup failed'
    && error.cause === error.errors[1]
    && error.errors[1] instanceof AggregateError
    && error.errors[1].errors[0].message === 'provider close failed');
  assert.deepEqual(closed, ['listener', 'plugins', 'database']);
  await assert.rejects(lifecycle.close());
  assert.deepEqual(closed, ['listener', 'plugins', 'database']);
});

test('shutdown during initialization cancels new work and waits for owned startup work before disposal', async () => {
  const init = Promise.withResolvers<void>();
  const entered = Promise.withResolvers<AbortSignal>();
  let ready = false; let disposed = 0;
  const lifecycle = createRuntimeLifecycle({ initialize: async (signal) => { entered.resolve(signal); await init.promise; ready = true; return 'listener'; },
    dispose: [() => { assert.equal(ready, true); disposed += 1; }], timeoutMs: 1000, onTimeout: () => {} });
  const starting = lifecycle.start();
  assert.equal(lifecycle.start(), starting);
  const signal = await entered.promise;
  const stopping = lifecycle.close();
  assert.equal(lifecycle.close(), stopping);
  assert.equal(signal.aborted, true);
  assert.equal(disposed, 0);
  init.resolve();
  await assert.rejects(starting, /stopping/u);
  await stopping;
  assert.equal(disposed, 1);
});

test('a stuck disposer reaches a bounded shutdown deadline without claiming cleanup succeeded', async () => {
  const stuck = Promise.withResolvers<void>();
  let timedOut = 0;
  const lifecycle = createRuntimeLifecycle({ initialize: async () => 'listener', dispose: [() => stuck.promise],
    timeoutMs: 10, onTimeout: () => { timedOut += 1; } });
  await lifecycle.start();
  await assert.rejects(lifecycle.close(), /deadline/u);
  assert.equal(timedOut, 1);
  stuck.resolve();
  await assert.rejects(lifecycle.close(), /deadline/u);
  assert.equal(timedOut, 1);
});

test('repeated termination signals drain once, stay handled until settlement and remove their listeners', async () => {
  const signals = new EventEmitter();
  const drain = Promise.withResolvers<void>();
  let closes = 0; let failures = 0;
  const remove = installRuntimeShutdownSignals(() => { closes += 1; return drain.promise; }, () => { failures += 1; }, signals);
  signals.emit('SIGINT'); signals.emit('SIGTERM'); signals.emit('SIGINT');
  assert.equal(closes, 1);
  assert.equal(signals.listenerCount('SIGINT'), 1);
  drain.reject(new Error('shutdown failed'));
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(failures, 1);
  assert.equal(signals.listenerCount('SIGINT'), 0);
  assert.equal(signals.listenerCount('SIGTERM'), 0);
  remove();
});

test('close before startup prevents resource allocation', async () => {
  let initialized = false;
  const lifecycle = createRuntimeLifecycle({ initialize: async () => { initialized = true; }, dispose: [], timeoutMs: 1000, onTimeout: () => {} });
  await lifecycle.close();
  await assert.rejects(lifecycle.start(), /stopping/u);
  assert.equal(initialized, false);
});

test('a disposed runtime cannot advertise a successful restart of its closed listener', async () => {
  const lifecycle = createRuntimeLifecycle({ initialize: async () => 'listener', dispose: [], timeoutMs: 1000, onTimeout: () => {} });
  assert.equal(await lifecycle.start(), 'listener');
  await lifecycle.close();
  await assert.rejects(lifecycle.start(), /stopping/u);
});
