import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { ApiClient, queryKeys, type ApiInfo } from '@platform/api-client';
import { testSiteDesignSystem } from '../../../api/src/testing/site-design-system.mts';
import { formQueryKeys } from '../features/forms/hooks.ts';
import type { ApplicationBootstrap } from './applicationBootstrap.ts';
import { loadApplicationRoute } from './routeData.ts';

const origin = 'https://example.test';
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

async function browser<T>(fetcher: typeof fetch, operation: (replacements: string[]) => Promise<T>): Promise<T> {
  const windowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const fetchDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  const replacements: string[] = [];
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { replace: (url: string) => replacements.push(url) } } });
  Object.defineProperty(globalThis, 'fetch', { configurable: true, value: fetcher });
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
    const f = fixture(); const before = f.cache(); const calls: Request[] = [];
    const cacheReads = context.mock.method(f.client, 'ensureQueryData');
    try {
      await browser(async (input, init) => { calls.push(new Request(input, init)); return Response.json(destination); }, async (replacements) => {
        await assert.rejects(f.load(f.request()), status(409));
        assert.deepEqual(replacements, [origin + '/child/story?search=one#block-5']);
        assert.equal(calls.length, 1);
        assert.equal(new URL(calls[0]!.url).pathname, '/api/v1/info');
        assert.equal(calls[0]!.headers.get('X-Platform-Site-Path'), '/child/story');
        assert.equal(cacheReads.mock.callCount(), 0, 'Tenant handoff precedes even a read of the existing cache.');
        assert.deepEqual(f.cache(), before, 'No foreign definition, localization or presentation enters the old document cache.');
        assert.equal(f.bootstrap.initialSite?.site_id, info.site_id);
      });
    } finally { f.client.clear(); }
  }
});

test('same-tenant wildcard navigation reuses owned content but probes tenant identity on every route load', async () => {
  const f = fixture(); const before = f.cache(); let calls = 0;
  try {
    await browser(async (input) => { assert.equal(new URL(String(input)).pathname, '/api/v1/info'); calls++; return Response.json(info); }, async (replacements) => {
      assert.equal(await f.load(f.request('/story')), null);
      assert.equal(await f.load(f.request('/story?view=again')), null);
      assert.equal(calls, 2);
      assert.deepEqual(replacements, []);
      assert.deepEqual(f.cache(), before);
    });
  } finally { f.client.clear(); }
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
