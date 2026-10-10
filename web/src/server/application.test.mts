import assert from 'node:assert/strict';
import test from 'node:test';
import { createApplication } from './application.ts';
import { liveConfiguration, trustedProxyMatcher, webConfiguration } from './configuration.ts';
import { serializedBootstrap } from './document.ts';
import type { DiagnosticRecord } from '@platform/api';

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

test('rejects over-limit bodies and drains request admission after errors', async (t) => {
  const app = await createApplication({ configuration: webConfiguration({ WEB_MAX_BODY_BYTES: '1024', WEB_MAX_REQUESTS: '1' }), ready: async () => true,
    dispatch: async () => { throw new Error('protected diagnostic'); }, render: async () => { throw new Error('protected diagnostic'); } });
  t.after(() => app.close());
  const response = await app.inject({ method: 'POST', url: '/api/v1/example', headers: { host: 'example.test', 'content-type': 'text/plain' }, payload: 'x'.repeat(1025) });
  assert.equal(response.statusCode, 413);
  assert.doesNotMatch(response.body, /protected diagnostic/);
  assert.equal((await app.inject({ url: '/health' })).statusCode, 200);
});

test('untrusted peers cannot choose the request scheme through forwarded headers', async (t) => {
  let protocol: string | undefined;
  const app = await createApplication({ ready: async () => true, dispatch: async (request) => { protocol = new URL(request.url).protocol; return Response.json({}); },
    render: async () => ({ html: '', status: 200, headers: new Headers() }) });
  t.after(() => app.close());
  await app.inject({ url: '/api/v1/info', remoteAddress: '203.0.113.1', headers: { host: 'example.test', 'x-forwarded-proto': 'https' } });
  assert.equal(protocol, 'http:');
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

test('host shutdown waits for timed-out underlying work before releasing process resources', async () => {
  const pending = Promise.withResolvers<Response>();
  const app = await createApplication({ configuration: webConfiguration({ WEB_REQUEST_TIMEOUT_MS: '1000', LOG_LEVEL: 'silent' }),
    ready: async () => true, dispatch: () => pending.promise,
    render: async () => ({ html: '', status: 200, headers: new Headers() }) });
  assert.equal((await app.inject({ url: '/api/v1/info', headers: { host: 'example.test' } })).statusCode, 503);
  let closed = false;
  const stopping = app.close().then(() => { closed = true; });
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(closed, false);
  pending.resolve(Response.json({}));
  await stopping;
  assert.equal(closed, true);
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
