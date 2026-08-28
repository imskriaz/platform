import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const [plugins, themes, languages] = await Promise.all([
  readFile(new URL('./PluginsWorkspace.tsx', import.meta.url), 'utf8'),
  readFile(new URL('./ThemesWorkspace.tsx', import.meta.url), 'utf8'),
  readFile(new URL('./LanguagesWorkspace.tsx', import.meta.url), 'utf8'),
]);

test('Plugins use a familiar list with lifecycle and Marketplace installation', () => {
  assert.match(plugins, /AdminListTable/u);
  assert.match(plugins, /Bulk actions/u);
  assert.match(plugins, /PluginMarketplaceDialog/u);
  assert.match(plugins, /Install Now/u);
  assert.match(plugins, /plugin_key/u);
  assert.match(plugins, /slug: plugin\.slug/u);
  assert.match(plugins, /ExtensionSettingsDialog/u);
  assert.match(plugins, /Settings2/u);
});

test('Themes use a visual gallery with active treatment, installation, and Site customisation', () => {
  assert.match(themes, /sm:grid-cols-2 xl:grid-cols-3/u);
  assert.match(themes, /Active Theme/u);
  assert.match(themes, /ThemeMarketplaceDialog/u);
  assert.match(themes, /scopeType === 'site' \? <Button asChild size="sm" variant="outline"><SiteLink href="\/admin\/customiser">\{__\('Customise'\)\}<\/SiteLink><\/Button>/u);
  assert.match(themes, /\/admin\/customiser/u);
  assert.match(themes, /theme_key/u);
  assert.match(themes, /slug: theme\.slug/u);
  assert.match(themes, /ExtensionSettingsDialog/u);
  assert.match(themes, /Settings2/u);
});

test('Languages have their own list, activation, and General settings entry', () => {
  assert.match(languages, /useAdminLanguages/u);
  assert.match(languages, /LanguageMarketplaceDialog/u);
  assert.match(languages, /useLanguageMarketplace/u);
  assert.match(languages, /LanguageGeneralDialog/u);
  assert.match(languages, /General settings/u);
  assert.match(languages, /language_key/u);
  assert.match(languages, /slug: language\.slug/u);
  assert.match(languages, /LanguageManagementDialog/u);
});

test('none of the independent surfaces selects a lifecycle kind through the URL', () => {
  for (const source of [plugins, themes, languages]) {
    assert.doesNotMatch(source, /useSearchParams|[?&]type=/u);
  }
});
