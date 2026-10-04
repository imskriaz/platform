import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const workspaceURL = new URL('./LanguageSettingsWorkspace.tsx', import.meta.url);
const languagesURL = new URL('./LanguagesWorkspace.tsx', import.meta.url);

test('provides tabbed language settings and active-language configuration', async () => {
  const source = await readFile(workspaceURL, 'utf8');

  assert.match(source, /role="tablist"/);
  assert.doesNotMatch(source, /Add language/);
  assert.match(source, /useActiveLanguages/);
  assert.match(source, /language\.flag_emoji/);
  assert.match(source, /language\.locale === draft\.primary_locale/);
  assert.match(source, /languagePathField/);
  assert.match(source, /mt-3 grid min-w-0 grid-cols-12 gap-3/);
  assert.match(source, /replaceLanguagePath/);
  assert.match(source, /required: !primary/);
  assert.match(source, /LanguageConfigDialog/);
  assert.match(source, /LanguageManagementDialog/);
  assert.match(source, /onCloseAutoFocus/);
  assert.match(source, /returnFocusRef\.current/);
  assert.match(source, /Translate/);
  assert.match(source, /scopeType === 'site' && language\?\.effective_state === 'enabled'/);
  assert.match(source, /rememberAdminLanguage\(window\.localStorage, siteID, locale\)/);
  assert.match(source, /SiteLanguageSettings/);
  assert.match(source, /LanguageConfigurationFields/);
  assert.match(source, /\/admin\/posts\/categories/);
  assert.match(source, /\/admin\/posts\/tags/);
  assert.match(source, /Primary-language fallback; save to create this translation/);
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

test('opens the shared language management modal from each registry row', async () => {
  const source = await readFile(languagesURL, 'utf8');

  assert.match(source, /setSelectedLanguage\(language\)/);
  assert.match(source, /settingsTriggerRef\.current = event\.currentTarget/);
  assert.match(source, /LanguageManagementDialog/);
  assert.match(source, /Settings2/);
  assert.match(source, /aria-label=\{`\$\{__\('Settings'\)\}: \$\{language\.name\}`\}/);
});
