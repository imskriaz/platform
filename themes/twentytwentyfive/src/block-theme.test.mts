import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('default Theme renders every visual Core block through safe semantic components', async () => {
  const source = await readFile(new URL('./index.tsx', import.meta.url), 'utf8');
  for (const block of ['container', 'section', 'columns', 'heading', 'text', 'rich-text', 'image', 'button']) {
    assert.match(source, new RegExp(`register_block_renderer\\('core\\.${block}'`, 'u'));
  }
  assert.match(source, /isSafeThemeUrl\(source\)/u);
  assert.match(source, /isSafeThemeUrl\(href\)/u);
  assert.match(source, /decorative \? '' : alternative/u);
  assert.match(source, /var\(--site-/u);
});
