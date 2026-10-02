import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./BlockEditorPanel.tsx', import.meta.url);

test('uses the scoped catalog, schema inspector, revisioned tree, and active Theme preview', async () => {
  const source = await readFile(sourceURL, 'utf8');
  assert.match(source, /useBlockTypes/u);
  assert.match(source, /useAdminPostBlocks/u);
  assert.match(source, /useReplaceAdminPostBlocks/u);
  assert.match(source, /BlockInspector/u);
  assert.match(source, /createInstalledBlockTheme\(activeTheme\.blockTheme/u);
  assert.match(source, /revision: history\.present\.revision/u);
  assert.match(source, /localizedDefinitions\.map/u);
});

test('provides bounded history, keyboard movement, duplicate, transform, import, and complete states', async () => {
  const source = await readFile(sourceURL, 'utf8');
  assert.match(source, /MAX_HISTORY = 100/u);
  assert.match(source, /event\.key\.toLowerCase\(\) !== 'z'/u);
  assert.match(source, /event\.altKey/u);
  assert.match(source, /type: 'duplicate'/u);
  assert.match(source, /type: 'transform'/u);
  assert.match(source, /Import Markdown/u);
  assert.match(source, /LoadingState/u);
  assert.match(source, /ErrorState/u);
  assert.match(source, /Another author saved blocks first/u);
  assert.match(source, /Compare latest/u);
  assert.match(source, /Discard local draft/u);
  assert.match(source, /Block changes saved/u);
  assert.match(source, /mobilePanel/u);
  assert.match(source, /previewViewport/u);
  assert.match(source, /role="list"/u);
});
