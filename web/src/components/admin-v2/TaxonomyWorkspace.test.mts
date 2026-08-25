import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./TaxonomyWorkspace.tsx', import.meta.url);

test('provides complete shared Categories and Tags management', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /useAdminTerms/);
  assert.match(source, /useCreateAdminTerm/);
  assert.match(source, /useUpdateAdminTerm/);
  assert.match(source, /useDeleteAdminTerm/);
  assert.match(source, /Parent Category/);
  assert.match(source, /taxonomy === 'category'/);
  assert.match(source, /<AdminListTable/);
  assert.match(source, /<AdminListViewProvider>/);
  assert.match(source, /Count/);
  assert.match(source, /Delete/);
});

test('shows inherited terms without offering invalid current-Network mutations', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /term\.inherited \? <span>\{term\.name\}<\/span>/u);
  assert.match(source, /Inherited from an ancestor Network/u);
  assert.match(source, /Managed by its owning Network/u);
  assert.match(source, /isDisabled: \(term\) => term\.inherited/u);
});
