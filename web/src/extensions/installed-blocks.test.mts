import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createElement, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { queryKeys, type BlockPattern, type BlockTree, type BlockTypeDefinition } from '@platform/api-client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBlockTheme, createBlockThemeRegistry, createDeclarativeSiteTheme, type SiteThemeDefinition } from '@platform/ui';
import { parsePluginManifest } from '@platform/extensions';
import { createInstalledBlockTheme, installedBlockDefaults, unavailableBlockNotice, unavailableBlockRenderer } from './installed-blocks.tsx';
import { sitePathHref } from '../lib/sitePath.ts';

async function reference(): Promise<BlockTypeDefinition> {
  const manifest = parsePluginManifest(JSON.parse(await readFile(new URL('../../../plugins/text-analysis/manifest.json', import.meta.url), 'utf8')));
  const block = manifest.blocks!.definitions[0]!;
  return { key: block.key, owner: manifest.key, label: block.label, category: block.category, icon: block.icon, supports: [...block.supports], render_type: 'component',
    presentation: { sdk_version: 1, generation: '9', text_domain: manifest.translation!.textDomain, fields: [...block.fields], defaults: { ...block.defaults }, templates: { ...block.templates }, entry: block.entry,
      widgets: block.widgets.map(({ key, label, sidebarId }) => ({ key, label, sidebar_id: sidebarId })), ...(block.shortcode ? { shortcode_tag: block.key } : {}) },
  };
}

const base = createBlockTheme('base', (scope) => scope.register_block_renderer('core.text', ({ block }) => createElement('p', null, String(block.content.text))));
const context = { mode: 'public' as const, viewport: 'desktop' as const, path: '/', site: { networkName: 'Network', siteName: 'Site' } };
const tree = (type: string, content: Record<string, unknown>): BlockTree => ({ post_id: '1', revision: '1', blocks: [{ metadata: {}, client_id: 'parent', block_type: type, parent_client_id: null, sort_order: 0, content }, { metadata: {}, client_id: 'child', block_type: 'core.text', parent_client_id: 'parent', sort_order: 0, content: { text: 'Child' } }] });

test('Site-relative media and links retain authored values and leave unsafe URLs for the Theme policy to reject', () => {
  const routed = createBlockTheme('routed', (scope) => {
    scope.register_block_renderer('core.image', ({ block }) => createElement('img', { src: String(block.content.src), alt: '' }));
    scope.register_block_renderer('core.button', ({ block }) => createElement('a', { href: String(block.content.href) }, 'Open'));
  });
  const registry = createBlockThemeRegistry(createInstalledBlockTheme(routed, [], undefined, (path) => sitePathHref('/members', path)));
  for (const mode of ['editor', 'preview', 'public'] as const) {
    const image = tree('core.image', { src: '/api/v1/assets/9/content' });
    assert.match(renderToStaticMarkup(registry.render(image, { ...context, mode })), /src="\/members\/api\/v1\/assets\/9\/content"/u);
    assert.equal(image.blocks[0]!.content.src, '/api/v1/assets/9/content');
    assert.match(renderToStaticMarkup(registry.render(tree('core.button', { href: '/contact' }), { ...context, mode })), /href="\/members\/contact"/u);
    assert.match(renderToStaticMarkup(registry.render(tree('core.image', { src: 'https://example.invalid/image.png' }), { ...context, mode })), /src="https:\/\/example.invalid\/image.png"/u);
    assert.match(renderToStaticMarkup(registry.render(tree('core.image', { src: '//foreign.invalid/image.png' }), { ...context, mode })), /src="\/\/foreign.invalid\/image.png"/u);
  }
});

test('an independently declared block renders escaped canonical Post content and registered children', async () => {
  const definition = await reference();
  const registry = createBlockThemeRegistry(createInstalledBlockTheme(base, [definition]));
  const html = renderToStaticMarkup(registry.render(tree(definition.key, { heading: '<Heading>', text: '<script>unsafe</script>' }), context));
  assert.match(html, /theme-card theme-flow/u);
  assert.match(html, /&lt;Heading&gt;/u);
  assert.match(html, /&lt;script&gt;unsafe&lt;\/script&gt;/u);
  assert.match(html, /<p>Child<\/p>/u);
  assert.doesNotMatch(html, /<script>/u);
  const defaults = installedBlockDefaults(definition)!;
  assert.deepEqual(defaults, { heading: '', text: '' });
  defaults.heading = 'Changed';
  assert.equal(definition.presentation!.defaults.heading, '');
});

test('synced Canvas content uses only its published snapshot and updates without replacing renderer identities', () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    const id = 'c9df0e0e-3931-43cd-8b5f-ff9bcdd9beaa';
    const fragment = (value: string) => [{ client_id: 'text', parent_client_id: null, block_type: 'core.text', sort_order: 0, content: { text: value }, metadata: {} }];
    const pattern: BlockPattern = { id, translation_group_id: id, locale: 'en', name: 'Reusable', description: '', mode: 'synced', revision: 'b'.repeat(43), published_revision: 'a'.repeat(43), blocks: fragment('Unpublished draft'), published_blocks: fragment('Published content'), created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' };
    const key = queryKeys.adminBlockPattern('12', id); client.setQueryData(key, pattern);
    const registry = createBlockThemeRegistry(createInstalledBlockTheme(base, [])), Renderer = registry.renderer('core.pattern');
    const tree: BlockTree = { post_id: '12', revision: 'c'.repeat(43), blocks: [{ client_id: 'synced', parent_client_id: null, block_type: 'core.pattern', sort_order: 0, content: { pattern_id: id }, metadata: {} }] };
    const render = (mode: 'editor' | 'public') => renderToStaticMarkup(createElement(QueryClientProvider, { client }, registry.render(tree, { ...context, mode, postId: '12' })));
    assert.match(render('editor'), /Published content/u); assert.doesNotMatch(render('editor'), /Unpublished draft/u);
    client.setQueryData(key, { ...pattern, published_revision: pattern.revision, published_blocks: fragment('Updated publication') });
    assert.match(render('editor'), /Updated publication/u); assert.equal(registry.renderer('core.pattern'), Renderer);
    assert.equal(render('public'), '', 'Public rendering requires the server-expanded pattern projection.');
    client.setQueryData(key, { ...pattern, published_revision: null, published_blocks: null });
    assert.match(render('editor'), /Publish this synchronized pattern/u);
  } finally { client.clear(); }
});

test('configured unavailable rendering preserves known children and restores the same canonical Plugin content', async () => {
  const definition = await reference();
  const content = tree(definition.key, { heading: 'Saved heading', text: 'Saved body' });
  const before = structuredClone(content);
  const missing = unavailableBlockRenderer('This block is unavailable. Its content is preserved.');
  const disabled = createBlockThemeRegistry(createInstalledBlockTheme(base, []), missing);
  for (const mode of ['editor', 'preview', 'public'] as const) {
    const html = renderToStaticMarkup(disabled.render(content, { ...context, mode }));
    assert.match(html, /role="status"/u);
    assert.match(html, /Its content is preserved\./u);
    assert.match(html, /<p>Child<\/p>/u);
    assert.doesNotMatch(html, /Saved heading|Saved body/u);
  }
  const restored = createBlockThemeRegistry(createInstalledBlockTheme(base, [definition]), missing);
  const html = renderToStaticMarkup(restored.render(content, context));
  assert.match(html, /Saved heading/u); assert.match(html, /Saved body/u); assert.match(html, /<p>Child<\/p>/u);
  assert.doesNotMatch(html, /unavailable/u);
  assert.deepEqual(content, before);
});

test('inactive owner subtrees are hidden without an unavailable renderer, while invalid saved values produce an explicit preview notice', async () => {
  const definition = await reference();
  const active = createBlockThemeRegistry(createInstalledBlockTheme(base, [definition], unavailableBlockNotice('Preserved')));
  const inactive = createBlockThemeRegistry(createInstalledBlockTheme(base, []));
  const content = tree(definition.key, { heading: '', text: 'x'.repeat(4097) });
  assert.equal(renderToStaticMarkup(active.render(content, context)), '');
  assert.match(renderToStaticMarkup(active.render(content, { ...context, mode: 'preview' })), /Preserved/u);
  assert.match(renderToStaticMarkup(active.render(content, { ...context, mode: 'preview' })), /<p>Child<\/p>/u);
  assert.equal(renderToStaticMarkup(inactive.render(tree(definition.key, { heading: 'Hidden', text: 'Hidden' }), context)), '');
});

test('generation, duplicate registry entries and executable or undeclared template content fail closed', async () => {
  const definition = await reference();
  assert.throws(() => createInstalledBlockTheme(base, [definition, definition]), /invalid/u);
  for (const source of ['<p onclick="evil()">{{ content.text }}</p>', '<p>{{ content.other }}</p>', '<p class="bg-red-500">{{ content.text }}</p>']) {
    assert.throws(() => createInstalledBlockTheme(base, [{ ...definition, presentation: { ...definition.presentation!, templates: { main: source } } }]));
  }
  assert.throws(() => createInstalledBlockTheme(base, [{ ...definition, presentation: { ...definition.presentation!, generation: 'stale' } }]));
});

test('installed renderers use the active independently packaged Theme block wrapper', async () => {
  const definition = await reference();
  const passthrough = ({ children }: { children?: ReactNode }) => createElement(Fragment, null, children);
  const themeBase = { key: 'base', slotApiVersion: 4, blockTheme: base, formAdapter: {}, menuLocations: [], widgetAreas: [], Root: passthrough, Header: passthrough, Footer: passthrough, Home: passthrough, Page: passthrough, Collection: passthrough, Card: passthrough, Pagination: passthrough, Auth: passthrough } as unknown as SiteThemeDefinition;
  const names = ['index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found'];
  const templates = Object.fromEntries(names.map((name) => [name, "@slot('content')"]));
  templates.block = '<section class="theme-content">@slot(\'content\')</section>';
  const theme = createDeclarativeSiteTheme({ theme_key: 'installed-theme', version: '1.0.0', slot_api_version: 4, configuration: { version: 3 }, custom_properties: { '--site-component-gap': '1rem' }, templates }, themeBase);
  const registry = createBlockThemeRegistry(createInstalledBlockTheme(theme.blockTheme, [definition]));
  const html = renderToStaticMarkup(registry.render(tree(definition.key, { heading: 'Heading', text: 'Body' }), context));
  assert.match(html, /^<section class="theme-content"><aside/u);
  assert.match(html, /Body/u);
});
