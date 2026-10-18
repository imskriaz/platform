import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const clientURL = new URL('./RichContentEditorClient.tsx', import.meta.url);

test('provides a Markdown-native rich content editor', async () => {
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
  assert.match(source, /const maximumLength = embedded \? BLOCK_TREE_LIMITS\.contentBytes : 32768/);
  assert.match(source, /maxLengthPlugin\(maximumLength\)/);
  assert.match(source, /insertMarkdown/);
});
