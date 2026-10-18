import test from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient } from '@tanstack/react-query';
import { queryKeys, type ApiInfo, type PublishedPostPage, type PublicBlockTree } from '@platform/api-client';
import { acceptedLanguages, loadApplicationRoute, type ApiDispatcher } from './routeData.ts';
import type { ApplicationBootstrap } from './applicationBootstrap.ts';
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
    f.responses['/api/v1/admin/environment'] = { site_admin: true };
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
