import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./ContentWorkspace.tsx', import.meta.url);

test('uses the WordPress permalink flow directly beneath the content title', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /function ContentPermalinkEditor/);
  assert.match(source, /Permalink:/);
  assert.match(source, /content-slug/);
  assert.match(source, /onEdit/);
  assert.match(source, /onSave/);
  assert.match(source, /onCancel/);
  assert.match(source, /event\.key === 'Escape'/);
  assert.match(source, /<RichContentEditor value=\{draft\.body_markdown\}/);
  assert.match(source, /<PostCategoriesPanel value=\{draft\.category_term_ids\}/);
  assert.match(source, /<PostTagsPanel value=\{draft\.tag_term_ids\}/);
  assert.match(source, /expected_category_term_ids/);
  assert.match(source, /expected_tag_term_ids/);
  assert.doesNotMatch(source, /id: 'address'/);
  assert.doesNotMatch(source, />← \{label\}s</);
  assert.match(source, /href=\{`\$\{listPath\}\/new\$\{listQuery\}`\}>Add New/);
});

test('protects unsaved work and confirms only permanent content deletion', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /useUnsavedChanges\(dirty && !pending/);
  assert.match(source, /Delete this \{label\.toLowerCase\(\)\} permanently\?/);
  assert.match(source, /This removes the selected content and cannot be undone\./);
  assert.match(source, /onTrash=\{\(\) => save\('archived'\)\}/);
});
