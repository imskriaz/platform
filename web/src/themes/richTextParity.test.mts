import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { communityBlockTheme } from '@platform/theme-community';
import { twentytwentyfiveTheme } from '@platform/theme-twentytwentyfive';
import { createBlockThemeRegistry } from '@platform/ui';
import type { BlockTree } from '@platform/api-client';

test('both compiled Themes share safe formatted authored output and per-device presentation in public/preview/editor', () => {
  const block: BlockTree['blocks'][number] = { client_id: 'authored', block_type: 'core.rich-text', parent_client_id: null, sort_order: 0,
    content: { markdown: '**Saved bold** *Saved italic* [Page](/page)\n\n| Label | Value |\n| --- | --- |\n| Kept | Authored |\n\n<script>unsafe()</script>' }, metadata: { style: { align: 'center', padding: 'section', responsive: { mobile: { align: 'start', padding: 'none' } } } } };
  const tree = { post_id: '12', revision: 'a'.repeat(43), blocks: [block] };
  for (const theme of [communityBlockTheme, twentytwentyfiveTheme.theme.blockTheme]) {
    const registry = createBlockThemeRegistry(theme);
    for (const mode of ['public', 'preview', 'editor'] as const) for (const viewport of ['mobile', 'tablet', 'desktop'] as const) {
      const context = { mode, viewport, path: '/page', site: { networkName: 'Network', siteName: 'Site' }, siteHref: (path: string) => `/site${path}` };
      const output = renderToStaticMarkup(createElement(Fragment, null, registry.render(tree, context)));
      assert.match(output, /<strong[^>]*>Saved bold<\/strong>/u); assert.match(output, /<em[^>]*>Saved italic<\/em>/u);
      assert.match(output, /href="\/site\/page"/u); assert.match(output, /<thead><tr><th/u); assert.doesNotMatch(output, /<script/u);
      assert.match(output, viewport === 'mobile' ? /text-align:start/u : /text-align:center/u);
      assert.match(output, viewport === 'mobile' ? /padding:0px/u : /padding:var\(--site-section-gap\)/u);
      const Renderer = registry.renderer('core.rich-text')!;
      assert.equal(renderToStaticMarkup(createElement(Renderer, { block, context, children: null })), output);
    }
  }
});
