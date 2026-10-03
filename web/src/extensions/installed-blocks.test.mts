import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createElement, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { BlockTree, BlockTypeDefinition } from '@platform/api-client';
import { createBlockTheme, createBlockThemeRegistry, createDeclarativeSiteTheme, type SiteThemeDefinition } from '@platform/ui';
import { parsePluginManifest } from '@platform/extensions';
import { createInstalledBlockTheme, installedBlockDefaults, unavailableBlockNotice } from './installed-blocks.tsx';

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
const tree = (type: string, content: Record<string, unknown>): BlockTree => ({ post_id: '1', revision: '1', blocks: [{ client_id: 'parent', block_type: type, parent_client_id: null, sort_order: 0, content }, { client_id: 'child', block_type: 'core.text', parent_client_id: 'parent', sort_order: 0, content: { text: 'Child' } }] });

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

test('inactive owner subtrees are hidden publicly, while invalid saved values produce an explicit preview notice', async () => {
  const definition = await reference();
  const active = createBlockThemeRegistry(createInstalledBlockTheme(base, [definition], unavailableBlockNotice('Preserved')));
  const inactive = createBlockThemeRegistry(createInstalledBlockTheme(base, []));
  const content = tree(definition.key, { heading: '', text: 'x'.repeat(4097) });
  assert.equal(renderToStaticMarkup(active.render(content, context)), '');
  assert.match(renderToStaticMarkup(active.render(content, { ...context, mode: 'preview' })), /Preserved/u);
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
