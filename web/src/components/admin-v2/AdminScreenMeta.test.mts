import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./AdminScreenMeta.tsx', import.meta.url);

test('keeps closed Screen Options and Help compact and accessible', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /'relative -mt-4 mb-1 sm:mt-0 sm:h-0'/);
  assert.match(source, /panel \? 'absolute bottom-0' : 'relative sm:absolute sm:top-0 sm:-top-5'/);
  assert.match(source, /sm:h-7 sm:min-h-7 sm:px-2\.5 sm:text-xs/);
  assert.match(source, /aria-controls=\{controls\}/);
  assert.match(source, /aria-expanded=\{expanded\}/);
  assert.match(source, /event\.key === 'Escape'/);
});

test('returns an expanded panel to document flow with the WordPress edge treatment', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /border-b border-\[var\(--border-strong\)\] bg-white/);
  assert.match(source, /'relative -mx-4 -mt-4 mb-3 pb-11 sm:-mx-5 sm:-mt-5 sm:pb-7'/);
  assert.match(source, /panel \? 'absolute bottom-0' : 'relative sm:absolute sm:top-0 sm:-top-5'/);
  assert.match(source, /px-4 py-4[^\n]+sm:px-5/);
  assert.match(source, /shadow-sm/);
});
