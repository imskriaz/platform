import assert from 'node:assert/strict';
import test from 'node:test';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createBlockThemeRegistry, type BlockRenderContext, type BlockTree } from '@platform/ui/block-theme';
import { communityTheme } from '@platform/theme-community';
import { twentytwentyfiveTheme } from '@platform/theme-twentytwentyfive';

test('compiled block Themes honor the typed viewport across public, editor and preview', () => {
  // The test loader resolves Theme sources outside Web's JSX compiler scope.
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'React');
  Object.defineProperty(globalThis, 'React', { configurable: true, value: React });
  try {
  const tree: BlockTree = { post_id: '1', revision: 'A'.repeat(43), blocks: [
    { metadata: {}, client_id: 'columns', block_type: 'core.columns', parent_client_id: null, sort_order: 0, content: {} },
    { metadata: {}, client_id: 'heading', block_type: 'core.heading', parent_client_id: 'columns', sort_order: 0, content: { text: 'Viewport heading', level: 2 } },
  ] };
  for (const theme of [communityTheme, twentytwentyfiveTheme]) {
    const registry = createBlockThemeRegistry(theme.theme.blockTheme);
    for (const mode of ['public', 'editor', 'preview'] as const) {
      for (const viewport of ['mobile', 'tablet', 'desktop'] as const) {
        const context: BlockRenderContext = { mode, viewport, path: '/', site: { networkName: 'Network', siteName: 'Site' } };
        const html = renderToStaticMarkup(registry.render(tree, context));
        assert.match(html, viewport === 'mobile' ? /grid-cols-1/u : /grid-cols-2/u, `${theme.theme.key}/${mode}/${viewport}`);
        assert.match(html, viewport === 'mobile' ? /text-2xl/u : /text-3xl/u);
        assert.doesNotMatch(html, /(?:sm|md):(?:grid-cols|text-)/u, 'Window media cannot override an explicitly selected viewport.');
        assert.match(html, /<h2[^>]*>Viewport heading<\/h2>/u);
      }
    }
  }
  } finally {
    if (previous) Object.defineProperty(globalThis, 'React', previous);
    else Reflect.deleteProperty(globalThis, 'React');
  }
});
