import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./AdminWorkspace.tsx', import.meta.url);

test('keeps status filters and search in one shared compact list row', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /\(filterControls \|\| searchControls\)/);
  assert.match(source, /lg:min-h-8 lg:flex-row lg:items-center lg:justify-between/);
  assert.match(source, /\{filterControls &&/);
  assert.match(source, /\{searchControls &&/);
  assert.doesNotMatch(source, /controls=\{searchControls\}/);
  assert.match(source, /className="admin-workspace relative min-w-0 max-w-full p-3 sm:p-4"/);
});
