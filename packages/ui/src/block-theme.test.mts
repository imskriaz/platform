import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { BlockTree } from '@alumnicommons/api-client';
import { createBlockTheme, createBlockThemeRegistry, renderBlockTree } from './block-theme.ts';

const site = { networkName: 'Network', siteName: 'Site', surface: 'website' as const };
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
      { client_id: 'orphan', block_type: 'module.missing', parent_client_id: null, sort_order: 1, content: {} },
    ],
  };
  const rendered = renderBlockTree(tree, context, new Map([
    ['core.container', registry.renderer('core.container')!],
    ['core.heading', registry.renderer('core.heading')!],
  ]));
  assert.ok(Array.isArray(rendered));
  assert.equal(rendered.length, 1);
  assert.match(renderToStaticMarkup(createElement(Fragment, null, rendered)), /<div><h1>Hello<\/h1><\/div>/u);
  assert.equal(registry.renderer('module.missing'), undefined);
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
    key: 'default-theme', apiVersion: 1,
    renderers: [{ key: 'other-theme.core-heading', block_type: 'core.heading', render: () => null }],
  }), /not owned by theme/u);
});
