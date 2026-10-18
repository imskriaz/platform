import Fastify, { LogController, type FastifyReply, type FastifyRequest } from 'fastify';
import compress from '@fastify/compress';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { createDiagnosticLogger, createNodeDiagnosticSink, type DiagnosticSink, type DiagnosticRecord } from '@platform/api/diagnostics';
import { trustedProxyMatcher, webConfiguration, type WebConfiguration } from './configuration.ts';
import { resolveWebContext, unavailable, type ApiDispatch, type WebBootstrap } from './request-context.ts';
import { htmlDocument } from './document.ts';

export type RenderResult = { html: string; status: number; headers: Headers; bootstrap?: { initialLocale?: string } };
export type Renderer = (request: Request, bootstrap: WebBootstrap, dependencies: { dispatch: ApiDispatch; maxHtmlBytes: number; timeoutMs: number }) => Promise<RenderResult>;
export type ApplicationDependencies = {
  dispatch: ApiDispatch; ready: () => Promise<boolean>; render: Renderer;
  assetTags?: string; configuration?: WebConfiguration;
  transformHtml?: (url: string, html: string) => Promise<string>;
  diagnosticSink?: DiagnosticSink;
};

export async function createApplication(dependencies: ApplicationDependencies) {
  const configuration = dependencies.configuration ?? webConfiguration();
  let output: ReturnType<typeof createNodeDiagnosticSink> | undefined;
  let sinkAccepted = true;
  let apiOperations = 0;
  const dispatch: ApiDispatch = async (request) => {
    if (apiOperations >= configuration.maxApiOperations) return Response.json({ error: {
      code: 'request_capacity', message: 'The service is busy. Try again.',
    } }, { status: 503, headers: { 'Retry-After': '1', 'Cache-Control': 'no-store' } });
    apiOperations += 1;
    try { return await dependencies.dispatch(request); }
    finally { apiOperations -= 1; }
  };
  const app = Fastify({
    logger: { level: configuration.diagnostics.level, base: null, timestamp: false,
      serializers: { req: () => ({}), res: () => ({}), err: () => ({ type: 'Error', message: 'Request failed.', stack: '' }) },
      stream: { write(payload) {
        // Pino also emits internal messages; only declared diagnostic events reach output.
        const record = JSON.parse(payload) as DiagnosticRecord & { level: number };
        if (!record.event) return;
        sinkAccepted = (dependencies.diagnosticSink ?? output!.write)(record.level >= 50 ? 'error' : record.level >= 40 ? 'warn' : 'info', record) !== false;
      } },
    }, logController: new LogController({ disableRequestLogging: true }), genReqId: () => randomUUID(), requestIdHeader: false,
    trustProxy: trustedProxyMatcher(configuration.trustedProxies),
    bodyLimit: configuration.maxBodyBytes, requestTimeout: configuration.requestTimeoutMs,
    connectionTimeout: configuration.requestTimeoutMs, keepAliveTimeout: 5000,
    return503OnClosing: true, forceCloseConnections: 'idle',
  });
  if (!dependencies.diagnosticSink) output = createNodeDiagnosticSink(process.stdout, configuration.diagnostics);
  const diagnostics = createDiagnosticLogger((level, record) => { sinkAccepted = true; app.log[level](record); return sinkAccepted; }, configuration.diagnostics);
  app.decorate('platformDiagnostics', diagnostics);
  app.addHook('onClose', async () => { output?.close(); });
  try {
  await app.register(compress, { global: true, threshold: 1024 });
  app.decorate('platformApiDispatch', dispatch);
  // Preserve exact bytes: JSON and multipart validation belong to the API.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
  const controllers = new Map<FastifyRequest, AbortController>();
  const deadlines = new Map<FastifyRequest, NodeJS.Timeout>();
  const reservations = new Map<FastifyRequest, number>();
  const pendingWork = new Map<FastifyRequest, number>();
  const operations = new Set<Promise<unknown>>();
  const responsesFinished = new Set<FastifyRequest>();
  let active = 0;
  let bufferedBodyBytes = 0;
  function release(request: FastifyRequest) {
    if ((pendingWork.get(request) ?? 0) > 0) return;
    clearTimeout(deadlines.get(request)); deadlines.delete(request);
    if (controllers.delete(request)) active -= 1;
    bufferedBodyBytes -= reservations.get(request) ?? 0;
    reservations.delete(request);
    pendingWork.delete(request);
    responsesFinished.delete(request);
  }
  async function bounded<T>(request: FastifyRequest, signal: AbortSignal, operation: Promise<T>): Promise<T> {
    pendingWork.set(request, (pendingWork.get(request) ?? 0) + 1);
    let abort: () => void = () => {};
    const deadline = new Promise<never>((_resolve, reject) => {
      abort = () => reject(new Error('Request canceled.'));
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) abort();
    });
    const result = operation.finally(() => {
      operations.delete(result);
      pendingWork.set(request, Math.max(0, (pendingWork.get(request) ?? 1) - 1));
      if (responsesFinished.has(request)) release(request);
    });
    operations.add(result);
    try { return await Promise.race([result, deadline]); }
    finally { signal.removeEventListener('abort', abort); }
  }
  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Request-Id', request.id);
    const rawLength = request.headers['content-length'];
    // HTTP/1 requests without Content-Length or Transfer-Encoding have no body.
    // Chunked/unknown framing retains the maximum reservation until settlement.
    const contentLength = rawLength === undefined
      ? request.headers['transfer-encoding'] === undefined ? 0 : configuration.maxBodyBytes
      : Number(rawLength);
    const reservation = ['GET', 'HEAD'].includes(request.method) ? 0 : 2 * Math.min(configuration.maxBodyBytes, contentLength);
    if (!Number.isSafeInteger(contentLength) || contentLength < 0) {
      diagnostics.record('warn', 'request_rejected', { requestId: request.id, status: 400 });
      return reply.code(400).send({ error: { code: 'invalid_body_length', message: 'The request is invalid.' } });
    }
    if (active >= configuration.maxRequests || bufferedBodyBytes + reservation > configuration.maxBufferedBodyBytes) {
      diagnostics.record('warn', 'request_rejected', { requestId: request.id, status: 503 });
      return reply.code(503).header('Retry-After', '1').send({ error: { code: 'request_capacity', message: 'The service is busy. Try again.' } });
    }
    active += 1;
    bufferedBodyBytes += reservation;
    reservations.set(request, reservation);
    const controller = new AbortController();
    controllers.set(request, controller);
    // Keep the deadline owner alive across nested Fetch signal composition.
    const deadline = setTimeout(() => controller.abort(), configuration.requestTimeoutMs);
    deadline.unref(); deadlines.set(request, deadline);
    request.raw.once('aborted', () => controller.abort());
    // Development middleware can finish the raw response without onResponse.
    reply.raw.once('finish', () => {
      responsesFinished.add(request);
      release(request);
    });
    reply.raw.once('close', () => {
      if (!reply.raw.writableFinished) controller.abort();
      responsesFinished.add(request);
      release(request);
    });
  });
  app.addHook('onResponse', async (request, reply) => {
    const responseId = String(reply.getHeader('X-Request-Id') ?? request.id);
    const apiCompleted = request.url.startsWith('/api/v1/') && responseId !== request.id
      && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(responseId);
    if (!apiCompleted) diagnostics.record(reply.statusCode >= 500 ? 'warn' : 'info', 'request_completed', {
      requestId: responseId, status: reply.statusCode, durationMs: reply.elapsedTime,
    });
    responsesFinished.add(request); release(request);
  });
  app.addHook('onError', async (request) => controllers.get(request)?.abort());
  app.setErrorHandler((error, request, reply) => {
    const status = typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 413 ? 413 : 503;
    diagnostics.record('warn', 'request_failed', { requestId: request.id, status });
    reply.code(status).header('Cache-Control', 'no-store').send({ error: {
      code: status === 413 ? 'request_too_large' : 'service_unavailable',
      message: status === 413 ? 'The request is too large.' : 'The service is temporarily unavailable.',
    } });
  });

  function fetchRequest(request: FastifyRequest, options: { pathname?: string; sitePath?: string } = {}): Request {
    const headers = new Headers();
    for (const [name, value] of Object.entries(request.headers)) {
      if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    }
    for (const name of ['x-platform-site-context', 'x-platform-site-base-path', 'x-platform-admin-environment']) headers.delete(name);
    headers.delete('x-request-id');
    // Fastify applies the configured socket-peer trust boundary before this.
    headers.set('x-forwarded-proto', request.protocol);
    headers.set('x-forwarded-for', request.ip);
    headers.delete('x-real-ip');
    if (options.sitePath) headers.set('x-platform-site-path', options.sitePath);
    const host = request.headers.host;
    if (!host || /[\s/\\]/u.test(host)) throw new Error('Invalid Host.');
    const body = request.body as Buffer | undefined;
    return new Request(`${request.protocol}://${host}${options.pathname ?? request.raw.url}`, {
      method: request.method === 'HEAD' ? 'GET' : request.method, headers,
      ...(['GET', 'HEAD'].includes(request.method) || !body ? {} : { body: new Uint8Array(body) }),
      signal: controllers.get(request)!.signal,
    });
  }

  app.get('/health', async () => ({ status: 'ok', service: 'platform-api' }));
  app.get('/ready', async (request, reply) => {
    let ready = false;
    try { ready = await bounded(request, controllers.get(request)!.signal, dependencies.ready()); } catch { /* fail closed */ }
    if (!ready) diagnostics.record('warn', 'readiness_failed', { requestId: request.id, status: 503 });
    return reply.code(ready ? 200 : 503).header('Cache-Control', 'no-store').send({ status: ready ? 'ready' : 'not_ready' });
  });
  app.route({ method: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], url: '/api/v1/*',
    handler: async (request, reply) => {
      const fetch = fetchRequest(request);
      return sendResponse(reply, await bounded(request, fetch.signal, dispatch(fetch)), request.method === 'HEAD');
    },
  });
  app.setNotFoundHandler(async (request, reply) => {
    // Site-scoped API URLs are browser-visible aliases for the rooted API
    // contract. Dispatch them before the SSR method guard, preserving the exact
    // path prefix for tenant resolution and RLS.
    const scopedURL = new URL(request.url, 'http://localhost');
    const marker = '/api/v1/';
    const markerIndex = scopedURL.pathname.indexOf(marker);
    const sitePath = markerIndex > 0 ? scopedURL.pathname.slice(0, markerIndex) : '';
    if (sitePath && sitePath !== '//' && !sitePath.includes('..')) {
      const fetch = fetchRequest(request, { pathname: scopedURL.pathname.slice(markerIndex) + scopedURL.search, sitePath });
      return sendResponse(reply, await bounded(request, fetch.signal, dispatch(fetch)), request.method === 'HEAD');
    }
    if (!['GET', 'HEAD'].includes(request.method)) return reply.code(405).header('Allow', 'GET, HEAD').send();
    if (new URL(request.url, 'http://localhost').pathname.startsWith('/assets/')) {
      return reply.code(404).header('Cache-Control', 'no-store').header('X-Content-Type-Options', 'nosniff').send();
    }
    const fetch = fetchRequest(request);
    const context = await bounded(request, fetch.signal, resolveWebContext(fetch, dispatch, configuration.maxContextBytes));
    if (context instanceof Response) return sendResponse(reply, context, request.method === 'HEAD');
    try {
      const result = await bounded(request, fetch.signal, dependencies.render(fetch, { ...context.bootstrap, ...(context.denied ? { deniedPath: new URL(fetch.url).pathname } : {}) }, {
        dispatch, maxHtmlBytes: configuration.maxHtmlBytes, timeoutMs: configuration.requestTimeoutMs,
      }));
      let html = htmlDocument({ html: result.html, bootstrap: result.bootstrap ?? context.bootstrap,
        site: context.bootstrap.initialSite, locale: result.bootstrap?.initialLocale, assetTags: dependencies.assetTags ?? '' });
      if (dependencies.transformHtml) html = await bounded(request, fetch.signal, dependencies.transformHtml(fetch.url, html));
      if (Buffer.byteLength(html) > configuration.maxHtmlBytes) return sendResponse(reply, unavailable());
      const headers = new Headers(result.headers);
      headers.set('Content-Type', 'text/html; charset=utf-8');
      headers.set('Cache-Control', 'private, no-store');
      headers.set('Vary', 'Cookie');
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('Referrer-Policy', context.applicationPath === '/login' ? 'no-referrer' : 'strict-origin-when-cross-origin');
      return sendResponse(reply, new Response(html, { status: context.denied ? 404 : result.status, headers }), request.method === 'HEAD');
    } catch {
      diagnostics.record('warn', 'request_failed', { requestId: request.id, status: 503 });
      return sendResponse(reply, unavailable(), request.method === 'HEAD');
    }
  });
  app.addHook('onClose', async () => {
    for (const controller of controllers.values()) controller.abort();
    await Promise.allSettled([...operations]);
    for (const deadline of deadlines.values()) clearTimeout(deadline);
    deadlines.clear();
    controllers.clear(); reservations.clear(); pendingWork.clear(); responsesFinished.clear(); active = 0; bufferedBodyBytes = 0;
  });
  return app;
  } catch (error) {
    try { await app.close(); } catch { /* preserve setup failure */ }
    output?.close();
    throw error;
  }
}

export function sendResponse(reply: FastifyReply, response: Response, head = false) {
  reply.code(response.status);
  for (const [name, value] of response.headers) {
    if (!['set-cookie', 'connection', 'transfer-encoding', 'content-length'].includes(name)) reply.header(name, value);
  }
  const cookies = response.headers.getSetCookie();
  if (cookies.length) reply.header('Set-Cookie', cookies);
  if (head || !response.body) { void response.body?.cancel().catch(() => {}); return reply.send(); }
  return reply.send(Readable.fromWeb(response.body as import('node:stream/web').ReadableStream));
}
