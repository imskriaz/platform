import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./AdminScreenMeta.tsx', import.meta.url);

test('keeps shared Screen Options and Help compact and accessible', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /panel[\s\S]*-mx-4 -mt-4 mb-11[\s\S]*h-7 sm:h-0/);
  assert.match(source, /panel \? '-bottom-8' : '-top-4 sm:-top-5'/);
  assert.match(source, /sm:h-8 sm:min-h-8 sm:px-3 sm:text-xs/);
  assert.match(source, /aria-controls=\{controls\}/);
  assert.match(source, /aria-expanded=\{expanded\}/);
  assert.match(source, /event\.key === 'Escape'/);
});

test('folds an expanded panel into the page like a familiar CMS', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /border-b border-\[var\(--border-strong\)\] bg-\[var\(--surface\)\]/);
  assert.match(source, /px-4 py-4[\s\S]*sm:px-5/);
  assert.match(source, /admin-help-panel/);
  assert.match(source, /role="tab" aria-selected="true"/);
  assert.doesNotMatch(source, /shadow-md/);
});
