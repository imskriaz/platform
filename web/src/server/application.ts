import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import compress from '@fastify/compress';
import { Readable } from 'node:stream';
import { trustedProxyMatcher, webConfiguration, type WebConfiguration } from './configuration.ts';
import { resolveWebContext, unavailable, type ApiDispatch, type WebBootstrap } from './request-context.ts';
import { htmlDocument } from './document.ts';

export type RenderResult = { html: string; status: number; headers: Headers; bootstrap?: { initialLocale?: string } };
export type Renderer = (request: Request, bootstrap: WebBootstrap, dependencies: { dispatch: ApiDispatch; maxHtmlBytes: number; timeoutMs: number }) => Promise<RenderResult>;
export type ApplicationDependencies = {
  dispatch: ApiDispatch; ready: () => Promise<boolean>; render: Renderer;
  assetTags?: string; configuration?: WebConfiguration;
  transformHtml?: (url: string, html: string) => Promise<string>;
};

export async function createApplication(dependencies: ApplicationDependencies) {
  const configuration = dependencies.configuration ?? webConfiguration();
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
    logger: false, trustProxy: trustedProxyMatcher(configuration.trustedProxies),
    bodyLimit: configuration.maxBodyBytes, requestTimeout: configuration.requestTimeoutMs,
    connectionTimeout: configuration.requestTimeoutMs, keepAliveTimeout: 5000,
    return503OnClosing: true, forceCloseConnections: 'idle',
  });
  await app.register(compress, { global: true, threshold: 1024 });
  app.decorate('platformApiDispatch', dispatch);
  // Preserve exact bytes: JSON and multipart validation belong to the API.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser('*', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));
  const controllers = new Map<FastifyRequest, AbortController>();
  const reservations = new Map<FastifyRequest, number>();
  const pendingWork = new Map<FastifyRequest, number>();
  const responsesFinished = new Set<FastifyRequest>();
  let active = 0;
  let bufferedBodyBytes = 0;
  function release(request: FastifyRequest) {
    if ((pendingWork.get(request) ?? 0) > 0) return;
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
      pendingWork.set(request, Math.max(0, (pendingWork.get(request) ?? 1) - 1));
      if (responsesFinished.has(request)) release(request);
    });
    try { return await Promise.race([result, deadline]); }
    finally { signal.removeEventListener('abort', abort); }
  }
  app.addHook('onRequest', async (request, reply) => {
    const rawLength = request.headers['content-length'];
    const contentLength = rawLength === undefined ? configuration.maxBodyBytes : Number(rawLength);
    const reservation = ['GET', 'HEAD'].includes(request.method) ? 0 : 2 * Math.min(configuration.maxBodyBytes, contentLength);
    if (!Number.isSafeInteger(contentLength) || contentLength < 0) return reply.code(400).send({ error: { code: 'invalid_body_length', message: 'The request is invalid.' } });
    if (active >= configuration.maxRequests || bufferedBodyBytes + reservation > configuration.maxBufferedBodyBytes) {
      return reply.code(503).header('Retry-After', '1').send({ error: { code: 'request_capacity', message: 'The service is busy. Try again.' } });
    }
    active += 1;
    bufferedBodyBytes += reservation;
    reservations.set(request, reservation);
    const controller = new AbortController();
    controllers.set(request, controller);
    request.raw.once('aborted', () => controller.abort());
    reply.raw.once('close', () => {
      if (!reply.raw.writableFinished) {
        controller.abort();
        responsesFinished.add(request);
        release(request);
      }
    });
  });
  app.addHook('onResponse', async (request) => { responsesFinished.add(request); release(request); });
  app.addHook('onError', async (request) => controllers.get(request)?.abort());
  app.setErrorHandler((error, _request, reply) => {
    const status = typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 413 ? 413 : 503;
    reply.code(status).header('Cache-Control', 'no-store').send({ error: {
      code: status === 413 ? 'request_too_large' : 'service_unavailable',
      message: status === 413 ? 'The request is too large.' : 'The service is temporarily unavailable.',
    } });
  });

  function fetchRequest(request: FastifyRequest): Request {
    const headers = new Headers();
    for (const [name, value] of Object.entries(request.headers)) {
      if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    }
    for (const name of ['x-platform-site-context', 'x-platform-site-base-path', 'x-platform-admin-environment']) headers.delete(name);
    // Fastify applies the configured socket-peer trust boundary before this.
    headers.set('x-forwarded-proto', request.protocol);
    const host = request.headers.host;
    if (!host || /[\s/\\]/u.test(host)) throw new Error('Invalid Host.');
    const body = request.body as Buffer | undefined;
    return new Request(`${request.protocol}://${host}${request.raw.url}`, {
      method: request.method === 'HEAD' ? 'GET' : request.method, headers,
      ...(['GET', 'HEAD'].includes(request.method) || !body ? {} : { body: new Uint8Array(body) }),
      signal: AbortSignal.any([controllers.get(request)!.signal, AbortSignal.timeout(configuration.requestTimeoutMs)]),
    });
  }

  app.get('/health', async () => ({ status: 'ok', service: 'platform-api' }));
  app.get('/ready', async (request, reply) => {
    let ready = false;
    try { ready = await bounded(request, AbortSignal.any([controllers.get(request)!.signal,
      AbortSignal.timeout(configuration.requestTimeoutMs)]), dependencies.ready()); } catch { /* fail closed */ }
    return reply.code(ready ? 200 : 503).header('Cache-Control', 'no-store').send({ status: ready ? 'ready' : 'not_ready' });
  });
  app.route({ method: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], url: '/api/v1/*',
    handler: async (request, reply) => {
      const fetch = fetchRequest(request);
      return sendResponse(reply, await bounded(request, fetch.signal, dispatch(fetch)), request.method === 'HEAD');
    },
  });
  app.setNotFoundHandler(async (request, reply) => {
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
    } catch { return sendResponse(reply, unavailable(), request.method === 'HEAD'); }
  });
  app.addHook('onClose', async () => { for (const controller of controllers.values()) controller.abort(); controllers.clear(); active = 0; });
  return app;
}

export function sendResponse(reply: FastifyReply, response: Response, head = false) {
  reply.code(response.status);
  for (const [name, value] of response.headers) {
    if (!['set-cookie', 'connection', 'transfer-encoding', 'content-length'].includes(name)) reply.header(name, value);
  }
  const cookies = response.headers.getSetCookie();
  if (cookies.length) reply.header('Set-Cookie', cookies);
  if (head || !response.body) { void response.body?.cancel(); return reply.send(); }
  return reply.send(Readable.fromWeb(response.body as import('node:stream/web').ReadableStream));
}
