import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { BlockTree } from '@platform/api-client';
import {
  BLOCK_THEME_API_VERSION,
  createBlockTheme,
  createBlockThemeRegistry,
  renderBlockTree,
  isBlockVisible,
} from './block-theme.ts';

const site = { networkName: 'Network', siteName: 'Site' };
const context = { mode: 'public' as const, viewport: 'desktop' as const, path: '/', site };

test('renderer identities stay fixed while render context carries the current canonical tree', () => {
  const seen: BlockTree[] = [];
  const theme = createBlockTheme('context', scope => scope.register_block_renderer('core.text', props => { seen.push(props.context.tree!); return createElement('p', null, props.block.content.text as string); }));
  const registry = createBlockThemeRegistry(theme), Renderer = registry.renderer('core.text');
  const original: BlockTree = { post_id: '12', revision: 'a'.repeat(43), blocks: [{ client_id: 'text', block_type: 'core.text', parent_client_id: null, sort_order: 0, metadata: {}, content: { text: 'Before' } }] };
  const updated = { ...original, blocks: [{ ...original.blocks[0]!, content: { text: 'After' } }] };
  assert.match(renderToStaticMarkup(createElement(Fragment, null, registry.render(original, context))), /Before/u);
  assert.match(renderToStaticMarkup(createElement(Fragment, null, registry.render(updated, { ...context, tree: original }))), /After/u);
  assert.deepEqual(seen, [original, updated]); assert.equal(registry.renderer('core.text'), Renderer);
});

test('device-hidden ancestors suppress all descendant renderers before mounting in public and preview', () => {
  let mounts = 0;
  const theme = createBlockTheme('visibility', (scope) => {
    scope.register_block_renderer('core.container', ({ children }) => createElement('section', null, children));
    scope.register_block_renderer('core.form', () => { mounts++; return createElement('form', null, 'Respondent effect'); });
  });
  const registry = createBlockThemeRegistry(theme, () => { mounts++; return createElement('p', null, 'Unavailable effect'); });
  const tree: BlockTree = { post_id: '12', revision: 'a'.repeat(43), blocks: [
    { metadata: { name: 'Opaque parent', visibility: { mobile: false, tablet: true, desktop: false } }, client_id: 'parent', block_type: 'core.container', parent_client_id: null, sort_order: 0, content: {} },
    { metadata: {}, client_id: 'form', block_type: 'core.form', parent_client_id: 'parent', sort_order: 0, content: {} },
    { metadata: {}, client_id: 'unknown', block_type: 'plugin.unknown', parent_client_id: 'parent', sort_order: 1, content: { opaque: 'Preserved' } },
  ] };
  const original = structuredClone(tree);
  for (const mode of ['public', 'preview'] as const) for (const viewport of ['mobile', 'desktop'] as const) {
    assert.equal(renderToStaticMarkup(createElement(Fragment, null, registry.render(tree, { ...context, mode, viewport }))), '');
    assert.equal(mounts, 0);
  }
  assert.match(renderToStaticMarkup(createElement(Fragment, null, registry.render(tree, { ...context, viewport: 'tablet' }))), /Respondent effect/u);
  assert.equal(mounts, 2);
  assert.deepEqual(tree, original);
  assert.equal(isBlockVisible(tree.blocks[0]!), false, 'No viewport cannot bypass a per-device restriction');
  for (const metadata of [undefined, null, { visibility: { mobile: false } }, { visibility: { mobile: true, tablet: true, desktop: 'yes' } }]) {
    const malformed = { ...tree.blocks[0]!, metadata } as unknown as BlockTree['blocks'][number];
    assert.equal(isBlockVisible(malformed, {}, 'desktop'), false);
  }
  const restored = { ...tree, blocks: tree.blocks.map((block) => block.client_id === 'parent' ? { ...block, metadata: { name: 'Opaque parent' } } : block) };
  assert.match(renderToStaticMarkup(createElement(Fragment, null, registry.render(restored, { ...context, viewport: 'mobile' }))), /Respondent effect/u);
});

test('registers namespaced Theme block renderers and renders only valid roots', () => {
  const theme = createBlockTheme('default-theme', ({ register_block_renderer }) => {
    register_block_renderer('core.container', ({ children }) => createElement('div', null, children));
    register_block_renderer('core.heading', ({ block }) => createElement('h1', null, block.content.text as string));
  });
  const registry = createBlockThemeRegistry(theme);
  const tree: BlockTree = {
    post_id: '12', revision: 'A'.repeat(43), blocks: [
      { metadata: {}, client_id: 'root', block_type: 'core.container', parent_client_id: null, sort_order: 0, content: {} },
      { metadata: {}, client_id: 'heading', block_type: 'core.heading', parent_client_id: 'root', sort_order: 0, content: { text: 'Hello' } },
      { metadata: {}, client_id: 'orphan', block_type: 'plugin.missing', parent_client_id: null, sort_order: 1, content: {} },
    ],
  };
  const rendered = renderBlockTree(tree, context, new Map([
    ['core.container', registry.renderer('core.container')!],
    ['core.heading', registry.renderer('core.heading')!],
  ]));
  assert.ok(Array.isArray(rendered));
  assert.equal(rendered.length, 1);
  assert.match(renderToStaticMarkup(createElement(Fragment, null, rendered)), /<div><h1>Hello<\/h1><\/div>/u);
  assert.equal(registry.renderer('plugin.missing'), undefined);
});

test('an unavailable block preserves registered children and visibility without reading unknown content', () => {
  const theme = createBlockTheme('default-theme', ({ register_block_renderer }) => {
    register_block_renderer('core.heading', ({ block }) => createElement('h1', null, block.content.text as string));
  });
  const unavailable = ({ children }: { children: import('react').ReactNode }) => createElement(Fragment, null,
    createElement('p', { role: 'status' }, 'Block unavailable'), children);
  const registry = createBlockThemeRegistry(theme, unavailable);
  const tree: BlockTree = { post_id: '12', revision: 'A'.repeat(43), blocks: [
    { metadata: {}, client_id: 'plugin', block_type: 'plugin.callout', parent_client_id: null, sort_order: 0, content: { text: '<script>Unknown source</script>' } },
    { metadata: {}, client_id: 'child', block_type: 'core.heading', parent_client_id: 'plugin', sort_order: 0, content: { text: 'Known child' } },
  ] };
  const before = structuredClone(tree);
  for (const mode of ['public', 'preview', 'editor'] as const) {
    const html = renderToStaticMarkup(createElement(Fragment, null, registry.render(tree, { ...context, mode })));
    assert.equal(html, '<p role="status">Block unavailable</p><h1>Known child</h1>');
    assert.equal(registry.renderer('plugin.callout'), undefined, 'Unavailable blocks cannot become editable definitions');
  }
  const hidden = { ...tree, blocks: [{ ...tree.blocks[0], content: { ...tree.blocks[0].content,
    conditions: [{ match: 'all', visible: false, rules: [{ field_key: 'role', operator: 'equals', value: 'guest' }] }] } }, tree.blocks[1]] } as BlockTree;
  assert.deepEqual(registry.render(hidden, { ...context, values: { role: 'guest' } }), []);
  const restored = createBlockTheme('default-theme', ({ register_block_renderer }) => {
    register_block_renderer('core.heading', theme.renderers[0].render);
    register_block_renderer('plugin.callout', ({ children }) => createElement('aside', null, children));
  });
  assert.equal(renderToStaticMarkup(createElement(Fragment, null, createBlockThemeRegistry(restored, unavailable).render(tree, context))), '<aside><h1>Known child</h1></aside>');
  assert.deepEqual(tree, before, 'Rendering and restoration cannot rewrite stored blocks');
});

test('rejects duplicate and unnamespaced renderer registrations', () => {
  assert.throws(() => createBlockTheme('default-theme', ({ register_block_renderer }) => {
    register_block_renderer('core.heading', () => null);
    register_block_renderer('core.heading', () => null);
  }), /registered more than once/u);
  assert.throws(() => createBlockTheme('default-theme', ({ register_block_renderer }) => {
    register_block_renderer('heading', () => null);
  }), /Block type.*invalid/u);
  assert.throws(() => createBlockThemeRegistry({
    key: 'default-theme', apiVersion: BLOCK_THEME_API_VERSION,
    renderers: [{ key: 'other-theme.core-heading', block_type: 'core.heading', render: () => null }],
  }), /not owned by theme/u);
});

test('uses the shared Field operator processor for block visibility', () => {
  const theme = createBlockTheme('default-theme', ({ register_block_renderer }) => {
    register_block_renderer('core.heading', ({ block }) => createElement('h1', null, block.content.text as string));
  });
  const registry = createBlockThemeRegistry(theme);
  const tree: BlockTree = {
    post_id: '12', revision: 'A'.repeat(43), blocks: [{
      metadata: {}, client_id: 'heading', block_type: 'core.heading', parent_client_id: null, sort_order: 0,
      content: {
        text: 'Private',
        conditions: [{ match: 'all', visible: false, rules: [{ field_key: 'role', operator: 'equals', value: 'guest' }] }],
      },
    }],
  };
  assert.deepEqual(registry.render(tree, { ...context, values: { role: 'guest' } }), []);
  const visible = registry.render(tree, { ...context, values: { role: 'admin' } });
  assert.ok(Array.isArray(visible));
  assert.equal(visible.length, 1);
  const malformed = { ...tree, blocks: [{ ...tree.blocks[0], content: { conditions: [{ match: 'all', visible: false, rules: [{ field_key: 'role', operator: 'unsafe' }] }] } }] } as unknown as BlockTree;
  const safe = registry.render(malformed, { ...context, values: { role: 'guest' } });
  assert.ok(Array.isArray(safe));
  assert.equal(safe.length, 0);
  const showOnly = { ...tree, blocks: [{ ...tree.blocks[0]!, content: { conditions: [{ match: 'all', visible: true, rules: [{ field_key: 'role', operator: 'equals', value: 'admin' }] }] } }] } as BlockTree;
  assert.deepEqual(registry.render(showOnly, { ...context, values: { role: 'guest' } }), []);
  assert.equal((registry.render(showOnly, { ...context, values: { role: 'admin' } }) as unknown[]).length, 1);
});


test('semantic presentation applies equally through direct Canvas renderers and public/preview tree rendering', () => {
  const theme = createBlockTheme('styles', (scope) => scope.register_block_renderer('core.text', ({ children }) => createElement('p', null, 'Authored', children)));
  const registry = createBlockThemeRegistry(theme);
  const block = { client_id: 'styled', block_type: 'core.text', parent_client_id: null, sort_order: 0, content: {}, metadata: { style: { align: 'center', padding: 'section', color: 'primary', border: 'standard', responsive: { mobile: { align: 'start', padding: 'none' } } } } } as BlockTree['blocks'][number];
  const tree = { post_id: '12', revision: 'a'.repeat(43), blocks: [block] };
  const Renderer = registry.renderer('core.text')!;
  for (const mode of ['public', 'preview', 'editor'] as const) {
    const renderContext = { ...context, mode };
    const output = renderToStaticMarkup(createElement(Fragment, null, registry.render(tree, renderContext)));
    const canvas = renderToStaticMarkup(createElement(Renderer, { block, children: null, context: renderContext }));
    assert.equal(canvas, output); assert.match(output, /text-align:center/u); assert.match(output, /padding:var\(--site-section-gap\)/u); assert.match(output, /--site-text:var\(--site-primary\)/u);
  }
  const mobile = renderToStaticMarkup(createElement(Fragment, null, registry.render(tree, { ...context, viewport: 'mobile' })));
  assert.match(mobile, /text-align:start/u); assert.match(mobile, /padding:0px/u);
});
