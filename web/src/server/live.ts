import { Server } from 'socket.io';
import type { IncomingMessage } from 'node:http';
import type { FastifyInstance } from 'fastify';
import type { ApiInfo, AuthSession } from '@platform/api-client';
import { LiveContentTargets, LiveNotificationListener, type LiveContentSource, type LiveContentTargetResolver } from '@platform/api';
import { LIVE_PATH, LIVE_PROTOCOL, LIVE_CLIENT_DEFAULTS, type InternalLiveChange, type LiveTopic } from '@platform/extensions/live-events';
import { boundedJson, internalApiRequest, type ApiDispatch } from './request-context.ts';
import { liveConfiguration, LIVE_RESOURCE_DEFAULTS, trustedProxyMatcher, type LiveConfiguration } from './configuration.ts';

export const LIVE_LIMITS = LIVE_RESOURCE_DEFAULTS;
type Principal = { userId: string; networkId: string; siteId: string; request: Request };

export async function authorizeLive(request: Request, dispatch: ApiDispatch): Promise<Principal> {
  const read = async (endpoint: string) => {
    request.signal.throwIfAborted();
    const response = await dispatch(internalApiRequest(request, endpoint));
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new Error('Live access denied.');
    }
    return response;
  };
  const info = await boundedJson(await read('/api/v1/info'), 64 * 1024, request.signal) as ApiInfo;
  const sessionResponse = await read('/api/v1/auth/session');
  const session = await boundedJson(sessionResponse, 64 * 1024, request.signal) as AuthSession;
  const identifier = (value: unknown) => typeof value === 'string' && /^[1-9]\d{0,18}$/u.test(value);
  if (!session.authenticated || !session.user || !identifier(session.user.id)
    || !identifier(info.network_id) || !identifier(info.site_id)) throw new Error('Live access denied.');
  if (sessionResponse.headers.get('X-Platform-Network-Id') !== info.network_id
    || sessionResponse.headers.get('X-Platform-Site-Id') !== info.site_id) throw new Error('Live access denied.');
  return { userId: session.user.id, networkId: info.network_id, siteId: info.site_id, request };
}

type Listener = { start(): void; stop(): Promise<void> };
type ListenerFactory = (change: (event: InternalLiveChange) => void, state: (ready: boolean) => void) => Listener;
export function attachLive(app: FastifyInstance, dispatch: ApiDispatch, options: { trustedProxies: readonly string[]; listenerFactory?: ListenerFactory;
  configuration?: LiveConfiguration; contentTargets?: LiveContentTargetResolver }) {
  const limits = options.configuration ?? liveConfiguration();
  const trustedPeer = trustedProxyMatcher(options.trustedProxies);
  let available = false;
  let authorizationEpoch = 0;
  let pending = 0;
  let closed = false;
  let authorizationWork = 0;
  const upgrades = new Map<IncomingMessage, { timeout: NodeJS.Timeout; release: () => void }>();
  // A deadline releases the client, but unfinished API work retains admission.
  // A stalled dependency cannot accumulate unbounded revalidation requests.
  const admittedDispatch: ApiDispatch = async (request) => {
    if (closed || authorizationWork >= limits.authConcurrency) throw new Error('Live authorization is busy.');
    authorizationWork += 1;
    let abort: () => void = () => {};
    const deadline = new Promise<never>((_resolve, reject) => {
      abort = () => reject(new Error('Live authorization timed out.'));
      request.signal.addEventListener('abort', abort, { once: true });
      if (request.signal.aborted) abort();
    });
    const work = Promise.resolve().then(() => dispatch(request)).finally(() => { authorizationWork -= 1; });
    try { return await Promise.race([work, deadline]); }
    finally { request.signal.removeEventListener('abort', abort); }
  };
  const principals = new Map<string, Principal>();
  const changedRooms = new Map<string, Set<LiveTopic>>();
  const contentSources = new Map<string, LiveContentSource>();
  const contentRepository = new LiveContentTargets(limits.contentTimeoutMs);
  const contentTargets = options.contentTargets ?? ((sources, scopes, signal) => contentRepository.resolve(sources, scopes, signal));
  let contentTimer: NodeJS.Timeout | undefined;
  let contentWork: Promise<void> | undefined;
  let contentAbort: AbortController | undefined;
  let contentEpoch = 0;
  let announcementTimer: NodeJS.Timeout | undefined;
  const io = new Server(app.server, { path: LIVE_PATH, serveClient: false, transports: ['websocket'],
    connectTimeout: limits.handshakeTimeoutMs,
    maxHttpBufferSize: limits.payloadBytes, pingTimeout: limits.pingTimeoutMs,
    pingInterval: limits.pingIntervalMs, perMessageDeflate: false,
    allowRequest(request, callback) {
      if (closed || !available || io.engine.clientsCount + upgrades.size >= limits.connections) return callback('Live service unavailable.', false);
      try {
        const host = request.headers.host;
        const origin = request.headers.origin;
        if (!host || !origin || new URL(origin).host !== host) return callback('Origin denied.', false);
        const remote = request.socket.remoteAddress?.replace(/^::ffff:/u, '') ?? '';
        const forwarded = trustedPeer(remote) ? request.headers['x-forwarded-proto'] : undefined;
        const scheme = forwarded === 'https' ? 'https:' : 'encrypted' in request.socket ? 'https:' : 'http:';
        if (new URL(origin).protocol !== scheme) return callback('Origin denied.', false);
        const release = () => {
          const reserved = upgrades.get(request);
          if (!reserved) return;
          clearTimeout(reserved.timeout); upgrades.delete(request);
          request.socket.removeListener('close', release);
        };
        const timeout = setTimeout(() => { release(); request.socket.destroy(); }, limits.handshakeTimeoutMs);
        timeout.unref();
        upgrades.set(request, { timeout, release });
        request.socket.once('close', release);
        callback(null, true);
      } catch { callback('Origin denied.', false); }
    },
  });
  io.engine.on('connection', (socket) => { if (socket.request) upgrades.get(socket.request)?.release(); });
  io.use(async (socket, next) => {
    if (!available || principals.size + pending >= limits.connections) return next(new Error('Live service unavailable.'));
    const epoch = authorizationEpoch;
    pending += 1;
    try {
      const sitePath: unknown = socket.handshake.auth.sitePath;
      if (typeof sitePath !== 'string' || sitePath.length > 2048 || !sitePath.startsWith('/') || sitePath.startsWith('//') || sitePath.includes('\\') || [...sitePath].some((character) => character.charCodeAt(0) <= 31)) throw new Error('Invalid Site path.');
      const origin = socket.request.headers.origin!;
      const headers = new Headers({ host: socket.request.headers.host!, 'x-forwarded-proto': new URL(origin).protocol.slice(0, -1) });
      if (socket.request.headers.cookie) headers.set('cookie', socket.request.headers.cookie);
      const request = new Request(new URL(sitePath, origin), { headers, signal: AbortSignal.timeout(limits.authTimeoutMs) });
      const principal = await authorizeLive(request, admittedDispatch);
      if (!available || closed || epoch !== authorizationEpoch || principals.size >= limits.connections) throw new Error('Live service unavailable.');
      socket.data.principal = principal;
      socket.data.authorizationEpoch = epoch;
      next();
    } catch { next(new Error('Live access denied.')); }
    finally { pending -= 1; }
  });
  io.on('connection', (socket) => {
    if (!available || closed || socket.data.authorizationEpoch !== authorizationEpoch) { socket.disconnect(true); return; }
    const principal = socket.data.principal as Principal;
    principals.set(socket.id, principal);
    void socket.join([`authorization:${principal.userId}`, `notifications:${principal.networkId}:${principal.userId}`,
      `notifications:${principal.networkId}:${principal.siteId}:${principal.userId}`,
      `scope:${principal.networkId}`, `scope:${principal.networkId}:${principal.siteId}`]);
    socket.emit('invalidate', { protocol: LIVE_PROTOCOL, topic: 'notifications', reason: 'resync' });
    socket.on('disconnect', () => principals.delete(socket.id));
    // No client commands or arbitrary room subscriptions are published here.
    socket.onAny(() => socket.disconnect(true));
  });
  const resetContent = () => {
    contentEpoch += 1;
    contentSources.clear();
    if (contentTimer) clearTimeout(contentTimer);
    contentTimer = undefined;
    contentAbort?.abort(new Error('Live content resynchronization required.'));
  };
  const recoverContent = () => { resetContent(); io.disconnectSockets(true); };
  const scheduleContent = () => {
    if (contentTimer || contentWork || closed || !available || !contentSources.size) return;
    contentTimer = setTimeout(() => {
      contentTimer = undefined;
      const sources = [...contentSources.values()]; contentSources.clear();
      const candidates = [...new Map([...principals.values()].map(({ networkId, siteId }) =>
        [`${networkId}:${siteId}`, { networkId, siteId }] as const)).values()];
      if (!sources.length || !candidates.length || closed || !available) return;
      const epoch = contentEpoch;
      const controller = new AbortController(); contentAbort = controller;
      const deadline = setTimeout(() => {
        if (epoch === contentEpoch && !closed) recoverContent();
      }, limits.contentTimeoutMs);
      deadline.unref();
      // Client recovery does not release the lookup slot. A timed-out or lost
      // connection still holds admission until its actual database work settles.
      contentWork = Promise.resolve().then(() => contentTargets(sources, candidates, controller.signal)).then((targets) => {
        if (closed || !available || epoch !== contentEpoch || controller.signal.aborted) return;
        const allowed = new Set(candidates.map(({ networkId, siteId }) => `${networkId}:${siteId}`));
        if (!Array.isArray(targets) || targets.length > candidates.length
          || targets.some((target) => !target || Object.keys(target).some((key) => !['networkId', 'siteId'].includes(key))
            || !allowed.has(`${target.networkId}:${target.siteId}`))) throw new Error('Invalid live content targets.');
        for (const target of targets) announce({ topic: 'content', networkId: target.networkId, siteId: target.siteId });
      }).catch(() => { if (!closed && epoch === contentEpoch) recoverContent(); }).finally(() => {
        clearTimeout(deadline); contentAbort = undefined; contentWork = undefined; scheduleContent();
      });
    }, LIVE_CLIENT_DEFAULTS.coalesceMs);
    contentTimer.unref();
  };
  const announce = (event: InternalLiveChange) => {
    if (closed || !available) return;
    if (event.topic === 'topology' || event.topic === 'authorization' || event.topic === 'scope') authorizationEpoch += 1;
    if (event.topic === 'topology') { recoverContent(); changedRooms.clear(); return; }
    if (event.topic === 'content-source') {
      if (!principals.size) return;
      const key = `${event.networkId}:${event.siteId}:${event.postId ?? '*'}`;
      if (!contentSources.has(key) && contentSources.size >= limits.contentSources) { recoverContent(); return; }
      contentSources.set(key, { networkId: event.networkId, siteId: event.siteId, postId: event.postId }); scheduleContent(); return;
    }
    if (event.topic === 'authorization') { io.in(`authorization:${event.userId}`).disconnectSockets(true); return; }
    if (event.topic === 'scope') {
      io.in(event.siteId === null ? `scope:${event.networkId}` : `scope:${event.networkId}:${event.siteId}`).disconnectSockets(true);
      return;
    }
    const room = event.topic === 'extensions' ? 'extensions'
      : event.topic === 'notifications' ? event.siteId === null ? `notifications:${event.networkId}:${event.userId}` : `notifications:${event.networkId}:${event.siteId}:${event.userId}`
      : event.siteId === null ? `scope:${event.networkId}` : `scope:${event.networkId}:${event.siteId}`;
    if (room !== 'extensions' && !io.of('/').adapter.rooms.has(room)) return;
    const topics = changedRooms.get(room) ?? new Set<LiveTopic>(); topics.add(event.topic); changedRooms.set(room, topics);
    if (announcementTimer) return;
    announcementTimer = setTimeout(() => {
      announcementTimer = undefined;
      for (const socket of io.of('/').sockets.values()) {
        const topics = new Set(changedRooms.get('extensions'));
        for (const room of socket.rooms) for (const topic of changedRooms.get(room) ?? []) topics.add(topic);
        if (!topics.size) continue;
        if (!socket.conn.transport.writable) { socket.disconnect(true); continue; }
        // One flush contains at most the four declared topics. Volatile emits
        // drop later packets in this same flush as the first starts a write.
        // An undrained transport is disconnected at the next flush instead of
        // admitting another batch, and reconnect requires HTTP resynchronization.
        for (const topic of topics) socket.emit('invalidate', { protocol: LIVE_PROTOCOL, topic, reason: 'change' });
      }
      changedRooms.clear();
    }, LIVE_CLIENT_DEFAULTS.coalesceMs);
    announcementTimer.unref();
  };
  const listener = (options.listenerFactory ?? ((change, state) => new LiveNotificationListener(change, state)))(announce, (ready) => {
    if (ready !== available) authorizationEpoch += 1;
    available = ready;
    if (!ready) { resetContent(); changedRooms.clear(); io.disconnectSockets(true); }
  });
  let revalidating = false;
  const revalidate = setInterval(() => {
    if (revalidating || closed || !available) return;
    revalidating = true;
    void (async () => {
      const entries = [...principals.entries()];
      for (let offset = 0; offset < entries.length && !closed; offset += limits.authConcurrency) {
        await Promise.all(entries.slice(offset, offset + limits.authConcurrency).map(async ([id, principal]) => {
          const socket = io.of('/').sockets.get(id);
          if (!socket) return;
          try {
            const request = new Request(principal.request.url, { headers: principal.request.headers, signal: AbortSignal.timeout(limits.authTimeoutMs) });
            const current = await authorizeLive(request, admittedDispatch);
            if (current.userId !== principal.userId || current.networkId !== principal.networkId || current.siteId !== principal.siteId) socket.disconnect(true);
          } catch { socket.disconnect(true); }
        }));
      }
    })().finally(() => { revalidating = false; });
  }, limits.revalidateMs);
  revalidate.unref();
  listener.start();
  app.addHook('preClose', async () => {
    closed = true; clearInterval(revalidate);
    resetContent();
    for (const reserved of upgrades.values()) reserved.release();
    if (announcementTimer) clearTimeout(announcementTimer);
    changedRooms.clear();
    try { await listener.stop(); }
    finally {
      await new Promise<void>((resolve) => io.close(() => resolve())); principals.clear();
      await contentWork;
    }
  });
  return io;
}
