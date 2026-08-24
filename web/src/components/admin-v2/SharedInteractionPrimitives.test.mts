import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const roots = [
  new URL('../../features/forms/FormEditorWorkspace.tsx', import.meta.url),
  new URL('../notifications/NotificationsPage.tsx', import.meta.url),
  new URL('../fields/FieldSchemaBuilder.tsx', import.meta.url),
  new URL('./AssetPickerDialog.tsx', import.meta.url),
  new URL('./DatabaseWorkspace.tsx', import.meta.url),
  new URL('./CustomiserWorkspace.tsx', import.meta.url),
  new URL('./ProfileFieldsWorkspace.tsx', import.meta.url),
  new URL('./UserEditorWorkspaces.tsx', import.meta.url),
  new URL('./PostTaxonomyPanels.tsx', import.meta.url),
];

test('feature code uses shared interaction primitives instead of local tab or accordion markup', async () => {
  const sources = await Promise.all(roots.map((url) => readFile(url, 'utf8')));
  for (const source of sources) {
    assert.doesNotMatch(source, /role="tablist"/u);
    assert.doesNotMatch(source, /role="tabpanel"/u);
    assert.doesNotMatch(source, /<details|<summary/u);
  }
});
