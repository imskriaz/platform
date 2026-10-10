import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import test from 'node:test';
import { PluginContractRegistry, type PluginContractHandler } from './contracts.ts';

const identity = (key: string, dependencies: readonly { key: string; version: string }[] = []) => ({
  key,
  name: key,
  summary: 'Test Plugin',
  author: 'Platform Test Team',
  version: '1.0.0',
  hostApi: 1,
  allowedScopes: ['platform'] as const,
  dependencies,
});

test('resolves an owner-prefixed contract for an exact Plugin dependency', async () => {
  const registry = new PluginContractRegistry(
    [identity('provider'), identity('consumer', [{ key: 'provider', version: '1.0.0' }])],
    [{
      owner: 'provider',
      register(scope) {
        scope.register({
          id: 'provider.lookup',
          version: 2,
          handle: (input, context) => ({ input, consumer: context.pluginKey, aborted: context.signal.aborted }),
        });
      },
    }],
  );

  assert.equal(registry.has('provider.lookup', 2), true);
  assert.deepEqual(await registry.invoke('consumer', 'provider.lookup', 2, { id: '7' }), {
    input: { id: '7' },
    consumer: 'consumer',
    aborted: false,
  });
  assert.deepEqual(registry.definitions().map(({ id, version, owner }) => ({ id, version, owner })), [
    { id: 'provider.lookup', version: 2, owner: 'provider' },
  ]);
});

test('rejects undeclared consumers, duplicate contracts, and namespace escapes', async () => {
  const provider = identity('provider');
  const consumer = identity('consumer');
  assert.throws(() => new PluginContractRegistry([provider], [{
    owner: 'provider',
    register(scope) {
      scope.register({ id: 'other.lookup', version: 1, handle: () => undefined });
    },
  }]), /outside its owner namespace/u);

  const registry = new PluginContractRegistry([provider, consumer], [{
    owner: 'provider',
    register(scope) {
      scope.register({ id: 'provider.lookup', version: 1, handle: () => undefined });
      assert.throws(() => scope.register({ id: 'provider.lookup', version: 1, handle: () => undefined }), /more than once/u);
    },
  }]);
  await assert.rejects(registry.invoke('consumer', 'provider.lookup', 1, null), /exact dependency/u);
});

test('aborts a contract handler when the caller signal is cancelled', { timeout: 2000 }, async () => {
  let started!: () => void;
  const ready = new Promise<void>((resolve) => { started = resolve; });
  let childSignal: AbortSignal | undefined;
  const registry = new PluginContractRegistry([identity('provider')], [{
    owner: 'provider',
    register(scope) {
      scope.register({
        id: 'provider.slow',
        version: 1,
        handle: (_input, context) => new Promise((resolve) => {
          childSignal = context.signal;
          context.signal.addEventListener('abort', () => resolve('cancelled'), { once: true });
          started();
        }),
      });
    },
  }], 1000);
  const controller = new AbortController();
  const pending = registry.invoke('provider', 'provider.slow', 1, null, { signal: controller.signal });
  const rejected = assert.rejects(pending, { name: 'AbortError' });
  await ready;
  controller.abort();
  await rejected;
  assert.equal(childSignal?.aborted, true);
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
});

function cancellableRegistry(handle: PluginContractHandler, timeout = 1000) {
  return new PluginContractRegistry([identity('provider')], [{ owner: 'provider', register(scope) {
    scope.register({ id: 'provider.lookup', version: 1, handle });
  } }], timeout);
}

test('pre-abort and cancellation before handler scheduling refuse handler effects', async () => {
  let effects = 0;
  const registry = cancellableRegistry(() => { effects += 1; });
  const reason = new DOMException('Cancelled', 'AbortError');
  await assert.rejects(registry.invoke('provider', 'provider.lookup', 1, {}, { signal: AbortSignal.abort(reason) }), (error) => error === reason);
  const controller = new AbortController();
  const pending = registry.invoke('provider', 'provider.lookup', 1, {}, { signal: controller.signal });
  controller.abort(reason);
  await assert.rejects(pending, (error) => error === reason);
  assert.equal(effects, 0);
});

test('caller abort settles an uncooperative handler without waiting for its deadline and observes late rejection', { timeout: 2000 }, async () => {
  let started!: () => void;
  let failLate!: (error: Error) => void;
  let childSignal: AbortSignal | undefined;
  const ready = new Promise<void>((resolve) => { started = resolve; });
  const registry = cancellableRegistry((_input, context) => {
    childSignal = context.signal;
    started();
    return new Promise((_resolve, reject) => { failLate = reject; });
  }, 60000);
  const controller = new AbortController();
  const pending = registry.invoke('provider', 'provider.lookup', 1, {}, { signal: controller.signal });
  const rejected = assert.rejects(pending, { name: 'AbortError' });
  await ready;
  controller.abort();
  await rejected;
  assert.equal(childSignal?.aborted, true);
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  failLate(new Error('late failure'));
  await new Promise((resolve) => setImmediate(resolve));
});

test('success, thrown failure and timeout dispose call listeners and abort their child lifetime', async () => {
  const controller = new AbortController();
  for (const mode of ['success', 'throw', 'timeout']) {
    let childSignal: AbortSignal | undefined;
    const registry = cancellableRegistry((_input, context) => {
      childSignal = context.signal;
      if (mode === 'throw') throw new Error('handler failed');
      return mode === 'timeout' ? new Promise(() => {}) : 'ok';
    }, 10);
    const pending = registry.invoke('provider', 'provider.lookup', 1, {}, { signal: controller.signal });
    if (mode === 'success') assert.equal(await pending, 'ok');
    else await assert.rejects(pending, mode === 'timeout' ? /execution time limit/u : /handler failed/u);
    assert.equal(childSignal?.aborted, true);
    assert.equal(getEventListeners(childSignal!, 'abort').length, 0);
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  }
  assert.equal(controller.signal.aborted, false);
});

test('reusing a caller signal across calls leaves no listeners and preserves independent call lifetime', async () => {
  const controller = new AbortController();
  const signals: AbortSignal[] = [];
  const registry = cancellableRegistry((_input, context) => { signals.push(context.signal); return 'ok'; });
  for (let index = 0; index < 24; index++) {
    assert.equal(await registry.invoke('provider', 'provider.lookup', 1, {}, { signal: controller.signal }), 'ok');
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  }
  assert.equal(new Set(signals).size, 24);
  assert.ok(signals.every((signal) => signal.aborted));
  assert.equal(controller.signal.aborted, false);
});

test('settling one concurrent call does not cancel another call sharing its caller signal', { timeout: 2000 }, async () => {
  const controller = new AbortController();
  let started!: () => void;
  const ready = new Promise<void>((resolve) => { started = resolve; });
  const slowSignals: AbortSignal[] = [];
  const registry = cancellableRegistry((input, context) => {
    if (input === 'fast') return 'ok';
    slowSignals.push(context.signal);
    started();
    return new Promise(() => {});
  }, 60000);
  const slow = registry.invoke('provider', 'provider.lookup', 1, 'slow', { signal: controller.signal });
  const rejected = assert.rejects(slow, { name: 'AbortError' });
  await ready;
  assert.equal(await registry.invoke('provider', 'provider.lookup', 1, 'fast', { signal: controller.signal }), 'ok');
  assert.equal(slowSignals[0].aborted, false);
  assert.equal(controller.signal.aborted, false);
  controller.abort();
  await rejected;
  assert.equal(slowSignals[0].aborted, true);
  assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
});
