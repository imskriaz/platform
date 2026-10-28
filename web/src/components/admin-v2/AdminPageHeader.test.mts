import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./AdminPageHeader.tsx', import.meta.url);

test('keeps page headers title-only with one shared compact action treatment', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.doesNotMatch(source, /description/);
  assert.doesNotMatch(source, /controls/);
  assert.match(source, /admin-page-header-action/);
  assert.match(source, /from '@radix-ui\/themes'/u);
  assert.match(source, /<Heading as="h1" size="6" weight="medium"/u);
  assert.match(source, /<header className="mb-2">/);
});
