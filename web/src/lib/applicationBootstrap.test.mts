import assert from 'node:assert/strict';
import test from 'node:test';
import { dehydrate, MutationObserver, onlineManager } from '@tanstack/react-query';
import { ApiError } from '@platform/api-client/transport';
import { queryKeys, type AdminEnvironment, type ApiInfo } from '@platform/api-client';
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

test('tenant or actor changes discard all cached authorities and reject late reads before one document reload', async () => {
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let reloads = 0;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { reload: () => { reloads++; } } } });
  const site = { network_id: '7', site_id: '11', url: 'https://example.test', route_url: 'https://example.test', address_type: 'primary', status: 'public' } as ApiInfo;
  const user = { id: '31', email: 'admin@example.test', display_name: 'Admin', platform_admin: true, network_role: 'network_admin', network_member: true };
  const environment = { user, network_id: '7', site_id: '11', platform_admin: false, network_admin: false, site_admin: true, platform_site: false, multisite: true } as AdminEnvironment;
  const transitions: Array<{ key: readonly string[]; initial: unknown; next: unknown }> = [
    { key: queryKeys.info, initial: site, next: { ...site, site_id: '12' } },
    { key: queryKeys.info, initial: site, next: { ...site, network_id: '8' } },
    { key: queryKeys.info, initial: site, next: { ...site, route_url: 'https://example.test/child' } },
    { key: queryKeys.info, initial: site, next: { ...site, status: 'private' } },
    { key: queryKeys.session, initial: { authenticated: true, user }, next: { authenticated: false } },
    { key: queryKeys.session, initial: { authenticated: true, user }, next: { authenticated: true, user: { ...user, id: '32' } } },
    { key: queryKeys.session, initial: { authenticated: false }, next: { authenticated: true, user } },
    { key: queryKeys.session, initial: { authenticated: true, user }, next: { authenticated: true, user: { ...user, platform_admin: false } } },
    { key: queryKeys.session, initial: { authenticated: true, user }, next: { authenticated: true, user: { ...user, network_role: 'member' } } },
    { key: queryKeys.session, initial: { authenticated: true, user }, next: { authenticated: true, user: { ...user, network_member: false } } },
    { key: queryKeys.adminEnvironment, initial: environment, next: { ...environment, site_admin: false } },
  ];
  try {
    for (const [index, transition] of transitions.entries()) {
      const seed = createApplicationQueryClient(); seed.setQueryData(transition.key, transition.initial);
      seed.setQueryData(['extension', 'private-record'], { secret: 'Owned actor data' });
      const client = createApplicationQueryClient(dehydrate(seed)); seed.clear();
      let deliver!: (value: string) => void; let entered!: () => void;
      const started = new Promise<void>((resolve) => { entered = resolve; });
      const response = new Promise<string>((resolve) => { deliver = resolve; });
      const pending = client.fetchQuery({ queryKey: ['private', 'pending'], queryFn: async ({ signal }) => {
        assert.equal(signal.aborted, false); entered(); return response;
      } });
      const cancelled = assert.rejects(pending);
      try {
        await started;
        await client.fetchQuery({ queryKey: transition.key, staleTime: 0, queryFn: async () => transition.next });
        assert.equal(reloads, index + 1);
        assert.equal(client.getQueryCache().getAll().length, 0);
        deliver('Late previous scope data'); await cancelled;
        await new Promise<void>((resolve) => setImmediate(resolve));
        client.setQueryData(['private', 'late-callback'], { secret: 'Old mutation callback' });
        assert.equal(client.getQueryCache().getAll().length, 0);
        assert.equal(reloads, index + 1, 'Only one reload may own the scope change.');
      } finally { deliver('Cleanup'); client.clear(); }
    }
  } finally {
    if (windowDescriptor) Object.defineProperty(globalThis, 'window', windowDescriptor);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('local sign-in clears prior data while its authorization callback retains ownership of the browser handoff', async () => {
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let reloads = 0, handoffs = 0;
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { reload: () => { reloads++; } } } });
  const client = createApplicationQueryClient();
  client.setQueryData(queryKeys.session, { authenticated: false });
  client.setQueryData(['private', 'old-actor'], 'Old data');
  const signedIn = { authenticated: true, user: { id: '31', email: 'member@example.test', display_name: 'Member', platform_admin: false, network_member: true } };
  const observer = new MutationObserver(client, { mutationFn: async () => signedIn, onSuccess: (session) => {
    client.setQueryData(queryKeys.session, session);
    handoffs++;
  } });
  try {
    await observer.mutate(undefined);
    assert.equal(handoffs, 1);
    assert.equal(reloads, 0);
    assert.equal(client.getQueryCache().getAll().length, 0);
  } finally {
    observer.reset(); client.clear();
    if (windowDescriptor) Object.defineProperty(globalThis, 'window', windowDescriptor);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('same-tenant and same-actor metadata refreshes retain owned cache without reloading', () => {
  const client = createApplicationQueryClient();
  const site = { network_id: '7', site_id: '11', url: 'https://example.test', route_url: 'https://example.test', address_type: 'primary', status: 'public' } as ApiInfo;
  const user = { id: '31', email: 'member@example.test', platform_admin: false, network_member: true };
  try {
    client.setQueryData(queryKeys.info, site);
    client.setQueryData(queryKeys.session, { authenticated: true, user: { ...user, display_name: 'Before' } });
    client.setQueryData(['extension', 'private-record'], { secret: 'Owned actor data' });
    client.setQueryData(queryKeys.info, { ...site, site_name: 'Renamed' });
    client.setQueryData(queryKeys.session, { authenticated: true, user: { ...user, display_name: 'After' } });
    assert.deepEqual(client.getQueryData(['extension', 'private-record']), { secret: 'Owned actor data' });
    assert.equal(client.getQueryCache().getAll().length, 3);
  } finally { client.clear(); }
});
