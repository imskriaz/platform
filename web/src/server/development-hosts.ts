import { activeSiteHost } from '@platform/api';
import { isIP } from 'node:net';
import { Server, type IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type { Connect } from 'vite';

/** Coalesce only pending reads: the next request observes committed host changes. */
export function developmentHostAdmission(maxPending: number, loadHost: (hostname: string) => Promise<boolean> = activeSiteHost) {
  if (!Number.isSafeInteger(maxPending) || maxPending < 1 || maxPending > 4096) throw new Error('Invalid host admission capacity.');
  const pending = new Map<string, Promise<boolean>>();
  return (host: string | undefined): Promise<boolean> => {
    if (!host || host.length > 320 || /[\s/\\%?#@]/u.test(host)) return Promise.resolve(false);
    let parsed: URL;
    try { parsed = new URL(`http://${host}`); } catch { return Promise.resolve(false); }
    const hostname = parsed.hostname.toLowerCase();
    const authority = host.toLowerCase();
    if (authority !== hostname && !/^:[0-9]{1,5}$/u.test(authority.slice(hostname.length))) return Promise.resolve(false);
    if (!authority.startsWith(hostname)) return Promise.resolve(false);
    const ip = isIP(hostname.replace(/^\[|\]$/gu, ''));
    if (!ip && (hostname.length > 253 || hostname.split('.').some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(label)))) return Promise.resolve(false);
    if (parsed.port === '0') return Promise.resolve(false);
    if (hostname === 'localhost' || hostname.endsWith('.localhost') || ip) return Promise.resolve(true);
    const existing = pending.get(hostname);
    if (existing) return existing;
    if (pending.size >= maxPending) return Promise.reject(new Error('Site host verification is at capacity.'));
    const operation = Promise.resolve().then(() => loadHost(hostname)).finally(() => pending.delete(hostname));
    pending.set(hostname, operation);
    return operation;
  };
}

/** Fastify owns API/health; database admission protects every Vite document and asset. */
export function developmentMiddleware(
  middleware: Connect.NextHandleFunction,
  allowHost: ReturnType<typeof developmentHostAdmission>,
  timeoutMs: number,
): Connect.NextHandleFunction {
  return (request, response, next) => {
    const pathname = request.url?.split('?', 1)[0];
    if (pathname === '/api/v1' || pathname?.startsWith('/api/v1/') || pathname === '/ready' || pathname === '/health') {
      next();
      return;
    }
    let expired = false;
    const reject = (status: number) => {
      if (response.destroyed || response.writableEnded) return;
      response.writeHead(status, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
      response.end(status === 403 ? 'Host is not registered to an active Site.' : 'Site verification is temporarily unavailable.');
    };
    const timer = setTimeout(() => { expired = true; reject(503); }, timeoutMs);
    timer.unref();
    void allowHost(request.headers.host).then((allowed) => {
      if (expired || response.destroyed || response.writableEnded) return;
      if (!allowed) { reject(403); return; }
      try { middleware(request, response, next); } catch (error) { next(error); }
    }, () => { if (!expired) reject(503); }).finally(() => clearTimeout(timer));
  };
}

/** Vite receives only admitted upgrades through an unbound server, sharing the monolith listener. */
export function developmentUpgrades(allowHost: ReturnType<typeof developmentHostAdmission>, maxPending: number, timeoutMs: number) {
  const server = new Server();
  const pending = new Set<Duplex>();
  let closed = false;
  return {
    server,
    handle(request: IncomingMessage, socket: Duplex, head: Buffer) {
      if (!['vite-hmr', 'vite-ping'].includes(String(request.headers['sec-websocket-protocol']))) return;
      if (closed || pending.size >= maxPending) { socket.destroy(); return; }
      pending.add(socket);
      const cleanup = () => { clearTimeout(timer); pending.delete(socket); socket.removeListener('close', cleanup); };
      const timer = setTimeout(() => socket.destroy(), timeoutMs);
      timer.unref();
      socket.once('close', cleanup);
      void allowHost(request.headers.host).then((allowed) => {
        cleanup();
        if (closed || socket.destroyed) return;
        if (!allowed || !server.emit('upgrade', request, socket, head)) socket.destroy();
      }, () => socket.destroy()).catch(() => socket.destroy());
    },
    close() { closed = true; for (const socket of pending) socket.destroy(); },
  };
}
