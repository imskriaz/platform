import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

test('provides Site setup editors for effective Post Types and Core Post Fields', async () => {
  const [types, fields, fieldEditor, panel] = await Promise.all([
    readFile(new URL('./PostTypesWorkspace.tsx', import.meta.url), 'utf8'),
    readFile(new URL('./PostFieldsWorkspace.tsx', import.meta.url), 'utf8'),
    readFile(new URL('./PostFieldSchemaEditor.tsx', import.meta.url), 'utf8'),
    readFile(new URL('./PostFieldsPanel.tsx', import.meta.url), 'utf8'),
  ]);
  assert.match(types, /useSitePostTypes/u);
  assert.match(types, /usePutSitePostType/u);
  assert.match(types, /Use code defaults/u);
  assert.match(types, /Delete Post Type/u);
  assert.match(types, /Built-in Fields/u);
  assert.match(types, /Advanced Labels/u);
  assert.match(types, /Taxonomies/u);
  assert.match(fields, /PostFieldSchemaEditor/u);
  assert.match(fields, /useSitePostTypes/u);
  assert.match(fieldEditor, /FieldSchemaBuilder/u);
  assert.match(fieldEditor, /useUpdateSitePostFields/u);
  assert.match(panel, /AdminSchemaForm/u);
  assert.match(panel, /useUpdateAdminPostFields/u);
});
