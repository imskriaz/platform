import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import { QueryClient, QueryObserver, onlineManager } from '@tanstack/react-query';
import { ApiError, queryKeys, type ApiInfo, type SitePresentation, type PublishedPostPage } from '@platform/api-client';
import { redirect } from 'react-router';
import { normalizeSiteBasePath, sitePathHref } from './sitePath.ts';
import { publicArchiveRoute } from './publicArchive.ts';
import { resolveBrowserLocale, resolvePathLocale } from './publicLocalization.ts';
import { projectCustomiserPresentation, publicCustomiserPage } from './customiserPresentation.ts';
import { emptyThemeLayout } from '@platform/extensions/theme-layout';
import { testSiteDesignSystem } from '../../../api/src/testing/site-design-system.mts';
import type { CustomiserPreview } from './customiserPreview.ts';
import { applicationSessionIdentity, applicationTenantIdentity, isApplicationQueryClientRetired, retireApplicationQueryClient } from './applicationBootstrap.ts';

async function fixture() {
  const preview: CustomiserPreview = { kind: 'platform.customiser.preview', version: 2, channel: '11111111-1111-4111-8111-111111111111', site_id: '4', site_name: 'Draft',
    tagline: '', icon_asset_id: null, appearance_mode: 'system', design_system: testSiteDesignSystem, navigation_items: [], widgets: [], theme_layout: emptyThemeLayout(),
    page_settings: { homepage_mode: 'latest_posts', homepage_post_id: null, posts_post_id: '11', privacy_policy_post_id: '12', cover_asset_id: null } };
  let current: CustomiserPreview | null = preview;
  const info = { network_id: '1', site_id: '4', status: 'public', url: 'https://site.test', route_url: 'https://site.test', primary_locale: 'en' } as ApiInfo;
  const saved = { homepage_mode: 'latest_posts', homepage_post: null, posts_post: null, privacy_policy_post: null, posts_per_page: 10,
    archive_bases: { category: 'category', tag: 'tag', author: 'author', search: 'search' } } as SitePresentation;
  const page = (id: string): PublishedPostPage => ({ items: [{ id, source_site_id: '4', post_type: 'page', status: 'published', visibility: 'public',
    published_at: '2020-01-01T00:00:00Z', title: `Page ${id}`, slug: `page-${id}`, body_markdown: 'Public body', template_key: 'default' } as PublishedPostPage['items'][number]],
  page: { limit: 1, offset: 0, total: 1 } });
  const calls: string[] = []; const responses = new Map<string, unknown>([
    ['/api/v1/info', info], ['/api/v1/auth/session', { authenticated: false }], ['/api/v1/presentation', saved],
    ['/api/v1/languages', [{ locale: 'en', path_segment: 'en' }]], ['/api/v1/theme-assets', {}], ['/api/v1/blocks/types', { items: [] }],
    ['/api/v1/posts?limit=1&offset=0&post_id=11', page('11')], ['/api/v1/posts?limit=1&offset=0&post_id=12', page('12')],
    ['/api/v1/posts/12/blocks', { post_id: '12', blocks: [], revision: 'a'.repeat(43), content_mode: 'blocks' }],
  ]);
  let beforeRead: (path: string, signal: AbortSignal | undefined) => Promise<void> = async () => {};
  const dependencies: Record<string, unknown> = {
    '@tanstack/react-query': { QueryObserver },
    '@platform/api-client': { ApiError, queryKeys, ApiClient: class {
      constructor(private options: { transport?: typeof fetch }) {}
      async request(path: string, options?: RequestInit) {
      calls.push(path);
      options?.signal?.throwIfAborted();
      await beforeRead(path, options?.signal ?? undefined);
      options?.signal?.throwIfAborted();
      if (path === '/api/v1/auth/session') await this.options.transport?.('https://site.test' + path);
      if (responses.has(path)) return responses.get(path);
      if (path.startsWith('/api/v1/posts?')) return { items: [], page: { limit: 10, offset: 0, total: 0 } };
      throw new ApiError(404, 'not_found', 'Missing');
    } } },
    'react-router': { redirect }, './sitePath.ts': { normalizeSiteBasePath, sitePathHref }, './publicArchive.ts': { publicArchiveRoute },
    './publicLocalization.ts': { resolveBrowserLocale, resolvePathLocale }, './adminAccess.ts': {}, '../extensions/application-api.ts': {},
    '../extensions/setting-editor.ts': {}, '@platform/extensions': {}, '@platform/api-client/validation': { validateContractSchema() {} },
    './useCustomiserPreview': { getCustomiserPreview: (siteID: string) => current?.site_id === siteID ? current : null },
    './customiserPresentation': { projectCustomiserPresentation, publicCustomiserPage },
    './applicationBootstrap.ts': { applicationSessionIdentity, applicationTenantIdentity, isApplicationQueryClientRetired, retireApplicationQueryClient },
  };
  const code = ts.transpileModule(await readFile(new URL('./routeData.ts', import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const loaded = { exports: {} as typeof import('./routeData.ts') };
  vm.runInNewContext(`(function(require,module,exports){${code}\n})`, { Request, Response, Headers, URL, URLSearchParams, AbortSignal,
    navigator: { languages: ['en'] }, fetch: async () => Response.json({ authenticated: false }, { headers: { 'X-Platform-Network-Id': info.network_id, 'X-Platform-Site-Id': info.site_id } }),
    window: { location: { replace() { assert.fail('Same tenant must not leave the preview'); } } } })(
    (name: string) => dependencies[name] ?? assert.fail(name), loaded, loaded.exports);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const bootstrap = { siteBasePath: '/', initialSite: info };
  return { preview, calls, responses, client, info,
    setCurrent(value: CustomiserPreview | null) { current = value; },
    beforeRead(value: typeof beforeRead) { beforeRead = value; },
    load: (path: string, signal?: AbortSignal) => loaded.exports.loadApplicationRoute(new Request(`https://site.test${path}`, { signal }), '*', bootstrap, client) };
}

test('cancelled fresh preview reads abort their transport and preserve previously cached Pages', { timeout: 10000 }, async () => {
  const f = await fixture(); const controller = new AbortController(); const reason = new Error('Preview navigation left');
  const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  const query = 'limit=1&offset=0&post_id=12'; const key = [...queryKeys.posts, query];
  const previous = f.responses.get('/api/v1/posts?' + query); let transportSignal: AbortSignal | undefined;
  f.client.setDefaultOptions({ queries: { retry: false, gcTime: Infinity } });
  f.client.setQueryData(key, previous);
  f.beforeRead(async (path, signal) => { if (path === '/api/v1/posts?' + query) { transportSignal = signal; entered.resolve(); await release.promise; } });
  const route = assert.rejects(f.load('/page-12', controller.signal), error => error === reason);
  try {
    await entered.promise; controller.abort(reason); await route;
    assert.equal(transportSignal?.aborted, true);
    release.resolve(); await new Promise<void>(resolve => setImmediate(resolve));
    assert.deepEqual(f.client.getQueryData(key), previous);
    assert.equal(f.calls.includes('/api/v1/posts/12/blocks'), false);
  } finally { controller.abort(reason); release.resolve(); await Promise.allSettled([route]); f.client.clear(); }
});

test('an abandoned offline preview refresh cannot resume or replace cached Pages on reconnect', { timeout: 10000 }, async () => {
  const f = await fixture(); const controller = new AbortController(); const reason = new Error('Offline preview left');
  const wasOnline = onlineManager.isOnline(); const key = [...queryKeys.posts, 'limit=1&offset=0&post_id=12'];
  const paused = Promise.withResolvers<void>(); let unsubscribe = () => {}; let route: Promise<void> | undefined;
  f.client.setDefaultOptions({ queries: { retry: false, gcTime: Infinity } }); f.client.mount();
  try {
    onlineManager.setOnline(true); await f.load('/page-12');
    const previous = f.client.getQueryData(key); f.calls.length = 0;
    unsubscribe = f.client.getQueryCache().subscribe(event => {
      if (JSON.stringify(event.query.queryKey) === JSON.stringify(key) && event.query.state.fetchStatus === 'paused') paused.resolve();
    });
    onlineManager.setOnline(false);
    route = assert.rejects(f.load('/page-12', controller.signal), error => error === reason);
    await paused.promise; controller.abort(reason); await route;
    onlineManager.setOnline(true); await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(f.calls.some(path => path.includes('post_id=')), false);
    assert.deepEqual(f.client.getQueryData(key), previous);
    assert.equal(f.client.getQueryState(key)?.fetchStatus, 'idle');
  } finally {
    controller.abort(reason); unsubscribe(); onlineManager.setOnline(wasOnline); f.client.unmount();
    await Promise.allSettled(route ? [route] : []); f.client.clear();
  }
});

test('owned draft Posts and Privacy routes use only public selected Pages without overwriting saved presentation', async () => {
  const f = await fixture();
  try {
    await f.load('/page-11'); await f.load('/page-12');
    assert.ok(f.calls.includes('/api/v1/posts?limit=1&offset=0&post_id=11'));
    assert.ok(f.calls.includes('/api/v1/posts?limit=1&offset=0&post_id=12'));
    assert.ok(f.calls.includes('/api/v1/posts/12/blocks'));
    assert.equal(f.client.getQueryData<SitePresentation>(queryKeys.sitePresentation)?.posts_post, null);
    f.setCurrent(null);
    await assert.rejects(f.load('/page-11'), (error: unknown) => error instanceof Response && error.status === 404);
  } finally { f.client.clear(); }
});

test('private, foreign, missing and partial selected Pages fail closed and retain the owning draft', async () => {
  for (const response of [{ items: [] }, { items: [{ id: '12', source_site_id: 'foreign' }] }, { items: [{ id: '12', visibility: 'private' }] }]) {
    const f = await fixture();
    try {
      f.responses.set('/api/v1/posts?limit=1&offset=0&post_id=12', response);
      await assert.rejects(f.load('/page-12'), (error: unknown) => error instanceof Response && error.status === 503);
      assert.equal(f.preview.page_settings.privacy_policy_post_id, '12');
    } finally { f.client.clear(); }
  }
});

test('the preview overlay never bypasses the existing private Site sign-in check', async () => {
  const f = await fixture(); f.info.status = 'private';
  try {
    await assert.rejects(f.load('/page-11'), (error: unknown) => error instanceof Response && error.status === 302);
    assert.equal(f.calls.some((path) => path.includes('post_id=')), false);
  } finally { f.client.clear(); }
});
