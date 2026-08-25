import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./ContentPublishPanel.tsx', import.meta.url);

test('provides a compact WordPress-style publishing summary and actions', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /Preview/);
  assert.match(source, /Save Draft/);
  assert.match(source, /Status/);
  assert.match(source, /Visibility/);
  assert.match(source, /Public/);
  assert.match(source, /Published on/);
  assert.match(source, /Move to Trash/);
  assert.match(source, /Delete permanently/);
  assert.match(source, /Restore/);
  assert.match(source, /aria-expanded=\{editingStatus\}/);
  assert.match(source, /grid min-h-8 grid-cols-\[16px_auto_minmax\(0,1fr\)\] items-center/u);
  assert.match(source, /grid min-w-0 grid-cols-\[minmax\(0,1fr\)_auto\] items-center/u);
  assert.match(source, /target="_blank" rel="noopener noreferrer"/);
});

test('edits persisted visibility and publication time without offering an unsaved draft preview', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /value="private"/);
  assert.match(source, /datetime-local/);
  assert.match(source, /onVisibilityChange/);
  assert.match(source, /onPublishedAtChange/);
  assert.match(source, /Preview is available after publishing/);
});
