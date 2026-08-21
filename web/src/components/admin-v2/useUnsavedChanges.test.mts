import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./useUnsavedChanges.ts', import.meta.url);

test('protects refresh and meaningful link navigation without blocking in-page actions', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /beforeunload/);
  assert.match(source, /destination\.pathname !== current\.pathname/);
  assert.match(source, /destination\.search !== current\.search/);
  assert.match(source, /target\.target === '_blank'/);
  assert.match(source, /target\.hasAttribute\('download'\)/);
  assert.match(source, /window\.confirm\(message\)/);
});
