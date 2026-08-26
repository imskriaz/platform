import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./PostTaxonomyPanels.tsx', import.meta.url);

test('provides real Categories and Tags assignment panels for Posts', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /PostCategoriesPanel/);
  assert.match(source, /All Categories/);
  assert.match(source, /Most Used/);
  assert.match(source, /Add New Category/);
  assert.match(source, /Parent Category/);
  assert.match(source, /PostTagsPanel/);
  assert.match(source, /Separate tags with commas/);
  assert.match(source, /Choose from the most used tags/);
  assert.match(source, /useCreateAdminTerm/);
  assert.match(source, /\{ taxonomy: 'category', locale,/u);
  assert.match(source, /\{ taxonomy: 'tag', locale,/u);
  assert.match(source, /enabled: Boolean\(locale\)/u);
});
