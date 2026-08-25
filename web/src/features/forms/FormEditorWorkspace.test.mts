import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./FormEditorWorkspace.tsx', import.meta.url), 'utf8');

test('uses the compact Gravity-style form work surface with connected views', () => {
  assert.match(source, /id="form-switcher"/);
  assert.match(source, />All forms</);
  assert.match(source, /value="edit">Edit/);
  assert.match(source, /value="settings">Settings/);
  assert.match(source, /value="confirmations">Confirmations/);
  assert.match(source, />Entries</);
  assert.match(source, /<FieldSchemaBuilder/);
  assert.match(source, /id="form-confirmation-message"/);
  assert.doesNotMatch(source, /value="build">Build/);
});
