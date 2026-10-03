import test from 'node:test';
import assert from 'node:assert/strict';
import { QueryClient } from '@tanstack/react-query';
import { queryKeys, type ApiInfo } from '@platform/api-client';
import { acceptedLanguages, loadApplicationRoute, type ApiDispatcher } from './routeData.ts';
import type { ApplicationBootstrap } from './applicationBootstrap.ts';
import { applicationKeys } from '../extensions/application-api.ts';

function fixture(overrides: Partial<ApiInfo> = {}) {
  const bootstrap: ApplicationBootstrap = { siteBasePath: '/association', initialSite: { site_name: 'Association', primary_locale: 'en', browser_locale_fallback: true, status: 'active', ...overrides } as ApiInfo };
  const calls: Request[] = [];
  const responses: Record<string, unknown> = {
    '/api/v1/auth/session': { authenticated: false },
    '/api/v1/presentation': { posts_per_page: 10, homepage_mode: 'posts', archive_bases: { category: 'category', tag: 'tag', author: 'author', search: 'search' } },
    '/api/v1/languages': [{ locale: 'en' }, { locale: 'bn' }],
    '/api/v1/languages/bn/catalog': { locale: 'bn', text_domain: 'platform', plural_forms: 'nplurals=2; plural=(n != 1);', messages: {} },
    '/api/v1/theme-assets': {},
    '/api/v1/blocks/types': { items: [] },
    '/api/v1/posts': { items: [{ id: 'post-1', slug: 'story', permalink_path: '/story', body_markdown: 'Story' }] },
    '/api/v1/posts/post-1/blocks': { blocks: [], revision: '1', content_mode: 'blocks' },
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
    assert.ok(f.client.getQueryData(queryKeys.publicPostBlocks('post-1')));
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

test('compiled Themes do not request nonexistent installed assets while installed Themes fail closed', async () => {
  const f = fixture({ theme_key: 'compiled-theme' });
  delete f.responses['/api/v1/theme-assets'];
  try {
    await loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, f.dispatch, ['compiled-theme']);
    assert.equal(f.calls.some((request) => new URL(request.url).pathname === '/api/v1/theme-assets'), false);
    f.bootstrap.initialSite!.theme_key = 'installed-theme';
    await assert.rejects(loadApplicationRoute(f.request(), '*', f.bootstrap, f.client, f.dispatch, ['compiled-theme']), (error: unknown) => error instanceof Response && error.status === 503);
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
