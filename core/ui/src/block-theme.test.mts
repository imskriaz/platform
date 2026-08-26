import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { BlockTree } from '@alumnicommons/api-client';
import {
  BLOCK_THEME_API_VERSION,
  createBlockTheme,
  createBlockThemeRegistry,
  renderBlockTree,
} from './block-theme.ts';

const site = { networkName: 'Network', siteName: 'Site' };
const context = { mode: 'public' as const, viewport: 'desktop' as const, path: '/', site };

test('registers namespaced Theme block renderers and renders only valid roots', () => {
  const theme = createBlockTheme('default-theme', ({ register_block_renderer }) => {
    register_block_renderer('core.container', ({ children }) => createElement('div', null, children));
    register_block_renderer('core.heading', ({ block }) => createElement('h1', null, block.content.text as string));
  });
  const registry = createBlockThemeRegistry(theme);
  const tree: BlockTree = {
    post_id: '12', revision: 'A'.repeat(43), blocks: [
      { client_id: 'root', block_type: 'core.container', parent_client_id: null, sort_order: 0, content: {} },
      { client_id: 'heading', block_type: 'core.heading', parent_client_id: 'root', sort_order: 0, content: { text: 'Hello' } },
      { client_id: 'orphan', block_type: 'plugin.missing', parent_client_id: null, sort_order: 1, content: {} },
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
      client_id: 'heading', block_type: 'core.heading', parent_client_id: null, sort_order: 0,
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
  assert.equal(safe.length, 1);
});
