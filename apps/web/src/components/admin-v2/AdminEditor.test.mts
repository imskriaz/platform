import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./AdminEditor.tsx', import.meta.url);

test('provides one reusable two-column administration editor composition', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /export function AdminEditor/);
  assert.match(source, /xl:grid-cols-\[minmax\(0,1fr\)_280px\]/);
  assert.match(source, /AdminEditorRegion = 'content' \| 'sidebar'/);
});

test('supports pointer and keyboard panel placement with collapsible panels', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /draggable/);
  assert.match(source, /onDragStart/);
  assert.match(source, /onDrop/);
  assert.match(source, /event\.altKey/);
  assert.match(source, /ArrowUp/);
  assert.match(source, /ArrowRight/);
  assert.match(source, /aria-expanded=\{!collapsed\[panel\.id\]\}/);
});
