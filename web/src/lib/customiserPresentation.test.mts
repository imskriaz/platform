import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import type { PublishedPostPage, SitePresentation } from '@platform/api-client';
import { emptyThemeLayout } from '@platform/extensions/theme-layout';
import { testSiteDesignSystem } from '../../../api/src/testing/site-design-system.mts';
import { customiserAssetURL, projectCustomiserPresentation, publicCustomiserPage } from './customiserPresentation.ts';
import type { CustomiserPreview } from './customiserPreview.ts';

const preview: CustomiserPreview = { kind: 'platform.customiser.preview', version: 2, channel: '11111111-1111-4111-8111-111111111111', site_id: '4',
  site_name: 'Draft title', tagline: 'Draft tagline', icon_asset_id: '5', appearance_mode: 'dark', design_system: testSiteDesignSystem,
  navigation_items: [], widgets: [], theme_layout: emptyThemeLayout(),
  page_settings: { homepage_mode: 'page', homepage_post_id: '10', posts_post_id: '11', privacy_policy_post_id: '12', cover_asset_id: '6' } };
const saved = { homepage_mode: 'latest_posts', homepage_post_id: null, homepage_post: null, posts_post_id: null, posts_post: null,
  privacy_policy_post_id: null, privacy_policy_post: null, cover_asset_id: null, cover_url: null, tagline: 'Published tagline',
  posts_per_page: 10, archive_bases: { category: 'category', tag: 'tag', author: 'author', search: 'search' }, active_plugin_keys: ['community'],
  navigation_items: [], widgets: [], theme_layout: emptyThemeLayout(), revision: 'a'.repeat(43) } satisfies SitePresentation;
function response(id = '10'): PublishedPostPage {
  return { items: [{ id, source_site_id: '4', post_type: 'page', template_key: 'page.wide', title: `Public Page ${id}`, slug: `page-${id}`, body_markdown: 'Public body',
    status: 'published', visibility: 'public', published_at: '2020-01-01T00:00:00Z' } as PublishedPostPage['items'][number]], page: { limit: 1, offset: 0, total: 1 } };
}

test('the projection keeps the published authority intact while applying all draft identity and page selections', () => {
  const prior = JSON.stringify(saved);
  const pages = ['10', '11', '12'].map((id) => publicCustomiserPage(response(id), id, '4'));
  const projected = projectCustomiserPresentation(saved, preview, 'https://site.test/association', [pages[0]!, pages[1]!, pages[2]!]);
  assert.equal(projected.tagline, 'Draft tagline');
  assert.equal(projected.homepage_post?.id, '10'); assert.equal(projected.posts_post?.id, '11'); assert.equal(projected.privacy_policy_post?.id, '12');
  assert.equal(projected.cover_url, 'https://site.test/association/api/v1/assets/6/content');
  assert.equal(projected.revision, saved.revision); assert.equal(projected.posts_per_page, saved.posts_per_page);
  assert.equal(projected.active_plugin_keys, saved.active_plugin_keys); assert.equal(JSON.stringify(saved), prior);
  assert.deepEqual(Object.keys(pages[0]!).sort(), ['body_markdown', 'id', 'slug', 'template_key', 'title']);
  assert.equal(customiserAssetURL('https://site.test/association', '5'), 'https://site.test/association/api/v1/assets/5/content');
  assert.equal(customiserAssetURL('https://site.test/association', null), null);
});

test('missing, foreign, future, private, malformed and duplicate public selections never fall back to saved content', () => {
  const valid = response();
  for (const change of [{ id: '11' }, { source_site_id: 'other' }, { post_type: 'post' }, { status: 'draft' }, { visibility: 'private' },
    { published_at: '2999-01-01T00:00:00Z' }, { published_at: 'invalid' }, { body_markdown: undefined }, { template_key: undefined }]) {
    assert.throws(() => publicCustomiserPage({ ...valid, items: [{ ...valid.items[0], ...change }] } as PublishedPostPage, '10', '4'), /unavailable/u);
  }
  for (const items of [[], [valid.items[0], valid.items[0]]]) assert.throws(() => publicCustomiserPage({ ...valid, items } as PublishedPostPage, '10', '4'));
  assert.throws(() => projectCustomiserPresentation(saved, preview, 'https://site.test', [null, null, null]), /not loaded/u);
  const cleared = { ...preview, page_settings: { homepage_mode: 'latest_posts' as const, homepage_post_id: null, posts_post_id: null, privacy_policy_post_id: null, cover_asset_id: null } };
  const projection = projectCustomiserPresentation(saved, cleared, 'https://site.test', [null, null, null]);
  assert.equal(projection.homepage_post, null); assert.equal(projection.posts_post, null); assert.equal(projection.privacy_policy_post, null); assert.equal(projection.cover_url, null);
});

async function hooks() {
  const queries = new Map<string, { data?: PublishedPostPage; isPending: boolean; error: Error | null }>();
  const requests: Array<{ id: string | undefined; enabled: boolean }> = []; const retries: string[] = [];
  const effects: Array<() => void> = [];
  class Icon {
    href = ''; rel = ''; attributes = new Map<string, string>();
    getAttribute(name: string) { return this.attributes.get(name) ?? null; }
    setAttribute(name: string, value: string) { this.attributes.set(name, value); }
    removeAttribute(name: string) { this.attributes.delete(name); }
    remove() { currentIcon = null; }
  }
  let currentIcon: Icon | null = new Icon(); currentIcon.setAttribute('href', '/published.ico');
  const document = { title: 'Published title', querySelector: () => currentIcon,
    createElement: () => new Icon(), head: { append(icon: Icon) { currentIcon = icon; } } };
  const code = ts.transpileModule(await readFile(new URL('./useCustomiserPresentation.ts', import.meta.url), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const loaded = { exports: {} as typeof import('./useCustomiserPresentation.ts') };
  vm.runInNewContext(`(function(require,module,exports){${code}\n})`, { document })((name: string) => {
    if (name === './customiserPresentation') return { customiserAssetURL, projectCustomiserPresentation, publicCustomiserPage };
    if (name === 'react') return { useMemo: (callback: () => unknown) => callback(), useCallback: (callback: unknown) => callback,
      useEffect: (callback: () => (() => void) | undefined) => { const cleanup = callback(); if (cleanup) effects.push(cleanup); } };
    if (name === '@platform/api-client') return { usePosts: (query: { post_id?: string }, options: { enabled: boolean }) => {
      requests.push({ id: query.post_id, enabled: options.enabled });
      return { ...(queries.get(query.post_id ?? '') ?? { isPending: true, error: null }), refetch: async () => { retries.push(query.post_id!); } };
    } };
    return assert.fail(name);
  }, loaded, loaded.exports);
  return { queries, requests, retries, document, effects, icon: () => currentIcon,
    render: (draft: CustomiserPreview | null = preview) => loaded.exports.useCustomiserPresentation(saved, draft, 'https://site.test/association'),
    metadata: (draft: CustomiserPreview | null = preview) => loaded.exports.useCustomiserDocumentMetadata(draft, 'https://site.test/association', '/') };
}

test('the hook resolves public Pages only while previewing, exposes partial loading/failure, and retries selected reads', async () => {
  const f = await hooks();
  assert.equal(f.render(null).data, saved); assert.ok(f.requests.every((request) => !request.enabled)); f.requests.length = 0;
  let state = f.render(); assert.equal(state.loading, true); assert.equal(state.data, undefined);
  f.queries.set('10', { data: response('10'), isPending: false, error: null });
  state = f.render(); assert.equal(state.loading, true); assert.equal(state.data, undefined);
  for (const id of ['11', '12']) f.queries.set(id, { data: response(id), isPending: false, error: null });
  state = f.render(); assert.equal(state.loading, false); assert.equal(state.error, null); assert.equal(state.data?.homepage_post?.id, '10');
  const offline = new Error('Offline'); f.queries.set('11', { data: response('11'), isPending: false, error: offline });
  state = f.render(); assert.equal(state.error, offline); assert.equal(state.data, undefined, 'A failed revalidation cannot silently use saved or stale selections');
  await state.retry(); assert.deepEqual(f.retries, ['10', '11', '12']);
  f.queries.set('11', { data: response('11'), isPending: false, error: null });
  assert.equal(f.render().data?.posts_post?.id, '11');
  f.queries.set('11', { data: response('99'), isPending: false, error: null });
  assert.equal(f.render().data, undefined); assert.match(f.render().error?.message ?? '', /unavailable/u);
  f.requests.length = 0;
  const cleared = { ...preview, page_settings: { homepage_mode: 'latest_posts' as const, homepage_post_id: null, posts_post_id: null, privacy_policy_post_id: null, cover_asset_id: null } };
  assert.equal(f.render(cleared).data?.homepage_post, null); assert.ok(f.requests.every((request) => !request.enabled));
  assert.equal(f.render(null).data, saved, 'Leaving preview restores the saved authority');
});

test('draft title/favicon update only the preview document and restore original metadata on exit', async () => {
  const f = await hooks(); f.metadata(null); assert.equal(f.effects.length, 0);
  f.metadata(); assert.equal(f.document.title, 'Draft title'); assert.equal(f.icon()!.href, 'https://site.test/association/api/v1/assets/5/content');
  f.effects.pop()!(); assert.equal(f.document.title, 'Published title'); assert.equal(f.icon()!.getAttribute('href'), '/published.ico');
  f.icon()!.remove(); f.metadata({ ...preview, icon_asset_id: null });
  assert.equal(f.icon()!.href, 'data:,'); f.effects.pop()!(); assert.equal(f.icon(), null);
});
