import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import Fastify from 'fastify';
import { io as connect, Manager } from 'socket.io-client';
import { liveConfiguration } from './configuration.ts';
import { attachLive, authorizeLive } from './live.ts';
import type { InternalLiveChange, LiveInvalidation } from '@platform/extensions/live-events';
import type { LiveContentTargetResolver } from '@platform/api';

type TestEmitter = { once(event: string, listener: (...args: unknown[]) => void): unknown;
  off(event: string, listener: (...args: unknown[]) => void): unknown };

test('live authorization binds the session to its resolved tenant even across an ABA remap', async () => {
  const request = new Request('http://example.test/community', { headers: { host: 'example.test' } });
  for (const [networkId, siteId] of [['1', '3'], ['9', '2'], ['', '']]) {
    let resolutions = 0;
    await assert.rejects(() => authorizeLive(request, async (value) => {
      if (new URL(value.url).pathname.endsWith('/info')) {
        resolutions += 1;
        return Response.json({ network_id: '1', site_id: '2' });
      }
      return Response.json({ authenticated: true, user: { id: '7' } }, { headers: {
        'X-Platform-Network-Id': networkId!, 'X-Platform-Site-Id': siteId!,
      } });
    }), /Live access denied/u);
    assert.equal(resolutions, 1);
  }
});

test('live authorization cancels denied API bodies before any further authentication work', async () => {
  let cancelled = false;
  let calls = 0;
  await assert.rejects(() => authorizeLive(new Request('http://example.test/'), async () => {
    calls += 1;
    return new Response(new ReadableStream({ cancel() { cancelled = true; } }), { status: 421 });
  }), /Live access denied/u);
  assert.equal(cancelled, true);
  assert.equal(calls, 1);
});
function once(emitter: TestEmitter, event: 'invalidate'): Promise<[LiveInvalidation]>;
function once(emitter: TestEmitter, event: string): Promise<unknown[]>;
function once(emitter: TestEmitter, event: string): Promise<unknown[]> {
  return waitEvent((listener) => emitter.once(event, listener), (listener) => emitter.off(event, listener), event);
}
function onceManager(emitter: Manager, event: 'open' | 'close'): Promise<unknown[]> {
  return waitEvent((listener) => emitter.once(event, listener), (listener) => emitter.off(event, listener), event);
}
function waitEvent(subscribe: (listener: (...args: unknown[]) => void) => unknown,
  unsubscribe: (listener: (...args: unknown[]) => void) => unknown, event: string): Promise<unknown[]> {
  return new Promise((resolve, reject) => {
    const received = (...args: unknown[]) => { clearTimeout(timer); unsubscribe(received); resolve(args); };
    const timer = setTimeout(() => { unsubscribe(received); reject(new Error(`Missing live test event: ${event}`)); }, 5000);
    timer.unref();
    subscribe(received);
  });
}

async function liveFixture(t: TestContext) {
  const app = Fastify();
  let announce: (event: InternalLiveChange) => void = () => {};
  let state: (ready: boolean) => void = () => {};
  const clients: ReturnType<typeof connect>[] = [];
  // Register cleanup before listening, including partially initialized fixtures.
  t.after(async () => { for (const client of clients) client.disconnect(); await app.close(); });
  attachLive(app, async (request) => new URL(request.url).pathname === '/api/v1/info'
    ? Response.json({ network_id: '1', site_id: '2' })
    : Response.json({ authenticated: true, user: { id: '7' } }, {
      headers: { 'X-Platform-Network-Id': '1', 'X-Platform-Site-Id': '2' },
    }), {
    trustedProxies: [], listenerFactory: (change, status) => {
      announce = change; state = status;
      return { start: () => status(true), stop: async () => status(false) };
    },
  });
  const url = await app.listen({ host: '127.0.0.1', port: 0 });
  const client = connect(url, { path: '/live', transports: ['websocket'], autoConnect: false, reconnection: false,
    extraHeaders: { Origin: url, Cookie: 'platform_session=opaque' }, auth: { sitePath: '/members' } });
  clients.push(client);
  const initial = once(client, 'invalidate'); client.connect();
  assert.equal((await initial)[0].reason, 'resync');
  return { client, announce: (event: InternalLiveChange) => announce(event), state: (ready: boolean) => state(ready) };
}

// The isolated socket fixture can spend longer than the default on constrained Windows hosts.
test('live transport isolates notification recipient and Site and announces resync', { timeout: 30_000 }, async (t) => {
  const { client, announce } = await liveFixture(t);
  let received = 0;
  client.on('invalidate', () => { received += 1; });
  announce({ topic: 'notifications', networkId: '1', siteId: '3', userId: '7' });
  announce({ topic: 'notifications', networkId: '1', siteId: '2', userId: '8' });
  const changed = once(client, 'invalidate');
  announce({ topic: 'notifications', networkId: '1', siteId: '2', userId: '7' });
  assert.deepEqual((await changed)[0], { protocol: 1, topic: 'notifications', reason: 'change' });
  assert.equal(received, 1);
});

test('live transport emits every coalesced topic once and excludes foreign Site hints', { timeout: 10_000 }, async (t) => {
  const { client, announce } = await liveFixture(t);
  const updates: string[] = [];
  let record: (event: LiveInvalidation) => void;
  const topicsReceived = waitEvent((received) => {
    record = (event) => { updates.push(event.topic); if (updates.length === 3) received(); };
    client.on('invalidate', record);
  }, () => client.off('invalidate', record), 'three coalesced topics');
  announce({ topic: 'extensions' }); announce({ topic: 'extensions' });
  announce({ topic: 'presentation', networkId: '1', siteId: '3' });
  announce({ topic: 'presentation', networkId: '1', siteId: '2' });
  announce({ topic: 'content', networkId: '1', siteId: '2' });
  await topicsReceived;
  assert.deepEqual(updates.sort(), ['content', 'extensions', 'presentation']);
});

test('authorization revocation disconnects its recipient and reconnect requires resync', { timeout: 10_000 }, async (t) => {
  const { client, announce } = await liveFixture(t);
  // A revocation for a different recipient must not interrupt this connection.
  announce({ topic: 'authorization', userId: '8' });
  const stillAuthorized = once(client, 'invalidate');
  announce({ topic: 'notifications', networkId: '1', siteId: '2', userId: '7' });
  assert.equal((await stillAuthorized)[0].reason, 'change');
  assert.equal(client.connected, true);
  const disconnected = once(client, 'disconnect');
  announce({ topic: 'authorization', userId: '7' });
  await disconnected;
  assert.equal(client.connected, false);
  const rejoined = once(client, 'invalidate'); client.connect();
  assert.equal((await rejoined)[0].reason, 'resync');
});

test('broker loss disconnects live clients and refuses reconnect until recovery', { timeout: 10_000 }, async (t) => {
  const { client, state } = await liveFixture(t);
  const lost = once(client, 'disconnect'); state(false); await lost;
  assert.equal(client.connected, false);
  const denied = once(client, 'connect_error'); client.connect(); await denied;
  assert.equal(client.connected, false);
  state(true);
  const rejoined = once(client, 'invalidate'); client.connect();
  assert.equal((await rejoined)[0].reason, 'resync');
});

test('rejects foreign origins before session authentication', async (t) => {
  const app = Fastify();
  let authenticated = false;
  attachLive(app, async () => { authenticated = true; return Response.json({}); }, { trustedProxies: [], listenerFactory: (_change, state) => ({ start: () => state(true), stop: async () => state(false) }) });
  const url = await app.listen({ host: '127.0.0.1', port: 0 });
  const client = connect(url, { path: '/live', transports: ['websocket'], autoConnect: false, reconnection: false,
    extraHeaders: { Origin: 'https://attacker.test' }, auth: { sitePath: '/' } });
  t.after(async () => { client.disconnect(); await app.close(); });
  const denied = once(client, 'connect_error');
  client.connect(); await denied;
  assert.equal(authenticated, false);
});

test('rejects control and backslash Site paths before authentication and releases admission', { timeout: 10_000 }, async (t) => {
  const app = Fastify(); let authenticated = 0;
  const clients: ReturnType<typeof connect>[] = [];
  t.after(async () => { for (const client of clients) client.disconnect(); await app.close(); });
  const live = attachLive(app, async (request) => {
    authenticated += 1;
    return Response.json(new URL(request.url).pathname.endsWith('/info')
      ? { network_id: '1', site_id: '2' } : { authenticated: true, user: { id: '7' } }, {
      headers: { 'X-Platform-Network-Id': '1', 'X-Platform-Site-Id': '2' },
    });
  }, { trustedProxies: [], configuration: liveConfiguration({ LIVE_MAX_CONNECTIONS: '1' }),
    listenerFactory: (_change, state) => ({ start: () => state(true), stop: async () => state(false) }) });
  const url = await app.listen({ host: '127.0.0.1', port: 0 });
  for (const sitePath of ['/members\\foreign', '/members\u0000', '/members\u001f', '/members']) {
    const client = connect(url, { path: '/live', transports: ['websocket'], autoConnect: false, reconnection: false,
      extraHeaders: { Origin: url }, auth: { sitePath } });
    clients.push(client);
    if (sitePath !== '/members') {
      const transport = once(live.engine, 'connection');
      const denied = once(client, 'connect_error'); client.connect();
      const [engine] = await transport;
      assert.ok(engine && typeof engine === 'object' && 'once' in engine && typeof engine.once === 'function'
        && 'off' in engine && typeof engine.off === 'function');
      const subscribe = engine.once.bind(engine);
      const unsubscribe = engine.off.bind(engine);
      const released = waitEvent((listener) => subscribe('close', listener),
        (listener) => unsubscribe('close', listener), 'close');
      await denied;
      assert.equal(authenticated, 0, 'invalid Site paths never reach session or scope authentication');
      client.disconnect();
      await released;
    } else {
      const accepted = once(client, 'invalidate'); client.connect();
      assert.equal((await accepted)[0].reason, 'resync');
      assert.equal(authenticated, 2, 'rejected paths release the sole admission slot');
    }
  }
});

test('idle unauthenticated websocket handshakes consume capacity and expire', { timeout: 5000 }, async (t) => {
  const app = Fastify();
  let authenticated = 0;
  attachLive(app, async (request) => {
    authenticated += 1;
    return Response.json(new URL(request.url).pathname.endsWith('/info')
      ? { network_id: '1', site_id: '2' } : { authenticated: true, user: { id: '7' } }, {
      headers: { 'X-Platform-Network-Id': '1', 'X-Platform-Site-Id': '2' },
    });
  }, { trustedProxies: [], configuration: liveConfiguration({ LIVE_MAX_CONNECTIONS: '1', LIVE_HANDSHAKE_TIMEOUT_MS: '1000' }),
    listenerFactory: (_change, state) => ({ start: () => state(true), stop: async () => state(false) }) });
  const url = await app.listen({ host: '127.0.0.1', port: 0 });
  const manager = new Manager(url, { path: '/live', transports: ['websocket'], autoConnect: false,
    reconnection: false, extraHeaders: { Origin: url } });
  const client = connect(url, { path: '/live', transports: ['websocket'], autoConnect: false,
    reconnection: false, extraHeaders: { Origin: url }, auth: { sitePath: '/' } });
  t.after(async () => { manager.engine?.close(); client.disconnect(); await app.close(); });
  const opened = onceManager(manager, 'open');
  manager.open(); await opened;
  const denied = once(client, 'connect_error');
  client.connect(); await denied;
  assert.equal(authenticated, 0);
  await onceManager(manager, 'close');
  const accepted = once(client, 'invalidate');
  client.connect(); await accepted;
  assert.equal(authenticated, 2);
});

test('source changes coalesce in one connected-scope batch, while outbound hints disclose no source identity', { timeout: 5000 }, async (t) => {
  const app = Fastify(); let announce: (event: InternalLiveChange) => void = () => {};
  let lookups = 0;
  const clients: ReturnType<typeof connect>[] = [];
  attachLive(app, async (request) => {
    const foreign = request.headers.get('cookie')?.includes('foreign');
    return Response.json(new URL(request.url).pathname.endsWith('/info')
      ? { network_id: foreign ? '9' : '4', site_id: foreign ? '10' : '5' }
      : { authenticated: true, user: { id: foreign ? '8' : '7' } }, {
      headers: { 'X-Platform-Network-Id': foreign ? '9' : '4', 'X-Platform-Site-Id': foreign ? '10' : '5' },
    });
  }, { trustedProxies: [], contentTargets: async (sources, scopes, signal) => {
    lookups += 1; signal.throwIfAborted();
    assert.deepEqual(sources, [{ networkId: '1', siteId: '2', postId: '3' }]);
    assert.deepEqual(scopes, [{ networkId: '4', siteId: '5' }, { networkId: '9', siteId: '10' }]);
    return [scopes[0]!];
  }, listenerFactory: (change, state) => { announce = change; return { start: () => state(true), stop: async () => state(false) }; } });
  const url = await app.listen({ host: '127.0.0.1', port: 0 });
  t.after(async () => { for (const client of clients) client.disconnect(); await app.close(); });
  for (const cookie of ['platform_session=own', 'platform_session=foreign']) {
    const client = connect(url, { path: '/live', transports: ['websocket'], autoConnect: false, reconnection: false,
      extraHeaders: { Origin: url, Cookie: cookie }, auth: { sitePath: '/' } });
    clients.push(client); const ready = once(client, 'invalidate'); client.connect(); await ready;
  }
  let foreignHints = 0; clients[1]!.on('invalidate', () => { foreignHints += 1; });
  const changed = once(clients[0]!, 'invalidate');
  for (let duplicate = 0; duplicate < 10; duplicate += 1) announce({ topic: 'content-source', networkId: '1', siteId: '2', postId: '3' });
  assert.deepEqual((await changed)[0], { protocol: 1, topic: 'content', reason: 'change' });
  assert.equal(lookups, 1); assert.equal(foreignHints, 0);
  const disconnected = once(clients[0]!, 'disconnect');
  announce({ topic: 'topology' }); await disconnected;
});

test('content capacity and dependency failures disconnect for resync instead of silently dropping changes', { timeout: 5000 }, async (t) => {
  const app = Fastify(); let announce: (event: InternalLiveChange) => void = () => {};
  let lookups = 0; let failing = true;
  attachLive(app, async (request) => Response.json(new URL(request.url).pathname.endsWith('/info')
    ? { network_id: '4', site_id: '5' } : { authenticated: true, user: { id: '7' } }, {
    headers: { 'X-Platform-Network-Id': '4', 'X-Platform-Site-Id': '5' },
  }), {
    trustedProxies: [], configuration: liveConfiguration({ LIVE_CONTENT_SOURCES: '1' }),
    contentTargets: async (_sources, scopes) => { lookups += 1; if (failing) throw new Error('storage unavailable'); return scopes; },
    listenerFactory: (change, state) => { announce = change; return { start: () => state(true), stop: async () => state(false) }; },
  });
  const url = await app.listen({ host: '127.0.0.1', port: 0 });
  const client = connect(url, { path: '/live', transports: ['websocket'], autoConnect: false, reconnection: false,
    extraHeaders: { Origin: url }, auth: { sitePath: '/' } });
  t.after(async () => { client.disconnect(); await app.close(); });
  let ready = once(client, 'invalidate'); client.connect(); await ready;
  let disconnected = once(client, 'disconnect');
  announce({ topic: 'content-source', networkId: '1', siteId: '2', postId: '3' });
  announce({ topic: 'content-source', networkId: '1', siteId: '2', postId: '4' });
  await disconnected; assert.equal(lookups, 0, 'full coalescing capacity does not start database work');
  ready = once(client, 'invalidate'); client.connect(); assert.equal((await ready)[0].reason, 'resync');
  disconnected = once(client, 'disconnect');
  announce({ topic: 'content-source', networkId: '1', siteId: '2', postId: '3' }); await disconnected;
  assert.equal(lookups, 1);
  failing = false; ready = once(client, 'invalidate'); client.connect(); await ready;
  const recovered = once(client, 'invalidate');
  announce({ topic: 'content-source', networkId: '1', siteId: '2', postId: '3' });
  assert.equal((await recovered)[0].topic, 'content'); assert.equal(lookups, 2);
});

test('a timed-out lookup holds admission through actual settlement and cannot publish its late result', { timeout: 6000 }, async (t) => {
  const app = Fastify(); let announce: (event: InternalLiveChange) => void = () => {};
  let release: () => void = () => {}; let started: () => void = () => {};
  const firstStarted = new Promise<void>((resolve) => { started = resolve; });
  let calls = 0; const captured: { signal?: AbortSignal } = {};
  const resolver: LiveContentTargetResolver = async (_sources, scopes, activeSignal) => {
    calls += 1; if (calls > 1) return scopes;
    captured.signal = activeSignal; started();
    await new Promise<void>((resolve) => { release = resolve; });
    return scopes;
  };
  attachLive(app, async (request) => Response.json(new URL(request.url).pathname.endsWith('/info')
    ? { network_id: '4', site_id: '5' } : { authenticated: true, user: { id: '7' } }, {
    headers: { 'X-Platform-Network-Id': '4', 'X-Platform-Site-Id': '5' },
  }), {
    trustedProxies: [], configuration: liveConfiguration({ LIVE_CONTENT_TIMEOUT_MS: '1000' }), contentTargets: resolver,
    listenerFactory: (change, state) => { announce = change; return { start: () => state(true), stop: async () => state(false) }; },
  });
  const url = await app.listen({ host: '127.0.0.1', port: 0 });
  const client = connect(url, { path: '/live', transports: ['websocket'], autoConnect: false, reconnection: false,
    extraHeaders: { Origin: url }, auth: { sitePath: '/' } });
  t.after(async () => { release(); client.disconnect(); await app.close(); });
  let ready = once(client, 'invalidate'); client.connect(); await ready;
  const disconnected = once(client, 'disconnect');
  announce({ topic: 'content-source', networkId: '1', siteId: '2', postId: '3' }); await firstStarted;
  await disconnected; assert.equal(captured.signal?.aborted, true);
  ready = once(client, 'invalidate'); client.connect(); await ready;
  const events: unknown[] = []; client.on('invalidate', (event) => { events.push(event); });
  announce({ topic: 'content-source', networkId: '1', siteId: '2', postId: '4' });
  await new Promise<void>((resolve) => setTimeout(resolve, 150));
  assert.equal(calls, 1); assert.deepEqual(events, []);
  const recovered = once(client, 'invalidate'); release();
  assert.equal((await recovered)[0].topic, 'content');
  assert.equal(calls, 2); assert.equal(events.length, 1, 'the timed-out source result never reaches the rejoined connection');
});

test('listener loss and shutdown revoke pending content work and never deliver it into a new epoch', { timeout: 5000 }, async (t) => {
  const app = Fastify(); let announce: (event: InternalLiveChange) => void = () => {};
  let state: (ready: boolean) => void = () => {}; let started: () => void = () => {};
  let release: () => void = () => {}; const captured: { signal?: AbortSignal } = {};
  const firstStarted = new Promise<void>((resolve) => { started = resolve; });
  attachLive(app, async (request) => Response.json(new URL(request.url).pathname.endsWith('/info')
    ? { network_id: '4', site_id: '5' } : { authenticated: true, user: { id: '7' } }, {
    headers: { 'X-Platform-Network-Id': '4', 'X-Platform-Site-Id': '5' },
  }), {
    trustedProxies: [], contentTargets: async (_sources, scopes, activeSignal) => {
      captured.signal = activeSignal; started(); await new Promise<void>((resolve) => { release = resolve; }); return scopes;
    }, listenerFactory: (change, status) => { announce = change; state = status; return { start: () => status(true), stop: async () => status(false) }; },
  });
  const url = await app.listen({ host: '127.0.0.1', port: 0 });
  const client = connect(url, { path: '/live', transports: ['websocket'], autoConnect: false, reconnection: false,
    extraHeaders: { Origin: url }, auth: { sitePath: '/' } });
  t.after(async () => { release(); client.disconnect(); await app.close(); });
  const ready = once(client, 'invalidate'); client.connect(); await ready;
  announce({ topic: 'content-source', networkId: '1', siteId: '2', postId: '3' }); await firstStarted;
  const disconnected = once(client, 'disconnect'); state(false); await disconnected;
  assert.equal(captured.signal?.aborted, true);
  let delivered = 0; client.on('invalidate', () => { delivered += 1; });
  state(true); const rejoined = once(client, 'invalidate'); client.connect(); await rejoined;
  const closing = app.close(); release(); await closing;
  assert.equal(delivered, 1, 'only the fresh resync is emitted before shutdown');
});

test('a malformed target projection cannot escape connected scopes or override the published topic', { timeout: 5000 }, async (t) => {
  const app = Fastify(); let announce: (event: InternalLiveChange) => void = () => {};
  let mode = 'foreign';
  attachLive(app, async (request) => Response.json(new URL(request.url).pathname.endsWith('/info')
    ? { network_id: '4', site_id: '5' } : { authenticated: true, user: { id: '7' } }, {
    headers: { 'X-Platform-Network-Id': '4', 'X-Platform-Site-Id': '5' },
  }), {
    trustedProxies: [], contentTargets: async (_sources, scopes) => mode === 'foreign'
      ? [{ networkId: '9', siteId: '10' }] : [{ ...scopes[0]!, topic: 'extensions' }],
    listenerFactory: (change, state) => { announce = change; return { start: () => state(true), stop: async () => state(false) }; },
  });
  const url = await app.listen({ host: '127.0.0.1', port: 0 });
  const client = connect(url, { path: '/live', transports: ['websocket'], autoConnect: false, reconnection: false,
    extraHeaders: { Origin: url }, auth: { sitePath: '/' } });
  t.after(async () => { client.disconnect(); await app.close(); });
  for (const invalid of ['foreign', 'topic']) {
    mode = invalid; const ready = once(client, 'invalidate'); client.connect(); await ready;
    let hints = 0; const record = () => { hints += 1; }; client.on('invalidate', record);
    const denied = once(client, 'disconnect');
    announce({ topic: 'content-source', networkId: '1', siteId: '2', postId: '3' }); await denied;
    assert.equal(hints, 0); client.off('invalidate', record);
  }
});

test('pending live handshakes reject authorization changes and reconnect from a fresh epoch', { timeout: 30_000 }, async (t) => {
  for (const change of ['topology', 'scope', 'authorization', 'broker-recovery'] as const) {
    await t.test(change, { timeout: 7_000 }, async (t) => {
      const app = Fastify();
      let announce: (event: InternalLiveChange) => void = () => {};
      let state: (ready: boolean) => void = () => {};
      let started!: () => void; let release!: () => void;
      const sessionStarted = new Promise<void>((resolve) => { started = resolve; });
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const clients: ReturnType<typeof connect>[] = [];
      t.after(async () => { release(); for (const client of clients) client.disconnect(); await app.close(); });
      attachLive(app, async (request) => {
        if (new URL(request.url).pathname.endsWith('/info')) return Response.json({ network_id: '1', site_id: '2' });
        started(); await gate;
        return Response.json({ authenticated: true, user: { id: '7' } }, {
          headers: { 'X-Platform-Network-Id': '1', 'X-Platform-Site-Id': '2' },
        });
      }, { trustedProxies: [], listenerFactory: (change, status) => {
        announce = change; state = status;
        return { start: () => status(true), stop: async () => status(false) };
      } });
      const url = await app.listen({ host: '127.0.0.1', port: 0 });
      const client = connect(url, { path: '/live', transports: ['websocket'], autoConnect: false, reconnection: false,
        extraHeaders: { Origin: url, Cookie: 'platform_session=opaque' }, auth: { sitePath: '/members' } });
      clients.push(client);
      const denied = once(client, 'connect_error'); client.connect(); await sessionStarted;
      if (change === 'topology') announce({ topic: 'topology' });
      else if (change === 'scope') announce({ topic: 'scope', networkId: '1', siteId: '2' });
      else if (change === 'authorization') announce({ topic: 'authorization', userId: '7' });
      else { state(false); state(true); }
      release(); await denied;
      assert.equal(client.connected, false);
      client.disconnect();
      const fresh = connect(url, { path: '/live', transports: ['websocket'], autoConnect: false, reconnection: false,
        extraHeaders: { Origin: url, Cookie: 'platform_session=opaque' }, auth: { sitePath: '/members' } });
      clients.push(fresh);
      const ready = once(fresh, 'invalidate'); fresh.connect();
      assert.equal((await ready)[0].reason, 'resync');
    });
  }
});
