import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const clientURL = new URL('./RichContentEditorClient.tsx', import.meta.url);

test('provides a Markdown-native WordPress-style rich content editor', async () => {
  const source = await readFile(clientURL, 'utf8');

  for (const feature of [
    'BoldItalicUnderlineToggles',
    'BlockTypeSelect',
    'ListsToggle',
    'CreateLink',
    'InsertTable',
    'InsertCodeBlock',
    'DiffSourceToggleWrapper',
    'AssetPickerDialog',
  ]) {
    assert.match(source, new RegExp(feature));
  }
  assert.match(source, /options=\{\['rich-text', 'source'\]\}/);
  assert.match(source, /maxLengthPlugin\(32768\)/);
  assert.match(source, /insertMarkdown/);
});
