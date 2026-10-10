import assert from 'node:assert/strict';
import test from 'node:test';
import { dehydrate, MutationObserver, onlineManager } from '@tanstack/react-query';
import { ApiError } from '@platform/api-client/transport';
import { createApplicationQueryClient } from './applicationBootstrap.ts';

async function bounded<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Mutation did not settle promptly.')), 500);
    })]);
  } finally { clearTimeout(timer); }
}

test('offline application mutation fails promptly, retains input and requires explicit retry after reconnect', async () => {
  const online = onlineManager.isOnline();
  const client = createApplicationQueryClient();
  const calls: Array<{ name: string }> = [];
  const input = { name: 'Draft category' };
  const offline = new ApiError(0, 'network_unavailable', 'Try again.');
  const observer = new MutationObserver<{ id: string }, ApiError, typeof input>(client, {
    mutationFn: async (variables) => {
      calls.push(variables);
      if (!onlineManager.isOnline()) throw offline;
      return { id: '22' };
    },
  });
  const states: Array<{ status: string; paused: boolean }> = [];
  const unsubscribe = observer.subscribe((result) => states.push({ status: result.status, paused: result.isPaused }));
  client.mount();
  try {
    onlineManager.setOnline(false);
    await assert.rejects(() => bounded(observer.mutate(input)), (error: unknown) => error === offline);
    assert.equal(calls.length, 1);
    assert.equal(observer.getCurrentResult().status, 'error');
    assert.equal(observer.getCurrentResult().isPaused, false);
    assert.equal(observer.getCurrentResult().variables, input);
    assert.ok(states.every((state) => !state.paused));
    assert.deepEqual(dehydrate(client).mutations, []);
    onlineManager.setOnline(true);
    await client.resumePausedMutations();
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(calls.length, 1);
    assert.equal(observer.getCurrentResult().status, 'error');
    assert.deepEqual(await bounded(observer.mutate(input)), { id: '22' });
    assert.equal(calls.length, 2);
    assert.equal(calls[0], calls[1]);
    assert.equal(observer.getCurrentResult().status, 'success');
  } finally {
    unsubscribe(); observer.reset(); client.unmount(); client.clear(); onlineManager.setOnline(online);
  }
});

test('application hydration preserves cached reads and isolates failed writes across callers and restarts', async () => {
  const online = onlineManager.isOnline();
  const seed = createApplicationQueryClient();
  seed.setQueryData(['site', '7'], { title: 'Owned Site' });
  const state = dehydrate(seed);
  const clients = [createApplicationQueryClient(state), createApplicationQueryClient(state)];
  const calls = [0, 0];
  const observers = clients.map((client, index) => new MutationObserver<string, Error, string>(client, {
    mutationFn: async (input) => { calls[index]++; throw new Error(input); },
  }));
  const subscriptions = observers.map((observer) => observer.subscribe(() => {}));
  clients.forEach((client) => client.mount());
  try {
    onlineManager.setOnline(false);
    for (const [index, observer] of observers.entries()) {
      await assert.rejects(() => bounded(observer.mutate(`caller-${index}`)), new RegExp(`caller-${index}`, 'u'));
      assert.deepEqual(clients[index].getQueryData(['site', '7']), { title: 'Owned Site' });
      assert.equal(observer.getCurrentResult().isPaused, false);
    }
    clients[0].setQueryData(['site', '7'], { title: 'Updated Site' });
    assert.deepEqual(clients[1].getQueryData(['site', '7']), { title: 'Owned Site' });
    const restored = createApplicationQueryClient(dehydrate(clients[0]));
    try {
      assert.deepEqual(restored.getQueryData(['site', '7']), { title: 'Updated Site' });
      assert.equal(restored.getMutationCache().getAll().length, 0);
      onlineManager.setOnline(true);
      await Promise.all([...clients, restored].map((client) => client.resumePausedMutations()));
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.deepEqual(calls, [1, 1]);
    } finally { restored.clear(); }
  } finally {
    subscriptions.forEach((unsubscribe) => unsubscribe()); observers.forEach((observer) => observer.reset());
    clients.forEach((client) => { client.unmount(); client.clear(); }); seed.clear(); onlineManager.setOnline(online);
    assert.ok(clients.every((client) => client.getMutationCache().getAll().length === 0));
  }
});

test('stale, denied, cancelled and dependency failures settle once without background retries or coupling concurrent writes', async () => {
  const client = createApplicationQueryClient();
  const errors = [new ApiError(409, 'conflict', 'Reload.'), new ApiError(403, 'capability_required', 'Denied.'),
    new ApiError(0, 'request_cancelled', 'Cancelled.'), new ApiError(503, 'unavailable', 'Try again.')];
  const calls = [0, 0, 0, 0];
  const observers = errors.map((error, index) => new MutationObserver<void, ApiError, undefined>(client, {
    mutationFn: async () => { calls[index]++; throw error; },
  }));
  try {
    await Promise.all(observers.map((observer, index) => assert.rejects(() => bounded(observer.mutate(undefined)),
      (error: unknown) => error === errors[index])));
    assert.deepEqual(calls, [1, 1, 1, 1]);
    assert.ok(observers.every((observer) => observer.getCurrentResult().status === 'error' && !observer.getCurrentResult().isPaused));
    await client.resumePausedMutations();
    assert.deepEqual(calls, [1, 1, 1, 1]);
  } finally { observers.forEach((observer) => observer.reset()); client.clear(); }
});
