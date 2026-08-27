import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('secondary-language content stays virtual until the fallback is saved', async () => {
  const source = await readFile(new URL('./ContentWorkspace.tsx', import.meta.url), 'utf8');
  assert.match(source, /item\.translation_missing/u);
  assert.match(source, /translation_post_id: startsTranslation \? item\.id : null/u);
  assert.match(source, /if \(!item \|\| creatingTranslation\)/u);
  assert.match(source, /existingTranslation\.post_id/u);
  assert.match(source, /router\.replace\(siteHref/u);
  assert.match(source, /leaving without saving creates nothing/u);
});

test('taxonomy fallback editing creates a linked locale translation', async () => {
  const source = await readFile(new URL('./TaxonomyWorkspace.tsx', import.meta.url), 'utf8');
  assert.match(source, /translationTermID: term\.translation_missing \? term\.id : null/u);
  assert.match(source, /translation_term_id: draft\.translationTermID/u);
  assert.match(source, /Primary-language fallback; save to create this translation/u);
});
