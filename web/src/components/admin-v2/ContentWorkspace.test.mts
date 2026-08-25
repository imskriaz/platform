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

test('drives post list columns and parent editing from the registered post type', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /useAdminPostTypes\(\)/);
  assert.match(source, /contentListFeatures\(definition\)/);
  assert.match(source, /features\.author/);
  assert.match(source, /features\.categories/);
  assert.match(source, /features\.tags/);
  assert.match(source, /features\.comments/);
  assert.match(source, /arrangeContentHierarchy\(list\.data\?\.items \?\? \[\], features\.hierarchical\)/);
  assert.match(source, /features\.hierarchical/);
  assert.match(source, /editorFeatures\.excerpt/);
  assert.match(source, /editorFeatures\.hierarchical && editorFeatures\.pageAttributes/);
  assert.match(source, /parent_candidates/);
  assert.match(source, /parent_post_id: draft\.parent_post_id/);
  assert.match(source, /menu_order: draft\.menu_order/);
  assert.match(source, /id="content-menu-order"/);
  assert.match(source, /aria-controls="publish-language-settings"/u);
  assert.match(source, /\{editing \? 'OK' : 'Edit'\}/u);
  assert.match(source, /max-h-64 space-y-3 overflow-y-auto/u);
  assert.match(source, /item\.author_display_name/);
  assert.match(source, /item\.category_terms/);
  assert.match(source, /item\.tag_terms/);
  assert.match(source, /item\.comment_count/);
  assert.match(source, /contentListPreferenceKey\(contentType\)/);
  assert.match(source, /parseContentListPreferences\(stored\)/);
  assert.match(source, /serializeContentListPreferences\(pageSize, hiddenColumns\)/);
  assert.match(source, /locale: requestedLanguage \|\| undefined/u);
  assert.match(source, /searchParameters\.get\('language'\)/u);
  assert.match(source, /editorOptions\.data\.languages\.some/u);
  assert.doesNotMatch(source, /key: 'address'/);
});
