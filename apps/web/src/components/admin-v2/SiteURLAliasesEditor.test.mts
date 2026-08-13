import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const editorURL = new URL('./SiteURLAliasesEditor.tsx', import.meta.url);

test('supports adding, editing, and removing multiple full URL aliases', async () => {
  const source = await readFile(editorURL, 'utf8');

  assert.match(source, /aliases\.map/);
  assert.match(source, /Add URL alias/);
  assert.match(source, /Remove URL alias/);
  assert.match(source, /onChange\(\[\.\.\.aliases, ''\]\)/);
  assert.match(source, /aliases\.filter/);
  assert.match(source, /inputMode="url"/);
  assert.match(source, /maxLength=\{2300\}/);
});
