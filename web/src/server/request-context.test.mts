import assert from 'node:assert/strict';
import test from 'node:test';
import { boundedJson, resolveWebContext, internalApiRequest } from './request-context.ts';

const site = { network_id: '1', network_name: 'Network', site_id: '2', site_name: 'Site',
  url: 'https://example.test/community', route_url: 'https://example.test/community', address_type: 'primary', status: 'public', theme_key: 'community', primary_locale: 'bn', search_engine_visibility: false };
const request = (path: string) => new Request(`https://example.test/community${path}`, { headers: { host: 'example.test', cookie: 'platform_session=opaque' } });
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: {
  'X-Platform-Network-Id': site.network_id, 'X-Platform-Site-Id': site.site_id,
} });

test('redirect addresses preserve the application path and query while targeting the primary URL', async () => {
  const result = await resolveWebContext(new Request('https://old.example.test/old/admin?section=address', { headers: { host: 'old.example.test' } }), async () => json({ ...site, route_url: 'https://old.example.test/old', address_type: 'redirect' }), 65536);
  assert.ok(result instanceof Response);
  assert.equal(result.status, 307);
  assert.equal(result.headers.get('location'), 'https://example.test/community/admin?section=address');
});

test('alias addresses render in their own path prefix rather than the primary URL prefix', async () => {
  const result = await resolveWebContext(new Request('https://old.example.test/old/members', { headers: { host: 'old.example.test' } }), async () => json({ ...site, route_url: 'https://old.example.test/old', address_type: 'alias' }), 65536);
  assert.ok(!(result instanceof Response));
  assert.equal(result.applicationPath, '/members');
  assert.equal(result.bootstrap.siteBasePath, '/old');
});

test('cancelled context reads release stalled streams without awaiting their cancel handler', { timeout: 2000 }, async () => {
  let cancelled = false;
  const response = new Response(new ReadableStream<Uint8Array>({ cancel() {
    cancelled = true; return new Promise<void>(() => {});
  } }));
  await assert.rejects(() => boundedJson(response, 1024, AbortSignal.timeout(10)));
  assert.equal(cancelled, true);
});

test('derives Site scope from canonical API and preserves original path/cookie for internal calls', async () => {
  const result = await resolveWebContext(request('/members'), async (value) => {
    assert.equal(value.headers.get('x-platform-site-path'), '/community/members');
    assert.equal(value.headers.get('cookie'), 'platform_session=opaque');
    return json(site);
  }, 65536);
  assert.ok(!(result instanceof Response));
  assert.equal(result.bootstrap.siteBasePath, '/community');
  assert.equal(result.bootstrap.initialLocale, 'bn');
  assert.equal(result.applicationPath, '/members');
});

test('redirects private pages to scoped login and preserves query; denied admin stays 404', async () => {
  const dispatch = async (value: Request) => new URL(value.url).pathname === '/api/v1/info' ? json({ ...site, status: 'private' }) : json({ authenticated: false });
  const result = await resolveWebContext(request('/members?search=sample'), dispatch, 65536);
  assert.ok(result instanceof Response);
  assert.equal(result.status, 303);
  assert.equal(new URL(result.headers.get('location')!).searchParams.get('next'), '/members?search=sample');
  const admin = await resolveWebContext(request('/admin/platform'), async (value) => new URL(value.url).pathname === '/api/v1/info' ? json(site) : json({}, 403), 65536);
  assert.ok(!(admin instanceof Response));
  assert.equal(admin.denied, true);
});

test('a private page denies a session resolved against a different or missing tenant', async () => {
  const scopes: HeadersInit[] = [{ 'X-Platform-Network-Id': '9', 'X-Platform-Site-Id': site.site_id },
    { 'X-Platform-Network-Id': site.network_id, 'X-Platform-Site-Id': '9' }, {}];
  for (const headers of scopes) {
    const result = await resolveWebContext(request('/members'), async (value) =>
      new URL(value.url).pathname.endsWith('/info') ? json({ ...site, status: 'private' })
        : Response.json({ authenticated: true }, { headers }), 65536);
    assert.ok(result instanceof Response);
    assert.equal(result.status, 503);
  }
});

test('fails closed for unavailable, malformed, and oversized context responses', async () => {
  for (const response of [json({}, 503), json({}), new Response('x'.repeat(65537))]) {
    const result = await resolveWebContext(request('/'), async () => response, 65536);
    assert.ok(result instanceof Response);
    assert.equal(result.status, 503);
  }
});

test('successful exchange completes before render and forwards all cookies without unsafe redirects', async () => {
  const result = await resolveWebContext(request('/login?handoff=exchange&code=code&state=state'), async (value) => {
    if (new URL(value.url).pathname === '/api/v1/info') return json(site);
    assert.equal(value.headers.get('origin'), 'https://example.test');
    assert.deepEqual(await value.json(), { code: 'code', state: 'state' });
    return Response.json({ return_path: '//attacker.test' }, { headers: { 'Set-Cookie': 'platform_session=opaque; HttpOnly; Secure' } });
  }, 65536);
  assert.ok(result instanceof Response);
  assert.equal(result.status, 303);
  assert.equal(new URL(result.headers.get('location')!).host, 'example.test');
  assert.equal(result.headers.getSetCookie().length, 1);
});

test('internal requests discard forged context and forward only the authentication boundary', () => {
  const source = new Request('https://example.test/community/login', { headers: { host: 'example.test', 'x-platform-site-context': 'forged', 'x-platform-admin-environment': 'forged', cookie: 'platform_session=opaque' } });
  const result = internalApiRequest(source, '/api/v1/info');
  assert.equal(result.headers.get('x-platform-site-context'), null);
  assert.equal(result.headers.get('x-platform-admin-environment'), null);
  assert.equal(result.headers.get('x-platform-site-path'), '/community/login');
});
