import assert from 'node:assert/strict';
import test from 'node:test';
import { createConnection, type Socket } from 'node:net';
import { spawnSync } from 'node:child_process';
import middie from '@fastify/middie';
import { createApplication } from './application.ts';
import { liveConfiguration, trustedProxyMatcher, webConfiguration } from './configuration.ts';
import { serializedBootstrap } from './document.ts';
import type { DiagnosticRecord } from '@platform/api';
import { PasswordAttemptLimiter, passwordRequestClientKey } from '../../../api/src/core/auth/rate-limit.ts';
import { routeAuthenticationOperation } from '../../../api/src/http/auth-routes.ts';

const site = { network_id: '1', network_name: 'Network', site_id: '2', site_name: 'Site', url: 'http://example.test', route_url: 'http://example.test', address_type: 'primary', status: 'public', theme_key: 'community', primary_locale: 'en', search_engine_visibility: true };

test('one listener serves health, readiness, API bytes/cookies, SSR and HEAD', async (t) => {
  const app = await createApplication({ ready: async () => false, dispatch: async (request) => {
    if (new URL(request.url).pathname === '/api/v1/info') return Response.json(site);
    assert.equal(request.headers.get('x-platform-site-context'), null);
    assert.equal(await request.text(), '{ invalid JSON bytes }');
    const headers = new Headers({ 'Content-Type': 'application/octet-stream' });
    headers.append('Set-Cookie', 'a=1; HttpOnly'); headers.append('Set-Cookie', 'b=2; HttpOnly');
    return new Response(new Uint8Array([0, 255, 123]), { status: 201, headers });
  }, render: async () => ({ html: '<p>Published content</p>', status: 200, headers: new Headers(), bootstrap: { initialLocale: 'en', value: '</script><script>alert(1)</script>' } }) });
  t.after(() => app.close());
  assert.equal((await app.inject({ url: '/health' })).statusCode, 200);
  assert.equal((await app.inject({ url: '/ready' })).statusCode, 503);
  const api = await app.inject({ method: 'POST', url: '/api/v1/example', headers: { host: 'example.test', 'Content-Type': 'application/json', 'x-platform-site-context': 'forged' }, payload: '{ invalid JSON bytes }' });
  assert.equal(api.statusCode, 201);
  assert.deepEqual([...api.rawPayload], [0, 255, 123]);
  assert.equal((api.headers['set-cookie'] as string[]).length, 2);
  const page = await app.inject({ url: '/', headers: { host: 'example.test' } });
  assert.equal(page.statusCode, 200);
  assert.match(page.body, /Published content/);
  assert.doesNotMatch(page.body, /<script>alert/);
  assert.equal(page.headers['cache-control'], 'private, no-store');
  assert.equal((await app.inject({ method: 'HEAD', url: '/', headers: { host: 'example.test' } })).body, '');
  const missingAsset = await app.inject({ url: '/assets/retired-build.js', headers: { host: 'example.test' } });
  assert.equal(missingAsset.statusCode, 404);
  assert.equal(missingAsset.body, '');
});

test('site-prefixed API asset URLs dispatch at the root contract with the exact tenant path', async (t) => {
  let received: { path?: string; sitePath?: string; host?: string } | undefined;
  const app = await createApplication({ ready: async () => true, dispatch: async (request) => {
    received = { path: new URL(request.url).pathname, sitePath: request.headers.get('x-platform-site-path') ?? undefined, host: request.headers.get('host') ?? undefined };
    return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'Content-Type': 'image/png' } });
  }, render: async () => { throw new Error('Prefixed API must not render SSR.'); } });
  t.after(() => app.close());
  const response = await app.inject({ url: '/community/api/v1/assets/1/content', headers: { host: 'example.test' } });
  assert.equal(response.statusCode, 200);
  assert.deepEqual([...response.rawPayload], [1, 2, 3]);
  assert.deepEqual(received, { path: '/api/v1/assets/1/content', sitePath: '/community', host: 'example.test' });
  assert.equal((await app.inject({ url: '/community/api/v1/assets/1/content', method: 'HEAD', headers: { host: 'example.test' } })).body, '');
});

test('rejects over-limit bodies and drains request admission after errors', async (t) => {
  const app = await createApplication({ configuration: webConfiguration({ WEB_MAX_BODY_BYTES: '1024', WEB_MAX_REQUESTS: '1' }), ready: async () => true,
    dispatch: async () => { throw new Error('protected diagnostic'); }, render: async () => { throw new Error('protected diagnostic'); } });
  t.after(() => app.close());
  const response = await app.inject({ method: 'POST', url: '/api/v1/example', headers: { host: 'example.test', 'content-type': 'text/plain' }, payload: 'x'.repeat(1025) });
  assert.equal(response.statusCode, 413);
  assert.doesNotMatch(response.body, /protected diagnostic/);
  assert.equal((await app.inject({ url: '/health' })).statusCode, 200);
});

test('raw middleware responses release request and body admission through finish and close', async (t) => {
  for (const configuration of [webConfiguration({ WEB_MAX_REQUESTS: '1' }),
    { ...webConfiguration({ WEB_MAX_REQUESTS: '8' }), maxBufferedBodyBytes: 8 }]) {
    const app = await createApplication({ configuration, diagnosticSink: () => true,
      ready: async () => true, dispatch: async () => Response.json({}),
      render: async () => { throw new Error('Middleware must own this response.'); } });
    t.after(() => app.close());
    await app.register(middie);
    app.use((request, response, next) => {
      if (request.url !== '/raw') return next();
      request.resume();
      response.end('raw response');
    });
    const address = await app.listen({ host: '127.0.0.1', port: 0 });
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const response = await fetch(`${address}/raw`, { method: 'POST', body: 'body', signal: AbortSignal.timeout(5000) });
      assert.equal(response.status, 200);
      assert.equal(await response.text(), 'raw response');
      assert.equal((await app.inject({ url: '/health' })).statusCode, 200);
    }
  }
});

test('client disconnect retains admission for unfinished dependency work and releases it after settlement', async (t) => {
  const started = Promise.withResolvers<void>();
  const aborted = Promise.withResolvers<void>();
  const pending = Promise.withResolvers<Response>();
  const app = await createApplication({ configuration: webConfiguration({ WEB_MAX_REQUESTS: '1' }),
    diagnosticSink: () => true, ready: async () => true,
    dispatch: (request) => {
      request.signal.addEventListener('abort', () => aborted.resolve(), { once: true });
      started.resolve();
      return pending.promise;
    }, render: async () => ({ html: '', status: 200, headers: new Headers() }) });
  t.after(async () => { pending.resolve(Response.json({})); await app.close(); });
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  const controller = new AbortController();
  const response = fetch(`${address}/api/v1/info`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]) });
  await started.promise;
  controller.abort();
  await assert.rejects(response);
  await aborted.promise;
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal((await app.inject({ url: '/health' })).statusCode, 503);
  pending.resolve(Response.json({}));
  await new Promise<void>((resolve) => setImmediate(resolve));
  for (let attempt = 0; attempt < 3; attempt += 1) assert.equal((await app.inject({ url: '/health' })).statusCode, 200);
});

test('bodyless HTTP deletes share admission while unknown bodies retain their budget through cancellation', { timeout: 10_000 }, async (t) => {
  const started = Promise.withResolvers<void>();
  const aborted = Promise.withResolvers<void>();
  const pending = Promise.withResolvers<Response>();
  const sockets: Socket[] = [];
  let dispatched = 0;
  const app = await createApplication({ configuration: {
    ...webConfiguration({ WEB_MAX_BODY_BYTES: '1024', WEB_MAX_REQUESTS: '8' }), maxBufferedBodyBytes: 2048,
  }, diagnosticSink: () => true, ready: async () => true,
  dispatch: async (request) => {
    dispatched += 1;
    const path = new URL(request.url).pathname;
    const body = await request.text();
    if (request.method === 'DELETE') {
      assert.equal(request.headers.get('content-length'), null);
      assert.equal(request.headers.get('transfer-encoding'), null);
      assert.equal(body, '');
      return new Response(null, { status: 204 });
    }
    assert.equal(request.headers.get('transfer-encoding'), 'chunked');
    assert.equal(body, 'body');
    if (path.endsWith('/held')) {
      request.signal.addEventListener('abort', () => aborted.resolve(), { once: true });
      started.resolve();
      return pending.promise;
    }
    return Response.json({ recovered: true });
  }, render: async () => ({ html: '', status: 200, headers: new Headers() }) });
  t.after(async () => { pending.resolve(Response.json({})); for (const socket of sockets) socket.destroy(); await app.close(); });
  const address = new URL(await app.listen({ host: '127.0.0.1', port: 0 }));
  const send = (method: string, path: string, chunked = false) => {
    const socket = createConnection({ host: address.hostname, port: Number(address.port) });
    sockets.push(socket);
    const response = new Promise<{ status: number; body: string }>((resolve, reject) => {
      let bytes = '';
      socket.on('data', (chunk) => { bytes += chunk; if (bytes.length > 8192) socket.destroy(new Error('Fixture response exceeded its bound')); });
      socket.once('error', reject);
      socket.once('end', () => {
        const status = /^HTTP\/1\.1 (\d+)/u.exec(bytes)?.[1];
        if (!status) reject(new Error('Fixture connection ended without an HTTP response'));
        else resolve({ status: Number(status), body: bytes.slice(bytes.indexOf('\r\n\r\n') + 4) });
      });
      socket.once('close', () => { if (!bytes) reject(new Error('Fixture connection closed without an HTTP response')); });
    });
    // Observe rejection immediately, including cleanup following an assertion failure.
    void response.catch(() => undefined);
    socket.once('connect', () => socket.write(`${method} ${path} HTTP/1.1\r\nHost: ${address.host}\r\nConnection: close\r\n`
      + (chunked ? 'Content-Type: text/plain\r\nTransfer-Encoding: chunked\r\n' : '')
      + '\r\n' + (chunked ? '4\r\nbody\r\n0\r\n\r\n' : '')));
    return { socket, response };
  };
  const held = send('POST', '/api/v1/held', true);
  await started.promise;
  const deletes = await Promise.all(['/api/v1/first', '/api/v1/second'].map(path => send('DELETE', path).response));
  assert.deepEqual(deletes, [{ status: 204, body: '' }, { status: 204, body: '' }]);
  assert.equal(dispatched, 3);
  const full = await send('POST', '/api/v1/full', true).response;
  assert.equal(full.status, 503); assert.match(full.body, /request_capacity/u);
  held.socket.destroy(); await assert.rejects(held.response); await aborted.promise;
  const canceled = await send('POST', '/api/v1/still-full', true).response;
  assert.equal(canceled.status, 503); assert.equal(dispatched, 3);
  pending.resolve(Response.json({})); await new Promise<void>(resolve => setImmediate(resolve));
  const recovered = await send('POST', '/api/v1/recovered', true).response;
  assert.equal(recovered.status, 200); assert.match(recovered.body, /recovered/u);
  assert.equal(dispatched, 4);
});

test('untrusted peers cannot choose the request scheme through forwarded headers', async (t) => {
  let protocol: string | undefined;
  const app = await createApplication({ ready: async () => true, dispatch: async (request) => { protocol = new URL(request.url).protocol; return Response.json({}); },
    render: async () => ({ html: '', status: 200, headers: new Headers() }) });
  t.after(() => app.close());
  await app.inject({ url: '/api/v1/info', remoteAddress: '203.0.113.1', headers: { host: 'example.test', 'x-forwarded-proto': 'https' } });
  assert.equal(protocol, 'http:');
});

test('API client addresses use socket/proxy trust rather than raw forwarding headers', async (t) => {
  const app = await createApplication({ configuration: webConfiguration({ TRUSTED_PROXY_HOSTS: '10.0.0.0/24,::1' }),
    diagnosticSink: () => true, ready: async () => true,
    dispatch: async (request) => Response.json({ address: request.headers.get('x-forwarded-for'),
      real: request.headers.get('x-real-ip'), key: passwordRequestClientKey(request) }),
    render: async () => ({ html: '', status: 200, headers: new Headers() }) });
  t.after(() => app.close());
  const cases = [
    { peer: '203.0.113.1', forwarded: '192.0.2.9, 10.0.0.2', expected: '203.0.113.1' },
    { peer: '203.0.113.1', forwarded: 'invalid', expected: '203.0.113.1' },
    { peer: '203.0.113.1', expected: '203.0.113.1' },
    { peer: '10.0.0.1', forwarded: '192.0.2.9, 10.0.0.2', expected: '192.0.2.9' },
    { peer: '10.0.0.1', forwarded: '192.0.2.9, 203.0.113.2', expected: '203.0.113.2' },
    { peer: '10.0.0.1', expected: '10.0.0.1' },
    { peer: '::1', forwarded: '2001:db8::9', expected: '2001:db8::9' },
    { peer: '::ffff:10.0.0.1', forwarded: '192.0.2.9', expected: '192.0.2.9' },
    { peer: '10.0.0.1', forwarded: 'invalid', expected: 'invalid', key: 'unattributed' },
    { peer: '10.0.0.1', forwarded: 'invalid, 203.0.113.2', expected: '203.0.113.2' },
  ];
  for (const item of cases) {
    const response = await app.inject({ url: '/api/v1/info', remoteAddress: item.peer,
      headers: { host: 'example.test', 'x-real-ip': '198.51.100.9',
        ...(item.forwarded ? { 'x-forwarded-for': item.forwarded } : {}) } });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { address: item.expected, real: null, key: item.key ?? item.expected });
  }
});

test('real HTTP spoofed addresses cannot reset password admission and expired windows recover', async (t) => {
  let now = 1000;
  let admitted = 0;
  const limiter = new PasswordAttemptLimiter(100, 1000, 2, 1000, { now: () => now });
  const unexpected = async (): Promise<never> => { throw new Error('Unexpected authentication operation.'); };
  const authentication = { otpAvailability: unexpected, requestOtp: unexpected, verifyOtp: unexpected,
    startBrowserFlow: unexpected, authorizeBrowserFlow: unexpected, exchangeBrowserFlow: unexpected,
    session: unexpected, logout: unexpected,
    verifyPassword: async () => { admitted += 1; return { authenticated: false }; } };
  const tenant = { ...site, site_id: '31', scope: 'site' as const, status: 'public' as const,
    address_type: 'primary' as const, site_icon_url: null, origin: site.url, path_prefix: '/' };
  const body = JSON.stringify({ identity_type: 'email', identity: 'fixture@example.test',
    password: 'fixture-only', client_type: 'mobile' });
  const app = await createApplication({ configuration: webConfiguration({ TRUSTED_PROXY_HOSTS: '' }),
    diagnosticSink: () => true, ready: async () => true,
    dispatch: (request) => routeAuthenticationOperation('verifyPassword', request, tenant, false, authentication, limiter),
    render: async () => ({ html: '', status: 200, headers: new Headers() }) });
  t.after(() => app.close());
  const address = await app.listen({ host: '127.0.0.1', port: 0 });
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const response = await fetch(`${address}/api/v1/auth/password/verify`, {
      method: 'POST', headers: { 'content-type': 'application/json',
        'x-forwarded-for': `192.0.2.${attempt}`, 'x-real-ip': `198.51.100.${attempt}` },
      body, signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, attempt <= 2 ? 200 : 429);
    const result = await response.json();
    assert.equal(admitted, Math.min(attempt, 2));
    if (attempt <= 2) assert.deepEqual(result, { authenticated: false });
    else assert.equal(result.error.code, 'password_request_limited');
    if (attempt > 2) assert.equal(response.headers.get('retry-after'), '1');
  }
  now += 1001;
  const recovered = await fetch(`${address}/api/v1/auth/password/verify`, { method: 'POST', body,
    headers: { 'content-type': 'application/json' },
    signal: AbortSignal.timeout(5000) });
  assert.equal(recovered.status, 200);
  assert.deepEqual(await recovered.json(), { authenticated: false });
  assert.equal(admitted, 3);
});

test('configuration is bounded and bootstrap script data cannot close its element', () => {
  for (const environment of [{ WEB_MAX_REQUESTS: '0' }, { WEB_PORT: '65536' }, { WEB_REQUEST_TIMEOUT_MS: 'NaN' }]) assert.throws(() => webConfiguration(environment));
  assert.throws(() => webConfiguration({ TRUSTED_PROXY_HOSTS: 'attacker.test' }));
  assert.throws(() => webConfiguration({ TRUSTED_PROXY_HOSTS: '127.0.0.1/33' }));
  assert.deepEqual(webConfiguration({ TRUSTED_PROXY_HOSTS: 'localhost,[::1]' }).trustedProxies, ['127.0.0.1', '::1', '::1']);
  assert.throws(() => liveConfiguration({ LIVE_MAX_CONNECTIONS: '4097' }));
  assert.equal(liveConfiguration({}).contentSources, 32);
  assert.equal(liveConfiguration({}).contentTimeoutMs, 5000);
  for (const environment of [{ LIVE_CONTENT_SOURCES: '0' }, { LIVE_CONTENT_SOURCES: '257' }, { LIVE_CONTENT_TIMEOUT_MS: '999' }, { LIVE_CONTENT_TIMEOUT_MS: '10001' }]) {
    assert.throws(() => liveConfiguration(environment));
  }
  const trusted = trustedProxyMatcher(['127.0.0.1', '10.0.0.0/24', '::1']);
  assert.equal(trusted('::ffff:127.0.0.1'), true);
  assert.equal(trusted('10.0.0.9'), true);
  assert.equal(trusted('10.0.1.9'), false);
  assert.equal(serializedBootstrap({ value: '</script>&' }).includes('</script>'), false);
});

test('timed-out dependency work retains admission until it settles, then recovers', async (t) => {
  let finish!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => { finish = resolve; });
  const app = await createApplication({ configuration: webConfiguration({ WEB_MAX_REQUESTS: '1', WEB_REQUEST_TIMEOUT_MS: '1000' }),
    ready: async () => true, dispatch: () => pending,
    render: async () => ({ html: '', status: 200, headers: new Headers() }) });
  t.after(() => app.close());
  const timedOut = await app.inject({ url: '/api/v1/info', headers: { host: 'example.test' } });
  assert.equal(timedOut.statusCode, 503);
  assert.equal((await app.inject({ url: '/health' })).statusCode, 503);
  finish(Response.json({}));
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal((await app.inject({ url: '/health' })).statusCode, 200);
});

test('host preserves API correlation without duplicate completion diagnostics or leaked client secrets', async (t) => {
  const records: DiagnosticRecord[] = [];
  const canonicalId = 'b9a370f7-402d-466a-8861-130d8a533840';
  const app = await createApplication({ diagnosticSink: (_level, record) => { records.push(record); }, ready: async () => { throw new Error('private database URL'); },
    dispatch: async (request) => {
      assert.equal(request.headers.get('x-request-id'), null);
      return Response.json({}, { headers: { 'X-Request-Id': canonicalId } });
    }, render: async () => { throw new Error('private credentials'); } });
  t.after(() => app.close());
  const api = await app.inject({ url: '/api/v1/private-user?token=private-token', headers: { host: 'example.test', 'x-request-id': 'forged-private-id', cookie: 'platform_session=private-session' } });
  assert.equal(api.headers['x-request-id'], canonicalId);
  assert.equal(records.some((record) => record.event === 'request_completed' && record.request_id === canonicalId), false);
  const ready = await app.inject({ url: '/ready' });
  assert.equal(ready.statusCode, 503);
  assert.equal(records.find((record) => record.event === 'readiness_failed')?.request_id, ready.headers['x-request-id']);
  assert.doesNotMatch(JSON.stringify(records), /private|forged|cookie|req"|url"|message"/u);
});

test('a failed diagnostic sink cannot fail HTTP work', async (t) => {
  const app = await createApplication({ diagnosticSink: () => { throw new Error('storage full'); }, ready: async () => true,
    dispatch: async () => Response.json({ ok: true }), render: async () => ({ html: '', status: 200, headers: new Headers() }) });
  t.after(() => app.close());
  const response = await app.inject({ url: '/api/v1/info', headers: { host: 'example.test' } });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { ok: true });
});

test('host shutdown waits for timed-out underlying work before releasing process resources', { timeout: 5000 }, async (t) => {
  const pending = Promise.withResolvers<Response>();
  const app = await createApplication({ configuration: webConfiguration({ WEB_REQUEST_TIMEOUT_MS: '1000', LOG_LEVEL: 'silent' }),
    ready: async () => true, dispatch: () => pending.promise,
    render: async () => ({ html: '', status: 200, headers: new Headers() }) });
  t.after(async () => { pending.resolve(Response.json({})); await app.close(); });
  assert.equal((await app.inject({ url: '/api/v1/info', headers: { host: 'example.test' } })).statusCode, 503);
  let closed = false;
  const stopping = app.close().then(() => { closed = true; });
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(closed, false);
  pending.resolve(Response.json({}));
  await stopping;
  assert.equal(closed, true);
});

test('garbage collection cannot erase an admitted request deadline or release pending work', { timeout: 15000 }, () => {
  const source = `import assert from 'node:assert/strict';
    import { createApplication } from './src/server/application.ts';
    import { webConfiguration } from './src/server/configuration.ts';
    const pending = Promise.withResolvers();
    const app = await createApplication({ configuration: webConfiguration({ WEB_REQUEST_TIMEOUT_MS: '1000', WEB_MAX_REQUESTS: '1', LOG_LEVEL: 'silent' }),
      ready: async () => true, dispatch: () => pending.promise, render: async () => ({ html: '', status: 200, headers: new Headers() }) });
    const timer = setInterval(() => global.gc(), 20);
    try {
      assert.equal((await app.inject({ url: '/api/v1/info', headers: { host: 'example.test' } })).statusCode, 503);
      assert.equal((await app.inject({ url: '/health' })).statusCode, 503);
      let closed = false; const closing = app.close().then(() => { closed = true; });
      await new Promise(resolve => setImmediate(resolve)); assert.equal(closed, false);
      pending.resolve(Response.json({})); await closing; assert.equal(closed, true);
    } finally { clearInterval(timer); pending.resolve(Response.json({})); await app.close(); }`;
  const environment = { ...process.env }; delete environment.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, ['--expose-gc', '--import', 'tsx', '--input-type=module', '-e', source], {
    cwd: new URL('../..', import.meta.url), env: environment, windowsHide: true, timeout: 12000, encoding: 'utf8',
  });
  assert.equal(result.error, undefined); assert.equal(result.status, 0, result.stderr);
});

test('HEAD discards a body whose provider cancellation fails without an unhandled rejection', async (t) => {
  let cancelled = 0;
  const app = await createApplication({ diagnosticSink: () => {}, ready: async () => true,
    dispatch: async () => new Response(new ReadableStream<Uint8Array>({
      cancel() { cancelled += 1; return Promise.reject(new Error('private provider shutdown failure')); },
    })), render: async () => ({ html: '', status: 200, headers: new Headers() }) });
  t.after(() => app.close());
  const response = await app.inject({ method: 'HEAD', url: '/api/v1/info', headers: { host: 'example.test' } });
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(response.statusCode, 200);
  assert.equal(response.body, '');
  assert.equal(cancelled, 1);
});

test('redirect Site APIs reach the canonical Site prefix through the listener', async (t) => {
  const { routeApiRequest } = await import('../../../api/src/http/router.ts');
  const resolutions: string[] = [];
  const app = await createApplication({ ready: async () => true, diagnosticSink: () => true,
    dispatch: (request) => routeApiRequest(request, new URL(request.url).pathname.slice('/api/v1/'.length).split('/'), {
      diagnostics: { record() {} },
      resolveTenant: async (_origin, path) => {
        resolutions.push(path);
        return { ...site, status: 'public', site_icon_url: null, scope: 'site', origin: 'http://old.example.test',
          path_prefix: '/old', url: 'https://canonical.example.test/community', address_type: 'redirect' };
      },
      authentication: { logout: async () => { throw new Error('Redirect must precede mutation.'); } } as never,
      themeAssets: { get: async () => { throw new Error('Redirect must precede content access.'); } },
    }),
    render: async () => { throw new Error('API redirects must not render.'); },
  });
  t.after(() => app.close());
  for (const method of ['GET', 'HEAD', 'POST'] as const) {
    const endpoint = method === 'POST' ? 'auth/logout' : 'theme-assets';
    const response = await app.inject({ method, url: `/old/api/v1/${endpoint}?version=2`,
      headers: { host: 'old.example.test', 'x-platform-site-path': '/forged' } });
    assert.equal(response.statusCode, 307);
    assert.equal(response.headers.location, `https://canonical.example.test/community/api/v1/${endpoint}?version=2`);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.equal(response.body, '');
  }
  assert.deepEqual(resolutions, ['/old', '/old', '/old']);
});
