import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./AdminEditor.tsx', import.meta.url);

test('provides one reusable two-column administration editor composition', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /export function AdminEditor/);
  assert.match(source, /xl:grid-cols-\[minmax\(0,1fr\)_var\(--site-navigation-width\)\]/);
  assert.match(source, /AdminEditorRegion = 'content' \| 'sidebar'/);
  assert.match(source, /heading && <div className="min-w-0">/);
  assert.doesNotMatch(source, /heading && <div className="mb-/);
});

test('supports pointer and keyboard panel placement with collapsible panels', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /draggable=\{!panel\.immovable\}/);
  assert.match(source, /panel header/);
  assert.match(source, /onDragStart/);
  assert.match(source, /setDragImage\(article, 16, 16\)/);
  assert.match(source, /onDrop/);
  assert.match(source, /dragOverID/);
  assert.match(source, /shadow-\[0_12px_28px/);
  assert.match(source, /shadow-\[0_8px_20px/);
  assert.match(source, /event\.altKey/);
  assert.match(source, /ArrowUp/);
  assert.match(source, /ArrowRight/);
  assert.match(source, /aria-expanded=\{!collapsed\[panel\.id\]\}/);
  assert.match(source, /__\('Move'\).*__\(panel\.title\).*__\('panel up'\)/);
  assert.match(source, /__\('Move'\).*__\(panel\.title\).*__\('panel down'\)/);
  assert.match(source, /Collapse.*panel/);
  assert.doesNotMatch(source, /GripVertical|ChevronLeft|ChevronRight/);
});
