import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const workspaceURL = new URL('./LanguageSettingsWorkspace.tsx', import.meta.url);

test('provides tabbed language settings and active-language configuration', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /role="tablist"/);
  assert.doesNotMatch(source, /Add language/);
  assert.match(source, /useActiveLanguages/);
  assert.match(source, /language\.flag_emoji/);
  assert.match(source, /language\.locale === draft\.primary_locale/);
  assert.match(source, /languagePathField/);
  assert.match(source, /replaceLanguagePath/);
  assert.match(source, /required: !primary/);
  assert.match(source, /LanguageConfigDialog/);
  assert.match(source, /language_paths/);
});

test('keeps the primary language on the Site root and localizes the workspace', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /makePrimary \? '' : path/);
  assert.match(source, /normalizeLanguagePaths/);
  assert.match(source, /Primary language uses the Site root address/);
  assert.match(source, /useAdminTranslations/);
  assert.match(source, /localizeAdminField/);
  assert.match(source, /browser_locale_fallback/);
  assert.match(source, /Prefer browser language/);
});
