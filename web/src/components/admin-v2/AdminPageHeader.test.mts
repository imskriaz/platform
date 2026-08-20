import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./AdminPageHeader.tsx', import.meta.url);

test('keeps page headers title-only with one shared compact action treatment', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.doesNotMatch(source, /description/);
  assert.doesNotMatch(source, /controls/);
  assert.match(source, /admin-page-header-action/);
  assert.match(source, /text-\[23px\] font-normal leading-8/);
  assert.match(source, /<header className="mb-2">/);
});
