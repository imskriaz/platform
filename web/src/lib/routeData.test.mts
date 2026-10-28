import test from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient, QueryObserver, type FetchQueryOptions, type QueryKey } from '@tanstack/react-query';
import { queryKeys, type ApiInfo, type PublishedPostPage, type PublicBlockTree } from '@platform/api-client';
import { acceptedLanguages, loadApplicationRoute, type ApiDispatcher } from './routeData.ts';
import { retireApplicationQueryClient, type ApplicationBootstrap } from './applicationBootstrap.ts';
import { applicationKeys } from '../extensions/application-api.ts';

function publishedPage(items: Array<Partial<PublishedPostPage['items'][number]>>): PublishedPostPage {
  const date = '2026-01-01T00:00:00Z';
  return { items: items.map(item => ({ id: '1', post_type: 'page', template_key: 'default', comments_enabled: false, source_site_id: '1', locale: 'bn',
    title: 'Story', slug: 'story', permalink_path: '/story', body_markdown: 'Story', category_term_ids: [], tag_term_ids: [], status: 'published', visibility: 'public',
    published_at: date, created_at: date, updated_at: date, ...item })), page: { limit: 100, offset: 0, total: items.length } };
}
const publicBlocks = (post_id: string): PublicBlockTree => ({ post_id, blocks: [], revision: 'a'.repeat(43), content_mode: 'blocks' });

function fixture(overrides: Partial<ApiInfo> = {}) {
  const bootstrap: ApplicationBootstrap = { siteBasePath: '/association', initialSite: { site_name: 'Association', primary_locale: 'en', browser_locale_fallback: true, status: 'active', ...overrides } as ApiInfo };
  const calls: Request[] = [];
  const responses: Record<string, unknown> = {
    '/api/v1/auth/session': { authenticated: false },
    '/api/v1/admin/environment': { user: { id: '31', email: 'admin@example.test', display_name: 'Admin', platform_admin: false, network_member: true },
      network_id: '7', network_name: 'Network', site_id: '11', site_name: 'Site', site_url: 'https://example.test/association',
      site_icon_url: null, platform_url: null, platform_admin: false, network_admin: false, site_admin: true, platform_site: false, multisite: true },
    '/api/v1/extensions': { items: [] },
    '/api/v1/presentation': { posts_per_page: 10, homepage_mode: 'posts', archive_bases: { category: 'category', tag: 'tag', author: 'author', search: 'search' } },
    '/api/v1/languages': [{ locale: 'en', path_segment: 'en' }, { locale: 'bn', path_segment: 'bn' }],
    '/api/v1/languages/bn/catalog': { locale: 'bn', text_domain: 'platform', plural_forms: 'nplurals=2; plural=(n != 1);', messages: {} },
    '/api/v1/theme-assets': {},
    '/api/v1/blocks/types': { items: [] },
    '/api/v1/posts': publishedPage([{}]),
    '/api/v1/posts/1/blocks': publicBlocks('1'),
  };
  const dispatch: ApiDispatcher = async (request) => {
    calls.push(request);
    const value = responses[new URL(request.url).pathname];
    return value === undefined ? new Response(null, { status: 404 }) : Response.json(value);
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const request = (path = '/association/story') => new Request(`https://example.test${path}`, { headers: { cookie: 'test-session=opaque', host: 'example.test', 'accept-language': 'bn-BD,en;q=0.8' } });
  return { bootstrap, calls, responses, dispatch, client, request };
}

test('denied direct-entry keeps original route identity and does not read protected authorities', async () => {
  const f = fixture();
  try {
    f.bootstrap.deniedPath = '/association/admin/platform/plugins';
    await assert.rejects(loadApplicationRoute(f.request(f.bootstrap.deniedPath), 'admin/platform/plugins', f.bootstrap, f.client, f.dispatch),
      (error: unknown) => error instanceof Response && error.status === 404);
    assert.equal(f.calls.length, 0);
    await loadApplicationRoute(f.request('/association/story'), '*', f.bootstrap, f.client, f.dispatch);
    assert.ok(f.calls.length > 0);
  } finally { f.client.clear(); }
});

test('fresh permission probes belong to their navigation and never inherit another request cancellation', { timeout: 10000 }, async () => {
  const f = fixture(); const controller = new AbortController();
  const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  const reason = new Error('Older navigation cancelled'); let reads = 0;
  const dispatch: ApiDispatcher = async request => {
    if (new URL(request.url).pathname === '/api/v1/admin/environment' && reads++ === 0) { entered.resolve(); await release.promise; }
    return f.dispatch(request);
  };
  try {
    const first = assert.rejects(loadApplicationRoute(new Request(f.request('/association/admin/forms/1'), { signal: controller.signal }), 'admin/forms/:formId', f.bootstrap, f.client, dispatch), error => error === reason);
    await entered.promise;
    const second = loadApplicationRoute(f.request('/association/admin/forms/1'), 'admin/forms/:formId', f.bootstrap, f.client, dispatch);
    controller.abort(reason);
    await first;
    assert.equal(await second, null);
    assert.equal(reads, 2);
    assert.deepEqual(f.client.getQueryData(queryKeys.adminEnvironment), f.responses['/api/v1/admin/environment']);
  } finally { release.resolve(); f.client.clear(); }
});

test('cancelled permission delivery cannot publish authorization or start later reads', async () => {
  const f = fixture(); const controller = new AbortController(); const reason = new Error('Permission owner changed');
  const dispatch: ApiDispatcher = async request => {
    const result = await f.dispatch(request);
    if (new URL(request.url).pathname === '/api/v1/admin/environment') controller.abort(reason);
    return result;
  };
  try {
    await assert.rejects(loadApplicationRoute(new Request(f.request('/association/admin/forms/1'), { signal: controller.signal }), 'admin/forms/:formId', f.bootstrap, f.client, dispatch), error => error === reason);
    assert.equal(f.client.getQueryData(queryKeys.adminEnvironment), undefined);
    assert.deepEqual(f.calls.map(request => new URL(request.url).pathname), ['/api/v1/admin/environment']);
  } finally { f.client.clear(); }
});

async function heldRouteRead(endpoint: string, key: QueryKey, customHash = false) {
  const f = fixture();
  f.client.setDefaultOptions({ queries: { retry: false, gcTime: Infinity, ...(customHash ? { queryKeyHashFn: (key: QueryKey) => JSON.stringify(['owned', key]) } : {}) } });
  await loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, f.dispatch);
  f.client.removeQueries({ queryKey: key, exact: true });
  const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  const signals: AbortSignal[] = [], bootstraps: ApplicationBootstrap[] = [];
  let failNextReply = false;
  const dispatch: ApiDispatcher = async request => {
    if (new URL(request.url).pathname !== endpoint) return f.dispatch(request);
    signals.push(request.signal); entered.resolve();
    await release.promise;
    if (failNextReply) { failNextReply = false; return Response.json({ error: { code: 'api_unavailable', message: 'Try again.' } }, { status: 503 }); }
    return Response.json(f.responses[endpoint]);
  };
  const load = (signal: AbortSignal) => {
    const bootstrap = { ...f.bootstrap, initialLocale: 'en' }; bootstraps.push(bootstrap);
    return loadApplicationRoute(new Request(f.request(), { signal }), '*', bootstrap, f.client, dispatch);
  };
  return { ...f, key, signals, bootstraps, entered: entered.promise, release: () => release.resolve(), failNextReply: () => { failNextReply = true; }, load };
}

test('a surviving navigation can retry public Blocks after the original navigation leaves', { timeout: 10000 }, async () => {
  const f = await heldRouteRead('/api/v1/posts/1/blocks', queryKeys.publicPostBlocks('1'));
  const controllers = [new AbortController(), new AbortController()]; const reason = new Error('Original navigation left');
  const first = assert.rejects(f.load(controllers[0]!.signal), error => error === reason);
  const second = f.load(controllers[1]!.signal);
  try {
    await f.entered; await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(f.client.getQueryCache().find({ queryKey: f.key, exact: true })!.getObserversCount(), 2);
    controllers[0]!.abort(reason); await first;
    f.failNextReply(); f.release(); assert.equal(await second, null);
    assert.equal(f.signals.length, 2); assert.ok(f.signals.every(signal => !signal.aborted));
    assert.deepEqual(f.client.getQueryData(f.key), f.responses['/api/v1/posts/1/blocks']);
  } finally { controllers.forEach(controller => controller.abort(reason)); f.release(); await Promise.allSettled([first, second]); f.client.clear(); }
});

test('optional owner catalog fallback cannot turn a cancelled Plugin navigation into success', { timeout: 10000 }, async () => {
  const f = fixture(); const controller = new AbortController(); const reason = new Error('Plugin navigation left');
  const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>(); let transportSignal: AbortSignal | undefined;
  f.responses['/api/v1/extensions/text-analysis/descriptor'] = { text_domain: 'text-analysis' };
  f.responses['/api/v1/extensions/text-analysis/settings'] = { revision: 'a'.repeat(64), values: {}, locale: null, primary_locale: 'en', fields: {} };
  const dispatch: ApiDispatcher = async request => {
    if (new URL(request.url).searchParams.get('text_domain') !== 'text-analysis') return f.dispatch(request);
    transportSignal = request.signal; entered.resolve(); await release.promise;
    return Response.json({ ...f.responses['/api/v1/languages/bn/catalog'] as object, text_domain: 'text-analysis' });
  };
  const route = assert.rejects(loadApplicationRoute(new Request(f.request('/association/admin/extensions/text-analysis'), { signal: controller.signal }),
    'admin/extensions/:pluginKey', f.bootstrap, f.client, dispatch), error => error === reason);
  try {
    await entered.promise; controller.abort(reason); await route;
    assert.equal(transportSignal?.aborted, true);
    release.resolve(); await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(f.client.getQueryData(queryKeys.languageCatalog('bn', 'text-analysis')), undefined);
  } finally { controller.abort(reason); release.resolve(); await Promise.allSettled([route]); f.client.clear(); }
});

for (const [endpoint, key] of [['/api/v1/languages', queryKeys.activeLanguages], ['/api/v1/posts/1/blocks', queryKeys.publicPostBlocks('1')]] as const) {
  for (const cancelled of [0, 1]) test(`overlapping ${endpoint} navigation cancels only waiter ${cancelled} and keeps one shared read`, { timeout: 10000 }, async () => {
    const f = await heldRouteRead(endpoint, key, cancelled === 1);
    const controllers = [new AbortController(), new AbortController()]; const reason = new Error('One navigation left');
    const results = controllers.map(controller => f.load(controller.signal));
    const rejected = assert.rejects(results[cancelled]!, error => error === reason);
    try {
      await f.entered;
      await new Promise<void>(resolve => setImmediate(resolve));
      assert.equal(f.client.getQueryCache().find({ queryKey: key, exact: true })!.getObserversCount(), 2);
      controllers[cancelled]!.abort(reason);
      await rejected;
      assert.equal(f.signals.length, 1);
      assert.equal(f.signals[0]!.aborted, false, 'The remaining navigation still owns the shared transport.');
      f.release();
      assert.equal(await results[1 - cancelled], null);
      assert.deepEqual(f.client.getQueryData(key), f.responses[endpoint]);
      if (endpoint === '/api/v1/languages') assert.equal(f.bootstraps[cancelled]!.initialLocale, 'en');
    } finally { controllers.forEach(controller => controller.abort(reason)); f.release(); await Promise.allSettled(results); f.client.clear(); }
  });

  test(`all abandoned ${endpoint} waiters cancel transport and cannot cache an uncooperative late reply`, { timeout: 10000 }, async () => {
    const f = await heldRouteRead(endpoint, key); const controllers = [new AbortController(), new AbortController()];
    const reason = new Error('All navigation owners left'); const results = controllers.map(controller => f.load(controller.signal));
    const rejected = results.map(result => assert.rejects(result, error => error === reason));
    try {
      await f.entered;
      await new Promise<void>(resolve => setImmediate(resolve));
      assert.equal(f.client.getQueryCache().find({ queryKey: key, exact: true })!.getObserversCount(), 2);
      controllers.forEach(controller => controller.abort(reason));
      await Promise.all(rejected);
      assert.equal(f.signals.length, 1); assert.equal(f.signals[0]!.aborted, true);
      f.release(); await new Promise<void>(resolve => setImmediate(resolve));
      assert.equal(f.client.getQueryData(key), undefined);
      assert.equal(f.signals.length, 1, 'Cancelled public reads cannot start another retry.');
    } finally { controllers.forEach(controller => controller.abort(reason)); f.release(); await Promise.allSettled(results); f.client.clear(); }
  });
}

test('a third navigation can retain a shared read after both earlier owners leave', { timeout: 10000 }, async () => {
  const f = await heldRouteRead('/api/v1/languages', queryKeys.activeLanguages); const controllers = Array.from({ length: 3 }, () => new AbortController());
  const reason = new Error('Earlier owner left'); const first = f.load(controllers[0]!.signal); const firstRejected = assert.rejects(first, error => error === reason);
  const second = f.load(controllers[1]!.signal); const secondRejected = assert.rejects(second, error => error === reason);
  let third: Promise<null> | undefined;
  try {
    await f.entered;
    await new Promise<void>(resolve => setImmediate(resolve));
    controllers[0]!.abort(reason); await firstRejected;
    third = f.load(controllers[2]!.signal);
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(f.client.getQueryCache().find({ queryKey: f.key, exact: true })!.getObserversCount(), 2);
    controllers[1]!.abort(reason); await secondRejected;
    assert.equal(f.signals.length, 1); assert.equal(f.signals[0]!.aborted, false);
    f.release(); assert.equal(await third, null);
  } finally { controllers.forEach(controller => controller.abort(reason)); f.release(); await Promise.allSettled([first, second, ...(third ? [third] : [])]); f.client.clear(); }
});

for (const leaving of ['view', 'navigation'] as const) test(`shared queries survive the ${leaving} consumer leaving while the other remains`, { timeout: 10000 }, async () => {
  const f = await heldRouteRead('/api/v1/languages', queryKeys.activeLanguages); const controller = new AbortController(); const reason = new Error('Navigation changed');
  const route = f.load(controller.signal); const routeResult = leaving === 'navigation' ? assert.rejects(route, error => error === reason) : route;
  let unsubscribe = () => {};
  try {
    await f.entered;
    const value = Promise.withResolvers<unknown>();
    const observer = new QueryObserver<unknown>(f.client, { queryKey: f.key, retry: false, refetchOnMount: false,
      queryFn: async () => { throw new Error('The existing transport must remain shared.'); } });
    unsubscribe = observer.subscribe(result => { if (result.data !== undefined) value.resolve(result.data); });
    if (leaving === 'view') unsubscribe(); else { controller.abort(reason); await routeResult; }
    assert.equal(f.signals.length, 1); assert.equal(f.signals[0]!.aborted, false);
    f.release();
    if (leaving === 'view') assert.equal(await routeResult, null);
    else assert.deepEqual(await value.promise, f.responses['/api/v1/languages']);
    assert.deepEqual(f.client.getQueryData(f.key), f.responses['/api/v1/languages']);
  } finally { controller.abort(reason); unsubscribe(); f.release(); await Promise.allSettled([route, routeResult]); f.client.clear(); }
});

test('retiring a document cancels its shared reads and prevents later cache or locale publication', { timeout: 10000 }, async () => {
  const f = await heldRouteRead('/api/v1/languages', queryKeys.activeLanguages); const controller = new AbortController();
  const route = assert.rejects(f.load(controller.signal), (error: unknown) => error instanceof Response && error.status === 409);
  try {
    await f.entered; retireApplicationQueryClient(f.client); await route;
    assert.equal(f.signals[0]!.aborted, true);
    f.release(); await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(f.client.getQueryCache().getAll().length, 0);
    assert.equal(f.bootstraps[0]!.initialLocale, 'en');
    await assert.rejects(f.load(new AbortController().signal), (error: unknown) => error instanceof Response && error.status === 409);
    assert.equal(f.signals.length, 1);
  } finally { controller.abort(); f.release(); await Promise.allSettled([route]); f.client.clear(); }
});

test('cancellation while awaiting a warm cache hit cannot publish its locale or remove saved data', async context => {
  const f = fixture(); const controller = new AbortController(); const reason = new Error('Warm route cancelled');
  try {
    await loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, f.dispatch);
    const before = f.client.getQueryData(queryKeys.activeLanguages); const ensure = f.client.ensureQueryData.bind(f.client);
    context.mock.method(f.client, 'ensureQueryData', (options: FetchQueryOptions<unknown>) => {
      const value = ensure(options);
      if (JSON.stringify(options.queryKey) === JSON.stringify(queryKeys.activeLanguages)) queueMicrotask(() => controller.abort(reason));
      return value;
    });
    f.bootstrap.initialLocale = 'en';
    await assert.rejects(loadApplicationRoute(new Request(f.request(), { signal: controller.signal }), '*', f.bootstrap, f.client, f.dispatch), error => error === reason);
    assert.equal(f.bootstrap.initialLocale, 'en');
    assert.deepEqual(f.client.getQueryData(queryKeys.activeLanguages), before);
  } finally { f.client.clear(); }
});

test('SSR forwards tenant context, selects supported locale, caches blocks and prevents duplicate reads', async () => {
  const f = fixture();
  try {
    await loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, f.dispatch);
    assert.equal(f.bootstrap.initialLocale, 'bn');
    assert.ok(f.client.getQueryData(queryKeys.publicPostBlocks('1')));
    assert.ok(f.client.getQueryData([...queryKeys.posts, 'limit=100&offset=0&locale=bn']));
    assert.ok(f.calls.every((request) => request.headers.get('cookie') === 'test-session=opaque' && request.headers.get('X-Platform-Site-Path') === '/association/story'));
    const count = f.calls.length;
    await loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, f.dispatch);
    assert.equal(f.calls.length, count);
  } finally { f.client.clear(); }
});

test('SSR retains bearer identity for every tenant-scoped authority read', async () => {
  const f = fixture();
  try {
    const request = new Request(f.request(), { headers: { authorization: 'Bearer opaque', host: 'example.test' } });
    await loadApplicationRoute(request, '*', f.bootstrap, f.client, f.dispatch);
    assert.ok(f.calls.length > 0);
    assert.ok(f.calls.every((call) => call.headers.get('authorization') === 'Bearer opaque'
      && call.headers.get('X-Platform-Site-Path') === '/association/story'));
  } finally { f.client.clear(); }
});

test('unknown content returns HTTP404 after authority reads rather than a successful loading page', async () => {
  const f = fixture();
  try { await assert.rejects(loadApplicationRoute(f.request('/association/missing'), '*', f.bootstrap, f.client, f.dispatch), (error: unknown) => error instanceof Response && error.status === 404); }
  finally { f.client.clear(); }
});

test('partial public Post replies fail closed before reading or caching their blocks', async () => {
  const f = fixture(); f.responses['/api/v1/posts'] = { items: [{ id: '1' }], page: { limit: 100, offset: 0, total: 1 } };
  try {
    await assert.rejects(loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, f.dispatch), (error: unknown) => error instanceof Response && error.status === 503);
    assert.equal(f.calls.some(call => new URL(call.url).pathname.endsWith('/blocks')), false);
    assert.equal(f.client.getQueryData(queryKeys.publicPostBlocks('1')), undefined);
  } finally { f.client.clear(); }
});

test('public block reads retry one transient unavailable response before failing closed', async () => {
  const f = fixture(); let attempts = 0;
  f.dispatch = async (request) => {
    f.calls.push(request);
    const path = new URL(request.url).pathname;
    if (path === '/api/v1/posts/1/blocks' && attempts++ === 0) return new Response(JSON.stringify({ error: { code: 'api_unavailable', message: 'Try again.' } }), { status: 503, headers: { 'content-type': 'application/json' } });
    const value = f.responses[path];
    return value === undefined ? new Response(null, { status: 404 }) : Response.json(value);
  };
  try {
    await loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, f.dispatch);
    assert.equal(attempts, 2);
    assert.ok(f.client.getQueryData(queryKeys.publicPostBlocks('1')));
  } finally { f.client.clear(); }
});

test('public block retry stays bounded and never retries missing, forbidden or malformed content', async () => {
  for (const status of [503, 401, 403, 404, 200]) {
    const f = fixture(); let attempts = 0;
    const dispatch: ApiDispatcher = async request => {
      if (new URL(request.url).pathname !== '/api/v1/posts/1/blocks') return f.dispatch(request);
      attempts += 1;
      return Response.json(status === 200 ? { post_id: '1' } : { error: { code: 'unavailable', message: 'Unavailable.' } }, { status });
    };
    try {
      await assert.rejects(loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, dispatch),
        (error: unknown) => error instanceof Response && error.status === ([401, 403, 404].includes(status) ? 404 : 503));
      assert.equal(attempts, status === 503 ? 2 : 1);
      assert.equal(f.client.getQueryData(queryKeys.publicPostBlocks('1')), undefined);
    } finally { f.client.clear(); }
  }
});

test('abandoned public block navigation never retries or caches its failed read', async () => {
  const f = fixture(); const controller = new AbortController(); let attempts = 0;
  const reason = new Error('Navigation abandoned');
  const dispatch: ApiDispatcher = async request => {
    if (new URL(request.url).pathname !== '/api/v1/posts/1/blocks') return f.dispatch(request);
    attempts += 1; controller.abort(reason);
    return Response.json({ error: { code: 'unavailable', message: 'Unavailable.' } }, { status: 503 });
  };
  try {
    await assert.rejects(loadApplicationRoute(new Request(f.request(), { signal: controller.signal }), '*', f.bootstrap, f.client, dispatch), error => error === reason);
    assert.equal(attempts, 1);
    assert.equal(f.client.getQueryData(queryKeys.publicPostBlocks('1')), undefined);
  } finally { f.client.clear(); }
});

test('foreign public block replies never populate the selected Post cache', async () => {
  const f = fixture(); f.responses['/api/v1/posts/1/blocks'] = publicBlocks('99');
  try {
    await assert.rejects(loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, f.dispatch),
      (error: unknown) => error instanceof Response && error.status === 503);
    assert.equal(f.calls.filter(request => new URL(request.url).pathname === '/api/v1/posts/1/blocks').length, 1);
    assert.equal(f.client.getQueryData(queryKeys.publicPostBlocks('1')), undefined);
  } finally { f.client.clear(); }
});

test('plain permalinks prefetch only the exact visible ID and its blocks on the homepage route', async () => {
  const f = fixture();
  f.responses['/api/v1/posts'] = publishedPage([{ id: '987', title: 'Exact Page', body_markdown: '', permalink_path: '/?p=987' }]);
  f.responses['/api/v1/posts/987/blocks'] = publicBlocks('987');
  try {
    await loadApplicationRoute(f.request('/association/?p=987'), '', f.bootstrap, f.client, f.dispatch);
    const postQuery = new URL(f.calls.find((call) => new URL(call.url).pathname === '/api/v1/posts')!.url).searchParams;
    assert.equal(postQuery.get('post_id'), '987'); assert.equal(postQuery.get('limit'), '1');
    assert.ok(f.client.getQueryData(queryKeys.publicPostBlocks('987')));
  } finally { f.client.clear(); }
});

test('plain permalinks reject malformed, duplicate, absent and non-visible IDs without falling through to Home', async () => {
  for (const selector of ['p=', 'p=0', 'p=01', 'p=9223372036854775808', 'p=1&p=2', 'p=99']) {
    const f = fixture();
    f.responses['/api/v1/posts'] = publishedPage([]);
    try {
      await assert.rejects(loadApplicationRoute(f.request(`/association/?${selector}`), '', f.bootstrap, f.client, f.dispatch),
        (error: unknown) => error instanceof Response && error.status === 404);
      assert.equal(f.calls.some((call) => /\/posts\/[^/]+\/blocks/u.test(new URL(call.url).pathname)), false);
    } finally { f.client.clear(); }
  }
});

test('localized plain links select their active Language and exact Page despite disabled browser fallback', async () => {
  const f = fixture({ browser_locale_fallback: false });
  f.responses['/api/v1/posts'] = publishedPage([{ id: '987', title: 'Localized Page', permalink_path: '/bn/?p=987' }]);
  f.responses['/api/v1/posts/987/blocks'] = publicBlocks('987');
  try {
    await loadApplicationRoute(f.request('/association/bn/?p=987'), '*', f.bootstrap, f.client, f.dispatch);
    assert.equal(f.bootstrap.initialLocale, 'bn');
    const query = new URL(f.calls.find((call) => new URL(call.url).pathname === '/api/v1/posts')!.url).searchParams;
    assert.equal(query.get('locale'), 'bn');
    assert.equal(query.get('post_id'), '987');
    assert.equal(query.get('limit'), '1');
    assert.ok(f.client.getQueryData(queryKeys.publicPostBlocks('987')));
  } finally { f.client.clear(); }
});

test('plain ID selection cannot make unknown, wrong-locale or archive paths into another permalink', async () => {
  for (const path of ['/association/missing/?p=987', '/association/en/?p=987', '/association/?p=987', '/association/category/news/?p=987']) {
    const f = fixture();
    f.responses['/api/v1/posts'] = publishedPage([{ id: '987', permalink_path: '/bn/?p=987' }]);
    try {
      await assert.rejects(loadApplicationRoute(f.request(path), path === '/association/?p=987' ? '' : '*', f.bootstrap, f.client, f.dispatch),
        (error: unknown) => error instanceof Response && error.status === 404);
      assert.equal(f.calls.some((call) => /\/posts\/[^/]+\/blocks/u.test(new URL(call.url).pathname)), false);
      const postRead = f.calls.find((call) => new URL(call.url).pathname === '/api/v1/posts');
      if (postRead) assert.equal(new URL(postRead.url).searchParams.has('category'), false);
    } finally { f.client.clear(); }
  }
});

test('protected missing resources do not read private content or translation data', async () => {
  const f = fixture({ status: 'private' });
  try {
    await assert.rejects(loadApplicationRoute(f.request('/association/__protected-resource-not-found'), '*', f.bootstrap, f.client, f.dispatch), (error: unknown) => error instanceof Response && error.status === 404);
    assert.equal(f.calls.length, 0);
  } finally { f.client.clear(); }
});

test('private Site login remains usable and private navigation redirects with Site-prefixed return path', async () => {
  const f = fixture({ status: 'private' });
  try {
    await loadApplicationRoute(f.request('/association/login'), 'login', f.bootstrap, f.client, f.dispatch);
    assert.equal(f.calls.length, 1);
    await assert.rejects(loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, f.dispatch), (error: unknown) => error instanceof Response && error.status === 302 && error.headers.get('Location') === '/association/login?next=%2Fstory');
    assert.equal(f.calls.length, 1);
  } finally { f.client.clear(); }
});

test('dependency failures return503 without serializing protected diagnostics', async () => {
  const f = fixture();
  try {
    await assert.rejects(loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, async () => { throw new Error('internal diagnostic'); }), (error: unknown) => error instanceof Response && error.status === 503);
  } finally { f.client.clear(); }
});

test('compiled and installed Themes preload their canonical template assets and fail closed when unavailable', async () => {
  const f = fixture({ theme_key: 'compiled-theme' });
  try {
    await loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, f.dispatch);
    assert.equal(f.calls.some((request) => new URL(request.url).pathname === '/api/v1/theme-assets'), true);
    f.client.removeQueries({ queryKey: queryKeys.activeThemeAssets });
    delete f.responses['/api/v1/theme-assets'];
    await assert.rejects(loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, f.dispatch), (error: unknown) => error instanceof Response && error.status === 503);
    f.bootstrap.initialSite!.theme_key = 'installed-theme';
    await assert.rejects(loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, f.dispatch), (error: unknown) => error instanceof Response && error.status === 503);
  } finally { f.client.clear(); }
});

test('direct settings entry prefetches only its selected view and preserves inactive-language recovery', async () => {
  for (const selector of ['', 'settings_locale=bn', 'settings_locale=fr', 'settings_locale=bn&settings_locale=en']) {
    const f = fixture({ browser_locale_fallback: false });
    f.responses['/api/v1/admin/environment'] = { user: { id: '31', email: 'admin@example.test', display_name: 'Admin', platform_admin: false, network_member: true },
      network_id: '7', network_name: 'Network', site_id: '11', site_name: 'Site', site_url: 'https://example.test/association',
      site_icon_url: null, platform_url: null, platform_admin: false, network_admin: false, site_admin: true, platform_site: false, multisite: true };
    f.responses['/api/v1/extensions'] = { items: [] };
    f.responses['/api/v1/extensions/text-analysis/descriptor'] = { text_domain: 'text-analysis' };
    const reads: string[] = [];
    const dispatch: ApiDispatcher = async (request) => {
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/extensions/text-analysis/settings') {
        reads.push(url.search); const locale = url.searchParams.get('locale');
        return locale === 'fr' ? Response.json({ error: { code: 'plugin_application_not_found', message: 'Unavailable' } }, { status: 404 })
          : Response.json({ revision: 'a'.repeat(64), values: { heading: locale === 'bn' ? '' : 'Primary' }, locale, primary_locale: 'en', fields: {} });
      }
      return f.dispatch(request);
    };
    try {
      await loadApplicationRoute(f.request(`/association/admin/extensions/text-analysis?section=settings&setting=heading${selector ? '&' + selector : ''}`),
        'admin/extensions/:pluginKey', f.bootstrap, f.client, dispatch);
      if (selector.includes('&')) assert.deepEqual(reads, []);
      else if (selector === 'settings_locale=fr') {
        assert.deepEqual(reads, ['?locale=fr']);
        assert.equal(f.client.getQueryData(applicationKeys.settings('text-analysis', 'fr')), undefined);
      } else {
        const locale = selector ? 'bn' : undefined;
        assert.deepEqual(reads, [locale ? '?locale=bn' : '']);
        assert.equal((f.client.getQueryData(applicationKeys.settings('text-analysis', locale)) as { locale: string | null }).locale, locale ?? null);
        if (locale) assert.equal(f.client.getQueryData(applicationKeys.settings('text-analysis')), undefined);
      }
    } finally { f.client.clear(); }
  }
});

test('locale negotiation respects preference weights and excludes malformed/unacceptable locales', () => {
  assert.deepEqual(acceptedLanguages('en;q=0,bn;q=0.7,fr;q=1,bad locale;q=1,es;q=bad'), ['fr', 'bn']);
  assert.deepEqual(acceptedLanguages(null), []);
});
