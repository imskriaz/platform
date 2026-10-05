import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('./FormEditorWorkspace.tsx', import.meta.url), 'utf8')
  + await readFile(new URL('./FormWorkspaceHeader.tsx', import.meta.url), 'utf8');

test('uses the compact Gutenberg-style form work surface with connected views', () => {
  assert.match(source, /useSearchParams/);
  assert.match(source, /editorSectionFromSearch/);
  assert.match(source, /params\.set\('section'/);
  assert.match(source, /id="form-switcher"/);
  assert.match(source, /placeholder=\{__\('Search forms'\)\}/);
  assert.match(source, /__\('Manage all forms'\)/);
  assert.doesNotMatch(source, />Edit<\/button>/);
  assert.doesNotMatch(source, /<AdminScreenMeta/);
  assert.match(source, /aria-label=\{__\('Form pages'\)\}/);
  assert.match(source, /showPageNavigation=\{false\}/);
  assert.match(source, /<SaveStateIcon/);
  assert.doesNotMatch(source, /<StatusBadge/);
  assert.doesNotMatch(source, /<MutationNotice/);
  assert.match(source, /__\('Settings'\).*<ChevronDown/);
  assert.match(source, /__\('Form settings'\)/);
  assert.match(source, /__\('Confirmations'\)/);
  assert.match(source, /__\('Notifications'\)/);
  assert.match(source, /__\('Entries'\)/);
  assert.match(source, /'Save form'/);
  assert.match(source, /<FieldSchemaBuilder/);
  assert.match(source, /latestDraft\.current = draft/);
  assert.match(source, /addPage\(current\.schema/);
  assert.match(source, /fieldSubmissionSchemaIssues/);
  assert.match(source, /Resolve these field issues before publishing/);
  assert.match(source, /form-confirmation-message/);
  assert.match(source, /__\('Export definition'\)/);
  assert.match(source, /__\('Import definition'\)/);
  assert.match(source, /__\('Save as template'\)/);
  assert.match(source, /SaveTemplateDialog/);
  assert.match(source, /Add conditional confirmation/);
  assert.match(source, /All conditions/);
  assert.match(source, /Any condition/);
  assert.match(source, /SettingsScreen/);
  assert.match(source, /Enable honeypot spam protection/);
  assert.match(source, /spam_protection: \{ honeypot: event\.target\.checked \}/);
  assert.match(source, /downloadFormDefinition/);
  assert.match(source, /setRecentFieldKeys\(readKeys\('platform\.form-builder\.recent-fields', 5\)\)/);
  assert.match(source, /setFavoriteFieldKeys\(readKeys\('platform\.form-builder\.favorite-fields', 20\)\)/);
  assert.doesNotMatch(source, /value="build">Build/);
  assert.doesNotMatch(source, />Preview</);
});
