import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./PostTaxonomyPanels.tsx', import.meta.url);
const choicesURL = new URL('./adminTermChoices.ts', import.meta.url);
const editorURL = new URL('./ContentWorkspace.tsx', import.meta.url);

test('provides real Categories and Tags assignment panels for Posts', async () => {
  const [source, choices, editor] = await Promise.all([readFile(sourceURL, 'utf8'), readFile(choicesURL, 'utf8'), readFile(editorURL, 'utf8')]);

  assert.match(source, /PostCategoriesPanel/);
  assert.match(source, /All Categories/);
  assert.match(source, /Most Used/);
  assert.match(source, /Add New Category/);
  assert.match(source, /Parent Category/);
  assert.match(source, /PostTagsPanel/);
  assert.match(source, /Separate tags with commas/);
  assert.match(source, /Choose from the most used tags/);
  assert.match(source, /useCreateAdminTerm/);
  assert.match(source, /taxonomy: 'category',\s*locale,/u);
  assert.match(source, /\{ taxonomy: 'tag', locale,/u);
  assert.match(source, /useAdminTermChoices\('category', locale, localeAvailable/u);
  assert.match(source, /useAdminTermChoices\('tag', locale, localeAvailable/u);
  assert.match(choices, /useAdminTerms\(/u);
  assert.match(choices, /enabled: admitted, retry: false/u);
  assert.equal((editor.match(/beginMutation=\{beginTermMutation\} endMutation=\{endTermMutation\}/gu) ?? []).length, 2);
  assert.equal((source.match(/if \(!beginMutation\(\)\) return;/gu) ?? []).length, 2);
  assert.match(source, /\$\{editorScope\}:\$\{terms\.identity\}/u);
});
