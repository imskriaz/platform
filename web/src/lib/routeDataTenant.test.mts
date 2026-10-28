import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { ApiClient, queryKeys, type ApiInfo } from '@platform/api-client';
import { testSiteDesignSystem } from '../../../api/src/testing/site-design-system.mts';
import { formQueryKeys } from '@platform/forms/browser/hooks';
import type { ApplicationBootstrap } from './applicationBootstrap.ts';
import { loadApplicationRoute } from './routeData.ts';

const origin = 'https://example.test';
const ownedUser = { id: '31', email: 'owned@example.test', display_name: 'Owned actor', platform_admin: true, network_member: true, network_role: 'network_admin' as const };
const info: ApiInfo = {
  network_id: '7', network_name: 'Owned Network', site_id: '11', site_name: 'Owned Site', site_icon_url: null,
  url: origin, route_url: origin, address_type: 'primary', scope: 'site', status: 'public',
  theme_key: 'twentytwentyfive', primary_locale: 'en', browser_locale_fallback: false,
  search_engine_visibility: true, design_system: testSiteDesignSystem,
};

function fixture() {
  const bootstrap: ApplicationBootstrap = { siteBasePath: '/', initialSite: { ...info } };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  client.setQueryData(queryKeys.info, info);
  client.setQueryData(queryKeys.session, { authenticated: false });
  client.setQueryData(queryKeys.sitePresentation, { posts_per_page: 10, homepage_mode: 'posts', posts_post: null,
    privacy_policy_post: null, archive_bases: { category: 'category', tag: 'tag', author: 'author', search: 'search' } });
  client.setQueryData(queryKeys.activeLanguages, [{ locale: 'en' }]);
  client.setQueryData(queryKeys.activeThemeAssets, {});
  client.setQueryData([...queryKeys.posts, 'limit=100&offset=0&locale=en'], {
    items: [{ id: '21', slug: 'story', permalink_path: '/story' }],
  });
  client.setQueryData(queryKeys.publicPostBlocks('21'), { blocks: [], revision: 'owned' });
  client.setQueryData(queryKeys.blockTypes, { items: [] });
  client.setQueryData(formQueryKeys.publicDetail('91'), { id: '91', name: 'Owned cached form', revision: 'owned' });
  const cache = () => client.getQueryCache().getAll().map((query) => ({ hash: query.queryHash, state: query.state }));
  const request = (path = '/child/story?search=one#block-5', signal?: AbortSignal) => new Request(origin + path, { signal });
  const load = (request: Request) => loadApplicationRoute(request, '*', bootstrap, client);
  return { client, bootstrap, cache, request, load };
}

async function browser<T>(fetcher: typeof fetch, operation: (replacements: string[]) => Promise<T>, bindSession = true): Promise<T> {
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const fetchDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  const replacements: string[] = [];
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { replace: (url: string) => replacements.push(url) } } });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: async (input: string | URL | Request, init?: RequestInit) => {
    const response = await fetcher(input, init);
    if (bindSession && new URL(input instanceof Request ? input.url : input).pathname === '/api/v1/auth/session'
      && !response.headers.has('X-Platform-Network-Id') && !response.headers.has('X-Platform-Site-Id')) {
      response.headers.set('X-Platform-Network-Id', info.network_id);
      response.headers.set('X-Platform-Site-Id', info.site_id);
    }
    return response;
  } });
  try { return await operation(replacements); }
  finally {
    if (windowDescriptor) Object.defineProperty(globalThis, 'window', windowDescriptor);
    else Reflect.deleteProperty(globalThis, 'window');
    if (fetchDescriptor) Object.defineProperty(globalThis, 'fetch', fetchDescriptor);
    else Reflect.deleteProperty(globalThis, 'fetch');
  }
}

const status = (expected: number) => (error: unknown) => {
  assert.ok(error instanceof Response, 'Route failures must use an HTTP response.');
  assert.equal(error.status, expected);
  return true;
};

test('foreign Site or Network is resolved before all cached content and hands the exact URL to a fresh document', async (context) => {
  for (const destination of [{ ...info, site_id: '12' }, { ...info, network_id: '8' }]) {
    const f = fixture(); const calls: Request[] = [];
    const cacheReads = context.mock.method(f.client, 'ensureQueryData');
    try {
      await browser(async (input, init) => { calls.push(new Request(input, init)); return Response.json(destination); }, async (replacements) => {
        await assert.rejects(f.load(f.request()), status(409));
        assert.deepEqual(replacements, [origin + '/child/story?search=one#block-5']);
        assert.equal(calls.length, 1);
        assert.equal(new URL(calls[0]!.url).pathname, '/api/v1/info');
        assert.equal(calls[0]!.headers.get('X-Platform-Site-Path'), '/child/story');
        assert.equal(cacheReads.mock.callCount(), 0, 'Tenant handoff precedes even a read of the existing cache.');
        assert.deepEqual(f.cache(), [], 'The retired document cancels and clears all owned caches before handoff.');
        assert.equal(f.bootstrap.initialSite?.site_id, info.site_id);
      });
    } finally { f.client.clear(); }
  }
});

test('same-tenant wildcard navigation reuses owned content but refreshes tenant and actor identity on every route load', async () => {
  const f = fixture(); const before = f.cache().filter((entry) => entry.hash !== JSON.stringify(queryKeys.session)); let calls = 0;
  try {
    await browser(async (input) => {
      const path = new URL(String(input)).pathname;
      assert.ok(['/api/v1/info', '/api/v1/auth/session'].includes(path));
      calls++; return Response.json(path.endsWith('/session') ? { authenticated: false } : info);
    }, async (replacements) => {
      assert.equal(await f.load(f.request('/story')), null);
      assert.equal(await f.load(f.request('/story?view=again')), null);
      assert.equal(calls, 4);
      assert.deepEqual(replacements, []);
      assert.deepEqual(f.cache().filter((entry) => entry.hash !== JSON.stringify(queryKeys.session)), before);
      assert.deepEqual(f.client.getQueryData(queryKeys.session), { authenticated: false });
    });
  } finally { f.client.clear(); }
});

test('named routes and same-Site address or privacy changes hand off before reading any document cache', async (context) => {
  const destinations = [{ ...info, site_id: '12' }, { ...info, network_id: '8' },
    { ...info, route_url: origin + '/child' }, { ...info, url: 'https://new.example.test' },
    { ...info, address_type: 'redirect' }, { ...info, status: 'private' }];
  for (const route of ['', 'admin', 'admin/posts', 'login', 'forms/:formId']) {
    for (const destination of destinations) {
      const f = fixture();
      const cacheReads = context.mock.method(f.client, 'ensureQueryData');
      try {
        await browser(async () => Response.json(destination), async (replacements) => {
          const request = f.request('/' + route.replace(':formId', '91'));
          await assert.rejects(loadApplicationRoute(request, route, f.bootstrap, f.client), status(409));
          assert.deepEqual(replacements, [request.url]);
          assert.equal(cacheReads.mock.callCount(), 0);
          assert.deepEqual(f.cache(), []);
        });
      } finally { f.client.clear(); }
    }
  }
});

test('missing bootstrap scope and paths outside the document Site fail before transport or cache reads', async (context) => {
  for (const missing of [false, true]) {
    const f = fixture(); const before = f.cache();
    if (missing) delete f.bootstrap.initialSite;
    else f.bootstrap.siteBasePath = '/owned';
    const cacheReads = context.mock.method(f.client, 'ensureQueryData');
    try {
      await browser(async () => { assert.fail('Invalid document scope must not dispatch.'); }, async (replacements) => {
        await assert.rejects(f.load(f.request('/other/story')), status(missing ? 503 : 404));
        assert.equal(cacheReads.mock.callCount(), 0);
        assert.deepEqual(replacements, []);
        assert.deepEqual(f.cache(), before);
      });
    } finally { f.client.clear(); }
  }
});

test('expired and changed actors cannot consume another actor private cached routes', async (context) => {
  for (const session of [{ authenticated: false }, { authenticated: true, user: { ...ownedUser, id: '32' } },
    { authenticated: true, user: { ...ownedUser, platform_admin: false } },
    { authenticated: true, user: { ...ownedUser, network_role: 'member' } },
    { authenticated: true, user: { ...ownedUser, network_member: false } }]) {
    const f = fixture();
    f.client.setQueryData(queryKeys.session, { authenticated: true, user: ownedUser });
    const calls: string[] = [];
    const cacheReads = context.mock.method(f.client, 'ensureQueryData');
    try {
      await browser(async (input) => {
        const path = new URL(String(input)).pathname; calls.push(path);
        return Response.json(path.endsWith('/session') ? session : info);
      }, async (replacements) => {
        await assert.rejects(f.load(f.request('/story')), status(409));
        assert.deepEqual(calls, ['/api/v1/info', '/api/v1/auth/session']);
        assert.equal(cacheReads.mock.callCount(), 0);
        assert.deepEqual(replacements, [origin + '/story']);
        assert.deepEqual(f.cache(), []);
      });
    } finally { f.client.clear(); }
  }
});

test('session tenant bindings detect a remap between otherwise matching info probes even for the same actor', async (context) => {
  const scopes: HeadersInit[] = [
    { 'X-Platform-Network-Id': info.network_id, 'X-Platform-Site-Id': '12' },
    { 'X-Platform-Network-Id': '8', 'X-Platform-Site-Id': info.site_id },
    { 'X-Platform-Network-Id': info.network_id }, {},
  ];
  for (const headers of scopes) {
    const f = fixture(); const calls: string[] = [];
    const cacheReads = context.mock.method(f.client, 'ensureQueryData');
    try {
      await browser(async (input) => {
        const path = new URL(String(input)).pathname; calls.push(path);
        return path.endsWith('/session') ? Response.json({ authenticated: false }, { headers }) : Response.json(info);
      }, async (replacements) => {
        await assert.rejects(f.load(f.request('/story')), status(409));
        assert.deepEqual(calls, ['/api/v1/info', '/api/v1/auth/session']);
        assert.equal(cacheReads.mock.callCount(), 0);
        assert.deepEqual(f.cache(), []);
        assert.deepEqual(replacements, [origin + '/story']);
      }, false);
    } finally { f.client.clear(); }
  }
});

test('offline, denied or incomplete fresh sessions never fall back to a cached authenticated actor', async (context) => {
  for (const fetchSession of [async () => { throw new Error('Offline'); },
    async () => Response.json({ error: { code: 'authentication_required', message: 'Denied' } }, { status: 401 }),
    async () => Response.json({})]) {
    const f = fixture(); f.client.setQueryData(queryKeys.session, { authenticated: true, user: ownedUser });
    const before = f.cache();
    const cacheReads = context.mock.method(f.client, 'ensureQueryData');
    try {
      await browser(async (input) => new URL(String(input)).pathname.endsWith('/session') ? fetchSession() : Response.json(info), async (replacements) => {
        await assert.rejects(f.load(f.request('/story')), (error: unknown) => error instanceof Response && [404, 503].includes(error.status));
        assert.equal(cacheReads.mock.callCount(), 0);
        assert.deepEqual(replacements, []);
        assert.deepEqual(f.cache(), before);
      });
    } finally { f.client.clear(); }
  }
});

test('reconnect requires a successful fresh session and cancelled session delivery cannot hand off', async (context) => {
  const f = fixture(); const controller = new AbortController();
  const before = f.cache(); const reason = new DOMException('Newer route owns navigation', 'AbortError');
  const cacheReads = context.mock.method(f.client, 'ensureQueryData');
  let release!: (response: Response) => void; let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const response = new Promise<Response>((resolve) => { release = resolve; });
  try {
    await browser(async (input) => {
      if (!new URL(String(input)).pathname.endsWith('/session')) return Response.json(info);
      entered(); return response;
    }, async (replacements) => {
      const cancelled = assert.rejects(f.load(f.request('/story', controller.signal)), (error: unknown) => error === reason);
      await started; controller.abort(reason);
      release(Response.json({ authenticated: true, user: ownedUser }));
      await cancelled;
      assert.equal(cacheReads.mock.callCount(), 0);
      assert.deepEqual(f.cache(), before);
      assert.deepEqual(replacements, []);
    });
    await browser(async (input) => Response.json(new URL(String(input)).pathname.endsWith('/session') ? { authenticated: false } : info), async (replacements) => {
      assert.equal(await f.load(f.request('/story')), null);
      assert.deepEqual(replacements, []);
    });
  } finally { release?.(Response.json({ authenticated: false })); f.client.clear(); }
});

test('malformed matching or foreign info fails closed without replacing the document or consulting old content', async (context) => {
  for (const value of [null, { site_id: info.site_id, network_id: info.network_id }, { ...info, design_system: {} },
    { ...info, site_id: 12 }, { ...info, primary_locale: 'unsupported_locale' }]) {
    const f = fixture(); const before = f.cache(); let calls = 0;
    const cacheReads = context.mock.method(f.client, 'ensureQueryData');
    try {
      await browser(async () => { calls++; return Response.json(value); }, async (replacements) => {
        await assert.rejects(f.load(f.request()), status(503));
        assert.equal(calls, 1);
        assert.equal(cacheReads.mock.callCount(), 0);
        assert.deepEqual(replacements, []);
        assert.deepEqual(f.cache(), before);
      });
    } finally { f.client.clear(); }
  }
});

test('missing, denied, offline and partial tenant reads expose only recovery errors and leave owned cache intact', async (context) => {
  const cases: { fetcher: typeof fetch; expected: number }[] = [
    ...[401, 403, 404, 503, 504].map((code) => ({ fetcher: async () => Response.json({ error: { code: 'unavailable', message: 'Private diagnostic' } }, { status: code }), expected: code < 500 ? 404 : 503 })),
    { fetcher: async () => { throw new Error('Private network diagnostic'); }, expected: 503 },
    { fetcher: async () => new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('{')); controller.error(new Error('Private stream diagnostic')); } }), { headers: { 'content-type': 'application/json' } }), expected: 503 },
  ];
  for (const entry of cases) {
    const f = fixture(); const before = f.cache();
    const cacheReads = context.mock.method(f.client, 'ensureQueryData');
    try {
      await browser(entry.fetcher, async (replacements) => {
        await assert.rejects(f.load(f.request()), (error: unknown) => status(entry.expected)(error) && error instanceof Response && error.body === null);
        assert.equal(cacheReads.mock.callCount(), 0);
        assert.deepEqual(replacements, []);
        assert.deepEqual(f.cache(), before);
      });
    } finally { f.client.clear(); }
  }
});

test('cancelling before or during an uncooperative tenant probe cannot hand off or publish late foreign content', async (context) => {
  for (const during of [false, true]) {
    const f = fixture(); const before = f.cache(); const controller = new AbortController();
    const cacheReads = context.mock.method(f.client, 'ensureQueryData');
    const reason = new DOMException('Owned route cancelled', 'AbortError');
    let resolveResponse!: (response: Response) => void, started!: () => void;
    const entered = new Promise<void>((resolve) => { started = resolve; });
    const response = new Promise<Response>((resolve) => { resolveResponse = resolve; });
    let calls = 0;
    try {
      await browser(async () => { calls++; started(); return response; }, async (replacements) => {
        if (!during) controller.abort(reason);
        const rejected = assert.rejects(f.load(f.request(undefined, controller.signal)), (error: unknown) => error === reason);
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          if (during) {
            await Promise.race([entered, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Probe did not start.')), 500); })]);
            controller.abort(reason);
          }
          resolveResponse(Response.json({ ...info, site_id: '12' }));
          await rejected;
          await new Promise<void>((resolve) => setImmediate(resolve));
          assert.equal(calls, during ? 1 : 0);
          assert.equal(cacheReads.mock.callCount(), 0);
          assert.deepEqual(replacements, []);
          assert.deepEqual(f.cache(), before);
        } finally { clearTimeout(timer); resolveResponse(Response.json(info)); }
      });
    } finally { f.client.clear(); }
  }
});

test('cancellation after validated delivery but before the route resumes prevents both same-tenant cache reads and foreign handoff', async (context) => {
  for (const destination of [info, { ...info, site_id: '12' }]) {
    const f = fixture(); const before = f.cache(); const controller = new AbortController();
    const reason = new DOMException('A newer navigation owns the document', 'AbortError');
    const cacheReads = context.mock.method(f.client, 'ensureQueryData');
    const original = ApiClient.prototype.request;
    const probe = context.mock.method(ApiClient.prototype, 'request', async function <T>(this: ApiClient, path: string, options?: RequestInit): Promise<T> {
      const value = await original.call(this, path, options) as T;
      if (path === '/api/v1/info') controller.abort(reason);
      return value;
    });
    try {
      await browser(async () => Response.json(destination), async (replacements) => {
        await assert.rejects(f.load(f.request(undefined, controller.signal)), (error: unknown) => error === reason);
        assert.equal(cacheReads.mock.callCount(), 0);
        assert.deepEqual(replacements, []);
        assert.deepEqual(f.cache(), before);
      });
    } finally { probe.mock.restore(); f.client.clear(); }
  }
});
