import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sourceURL = new URL('./CustomiserWorkspace.tsx', import.meta.url);

test('provides accessible desktop, tablet, and mobile preview controls', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /aria-label=\{__\('Preview size'\)\}/);
  assert.match(source, /label=\{__\('Desktop preview'\)\}/);
  assert.match(source, /label=\{__\('Tablet preview'\)\}/);
  assert.match(source, /label=\{__\('Mobile preview'\)\}/);
  assert.match(source, /aria-pressed=\{active\}/);
  assert.match(source, /max-w-\[768px\]/);
  assert.match(source, /max-w-\[390px\]/);
  assert.match(source, /lg:grid-cols-\[var\(--site-navigation-width\)_minmax\(0,1fr\)\]/);
});

test('preserves settings that the Customiser does not edit', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /phone: settings\.phone/);
  assert.match(source, /status: settings\.status/);
  assert.doesNotMatch(source, /access_mode/);
});

test('uses a focused section, subsection, and settings stack', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /useSearchParams/);
  assert.match(source, /customiserLocationFromSearch/);
  assert.match(source, /params\.set\('section'/);
  assert.match(source, /params\.set\('subsection'/);
  assert.match(source, /location\.section === null/);
  assert.match(source, /location\.subsection === null/);
  assert.match(source, /IDENTITY_SECTIONS/);
  assert.match(source, /STYLE_SECTIONS/);
  assert.match(source, /CUSTOMISER_SECTION_LABELS/);
  assert.match(source, /label=\{__\('Theme'\)\}/);
  assert.match(source, /label=\{__\('Navigation'\)\}/);
  assert.match(source, /label=\{__\('Widgets'\)\}/);
  assert.match(source, /label=\{__\('Site pages'\)\}/);
  assert.match(source, /CustomiserBack/);
  assert.doesNotMatch(source, /<Accordion/u);
});

test('keeps navigation and contextual editing compact in the live preview', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /aria-label=\{__\('Preview URL'\)\}/);
  assert.match(source, /next\.origin !== base\.origin/);
  assert.match(source, /__\('Open'\)/);
  assert.match(source, /__\('Hide controls'\)/);
  assert.match(source, /'Edit preview'/);
  assert.match(source, /document_\.addEventListener\('click', selectElement, true\)/);
  assert.match(source, /target\.closest\('button,input,select,textarea,form'\)/);
});

test('edits the typed Site design system and preserves per-field inheritance', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /design_system: settings\.design_system_overrides/);
  assert.match(source, /effectiveDraftDesignSystem/);
  assert.match(source, /design_system_is_network_default/);
  assert.match(source, /onChange\(field\.key, null\)/);
  assert.match(source, /siteApplicationURL\(environment\.data\.site_url/);
  assert.match(source, /presentation: \{/);
});

test('manages Theme, navigation, Widgets, cover, and Site pages without leaving the Customiser', async () => {
  const source = await readFile(sourceURL, 'utf8');

  assert.match(source, /<ThemeControls/u);
  assert.match(source, /<NavigationControls/u);
  assert.match(source, /<WidgetControls/u);
  assert.match(source, /<SitePageControls/u);
  assert.match(source, /useUpdateAdminThemeState/u);
  assert.match(source, /presentation: \{ \.\.\.draft\.presentation, widgets \}/u);
  assert.match(source, /homepage_post_id/u);
  assert.match(source, /posts_post_id/u);
  assert.match(source, /privacy_policy_post_id/u);
  assert.match(source, /cover_asset_id/u);
  assert.doesNotMatch(source, /Additional CSS/u);
});
