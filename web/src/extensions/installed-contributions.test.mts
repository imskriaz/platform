import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { BlockTree, BlockTypeDefinition, SiteWidgetPlacement } from '@platform/api-client';
import { createBlockTheme, createSiteExtensionRegistry, renderShortcodes, type BlockRendererProps } from '@platform/ui';
import { parsePluginManifest } from '@platform/extensions';
import { installedContributionRegistry, widgetSourceTree } from './installed-contributions.tsx';
import { configuredWidgetRegistry } from '../lib/sitePresentation.ts';

async function reference(): Promise<BlockTypeDefinition> {
  const manifest = parsePluginManifest(JSON.parse(await readFile(new URL('../../../plugins/text-analysis/manifest.json', import.meta.url), 'utf8')));
  const block = manifest.blocks!.definitions[0]!;
  return { key: block.key, owner: manifest.key, label: block.label, category: block.category, icon: block.icon,
    supports: [...block.supports], render_type: 'component', presentation: { sdk_version: 1, generation: '9',
      text_domain: manifest.translation!.textDomain, fields: [...block.fields], defaults: { ...block.defaults }, templates: { ...block.templates }, entry: block.entry,
      widgets: block.widgets.map(({ key, label, sidebarId }) => ({ key, label, sidebar_id: sidebarId })), shortcode_tag: block.key } };
}
const base = createSiteExtensionRegistry([]);
const theme = createBlockTheme('base', (scope) => scope.register_block_renderer('core.text', ({ block }) => createElement('p', null, String(block.content.text))));
const context = { surface: 'public' as const, path: '/', site: { networkName: 'Network', siteName: 'Site' } };
const placement: SiteWidgetPlacement = { placement_id: '11111111-1111-4111-8111-111111111111', widget_key: 'text-analysis.callout-widget',
  sidebar_id: 'public.footer', position: 0, visible: true, source_post_id: '12', source_client_id: 'callout' };

test('shortcodes reuse the signed block renderer, escaped content, children and selected Theme decoration', async () => {
  const definition = await reference();
  const decorated = { ...theme, decorateRenderer: (_key: string, Renderer: Parameters<NonNullable<typeof theme.decorateRenderer>>[1]) =>
    (props: BlockRendererProps) => createElement('section', { 'data-theme': 'wrapped' }, createElement(Renderer, props)) };
  const registry = installedContributionRegistry(base, [definition], decorated);
  const markup = renderToStaticMarkup(createElement('div', null, renderShortcodes('[text-analysis.callout heading="<Heading>" text="<script>unsafe</script>"]Child[/text-analysis.callout]', registry, context)));
  assert.match(markup, /data-theme="wrapped"/u);
  assert.match(markup, /&lt;Heading&gt;/u);
  assert.match(markup, /&lt;script&gt;unsafe&lt;\/script&gt;/u);
  assert.match(markup, /Child/u);
  assert.doesNotMatch(markup, /<script>/u);
  const render = (value: string) => renderToStaticMarkup(createElement('div', null, renderShortcodes(value, registry, context)));
  assert.equal(render('[text-analysis.callout unknown="bad"/]'), '<div></div>');
  assert.doesNotMatch(render(`[text-analysis.callout text="${'x'.repeat(513)}"/]`), /<aside/u);
  assert.doesNotMatch(render('[text-analysis.callout text="First" text="Second"/]'), /<aside/u);
  assert.throws(() => installedContributionRegistry(base, [definition, definition], theme));
});

test('multiple widget instances retain independent identity, location, order and canonical sources', async () => {
  const registry = installedContributionRegistry(base, [await reference()], theme);
  const second = { ...placement, placement_id: '22222222-2222-4222-8222-222222222222', sidebar_id: 'other.area', source_client_id: 'second' };
  const configured = configuredWidgetRegistry(registry, [placement, second], ['public.footer']);
  assert.equal(configured.widgets('public.footer').length, 1);
  assert.equal(configured.widgets('other.area')[0]!.placement!.placement_id, second.placement_id);
  assert.equal(configuredWidgetRegistry(registry, [], ['public.footer']).widgets('public.footer').length, 0);
  assert.equal(configuredWidgetRegistry(registry, [{ ...placement, visible: false }]).widgets('public.footer').length, 0);
});

test('source selection preserves children and denies hidden, missing, replaced and cyclic ancestors', () => {
  const source: BlockTree = { post_id: '12', revision: '1', blocks: [
    { metadata: {}, client_id: 'parent', block_type: 'core.text', parent_client_id: null, sort_order: 0, content: {} },
    { metadata: {}, client_id: 'callout', block_type: 'text-analysis.callout', parent_client_id: 'parent', sort_order: 0, content: {} },
    { metadata: {}, client_id: 'child', block_type: 'core.text', parent_client_id: 'callout', sort_order: 0, content: {} },
    { metadata: {}, client_id: 'unrelated', block_type: 'core.text', parent_client_id: null, sort_order: 1, content: {} },
  ] };
  const selected = widgetSourceTree(source, placement, 'text-analysis.callout')!;
  assert.deepEqual(selected.blocks.map(({ client_id }) => client_id), ['callout', 'child']);
  assert.equal(selected.blocks[0]!.parent_client_id, null);
  assert.equal(widgetSourceTree({ ...source, post_id: '13' }, placement, 'text-analysis.callout'), undefined);
  assert.equal(widgetSourceTree(source, placement, 'text-analysis.other'), undefined);
  assert.equal(widgetSourceTree({ ...source, blocks: source.blocks.slice(1) }, placement, 'text-analysis.callout'), undefined);
  const hidden: BlockTree = { ...source, blocks: source.blocks.map((block) => block.client_id === 'parent' ? { ...block,
    content: { conditions: [{ match: 'all', rules: [{ field_key: 'member', operator: 'is_empty' }], visible: false }] } } : block) };
  assert.equal(widgetSourceTree(hidden, placement, 'text-analysis.callout'), undefined);
  const invalidCondition: BlockTree = { ...source, blocks: source.blocks.map((block) => block.client_id === 'parent' ? { ...block,
    content: { conditions: [{ match: 'all', rules: [], visible: false }] } } : block) };
  assert.equal(widgetSourceTree(invalidCondition, placement, 'text-analysis.callout'), undefined);
  const unmatchedCondition: BlockTree = { ...source, blocks: source.blocks.map((block) => block.client_id === 'parent' ? { ...block,
    content: { conditions: [{ match: 'all', rules: [{ field_key: 'member', operator: 'is_not_empty' }], visible: false }] } } : block) };
  assert.ok(widgetSourceTree(unmatchedCondition, placement, 'text-analysis.callout'));
  assert.equal(widgetSourceTree({ ...source, blocks: source.blocks.map((block) => block.client_id === 'parent' ? { ...block, parent_client_id: 'callout' } : block) }, placement, 'text-analysis.callout'), undefined);
});

test('widget extraction respects source and ancestor device visibility without rewriting opaque content', () => {
  const source: BlockTree = { post_id: '12', revision: 'a'.repeat(43), blocks: [
    { metadata: { visibility: { mobile: false, tablet: true, desktop: true } }, client_id: 'parent', block_type: 'core.container', parent_client_id: null, sort_order: 0, content: {} },
    { metadata: { name: 'Callout', visibility: { mobile: true, tablet: false, desktop: true } }, client_id: 'callout', block_type: 'text-analysis.callout', parent_client_id: 'parent', sort_order: 0, content: { opaque: 'Do not read' } },
  ] };
  const original = structuredClone(source);
  assert.equal(widgetSourceTree(source, placement, 'text-analysis.callout', 'mobile'), undefined);
  assert.equal(widgetSourceTree(source, placement, 'text-analysis.callout', 'tablet'), undefined);
  assert.equal(widgetSourceTree(source, placement, 'text-analysis.callout'), undefined);
  assert.deepEqual(widgetSourceTree(source, placement, 'text-analysis.callout', 'desktop')?.blocks[0]?.content, source.blocks[1]?.content);
  assert.deepEqual(source, original);
  const hidden = { ...source, blocks: source.blocks.map((block) => ({ ...block, metadata: { visibility: { mobile: false, tablet: false, desktop: false } } })) };
  assert.equal(widgetSourceTree(hidden, placement, 'text-analysis.callout', 'desktop'), undefined);
});
