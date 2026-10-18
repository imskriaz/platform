import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SafeMarkdown, SAFE_MARKDOWN_LIMITS } from './safe-markdown.ts';

const render = (source: string) => renderToStaticMarkup(createElement(SafeMarkdown, { source, siteHref: (path) => path.startsWith('/') ? `/site${path}` : path }));
test('safe Markdown renders authored formatting, references, GFM tables and escaped code as semantic React nodes', () => {
  const result = render('# Heading\n\n**Bold** *italic* ~~gone~~ `a < b` [link](/page)\n\n> Quoted\n\n1. First\n2. Second\n\n- [x] Done\n\n| Name | Value |\n| --- | --- |\n| Item | Kept |\n\n![alt](/image.png)\n\n[ref][id]\n\n[id]: /reference\n\n```html\n<script>code()</script>\n```');
  for (const pattern of [/<h1>Heading<\/h1>/u, /<strong[^>]*>Bold<\/strong>/u, /<em[^>]*>italic<\/em>/u, /<del>gone<\/del>/u, /href="\/site\/page"/u, /<blockquote/u, /<ol/u, /type="checkbox"/u, /<thead><tr><th/u, /<tbody><tr><td/u, /alt="alt"/u, /href="\/site\/reference"/u, /&lt;script&gt;code/u]) assert.match(result, pattern);
});
test('raw HTML/MDX, unsafe links/images and unsafe mapped URLs never create executable markup', () => {
  const result = render('<script>alert(1)</script>\n\n<div onclick="run()">raw</div>\n\n{globalThis.secret}\n\n[bad](javascript:alert(1)) ![bad](data:image/svg+xml,unsafe) [network](//foreign.test/page)');
  assert.doesNotMatch(result, /<script|<div onclick|href="javascript|src="data:|href="\/\/foreign/u);
  assert.match(result, /&lt;script&gt;/u); assert.match(result, /globalThis.secret/u);
  const mapped = renderToStaticMarkup(createElement(SafeMarkdown, { source: '[safe](/page)', siteHref: () => 'javascript:alert(1)' }));
  assert.doesNotMatch(mapped, /href=/u); assert.match(mapped, /safe/u);
});
test('Markdown byte and structure bounds fail before rendering excessive source', () => {
  assert.throws(() => render('x'.repeat(SAFE_MARKDOWN_LIMITS.bytes + 1)), /bound/u);
  assert.throws(() => render('界'.repeat(Math.floor(SAFE_MARKDOWN_LIMITS.bytes / 3) + 1)), /bound/u);
  assert.throws(() => render(Array.from({ length: SAFE_MARKDOWN_LIMITS.nodes }, () => '*a*').join(' ')), /structure/u);
  assert.equal(render(''), '<div class="platform-safe-markdown" style="overflow-wrap:anywhere;min-width:0"></div>');
});
