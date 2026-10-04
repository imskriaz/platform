import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('Admin Theme web adapter delegates resolution to the canonical Core contract', async () => {
  const source = await readFile(new URL('./admin-theme.tsx', import.meta.url), 'utf8');
  assert.match(source, /createAdminThemeRegistry/u);
  assert.match(source, /createWebAdminThemeRegistry/u);
  assert.match(source, /createInstalledAdminThemeRegistry/u);
  assert.match(source, /resolveAdminTheme/u);
  assert.match(source, /AdminThemeProvider/u);
  assert.match(source, /useAdminTheme/u);
  assert.match(source, /coreAdminThemeRegistry/u);
  assert.match(source, /installedAdminThemeRegistry/u);
  assert.match(source, /useAdminThemeSelection/u);
  assert.match(source, /availableThemeKeys/u);
  assert.match(source, /selectTheme/u);
  assert.match(source, /data-admin-slot/u);
  assert.match(source, /fallbackReason/u);
  assert.doesNotMatch(source, /bg-\[/u);
  assert.doesNotMatch(source, /#[0-9a-f]{3,8}/iu);
  assert.match(source, /'--link': tokens\['accent\.primary'\]/u);
  assert.match(source, /'--accent-hover': tokens\['accent\.strong'\]/u);
  assert.match(source, /'--accent-strong': tokens\['accent\.strong'\]/u);
  assert.match(source, /'--on-accent': tokens\['text\.inverse'\]/u);
  assert.match(source, /'--on-danger': tokens\['text\.inverse'\]/u);
});

test('production AdminShell consumes the scoped persisted Admin Theme selection', async () => {
  const source = await readFile(new URL('../components/admin-v2/AdminShell.tsx', import.meta.url), 'utf8');
  assert.match(source, /adminThemeRegistry = installedAdminThemeRegistry/u);
  assert.match(source, /adminThemePersistenceScope\(\{/u);
  assert.match(source, /useAdminThemeSelection\(\{/u);
  assert.match(source, /themeKey=\{selectedAdminThemeKey\}/u);
  assert.match(source, /onSelectTheme=\{selectAdminTheme\}/u);
  assert.match(source, /data-admin-theme=\{adminTheme\.key\}/u);
});

test('portals inherit the resolved Admin Theme and leaving admin restores prior document styles', async () => {
  const source = await readFile(new URL('./admin-theme.tsx', import.meta.url), 'utf8');
  const provider = source.slice(source.indexOf('export function AdminThemeProvider'), source.indexOf('export function useAdminTheme()'));
  assert.match(provider, /useEffect\(\(\) =>/u);
  assert.match(provider, /document\.documentElement\.style/u);
  assert.match(provider, /Object\.entries\(adminThemeStyle\(resolution\.theme\.tokens\)\)/u);
  assert.match(provider, /previousValue: style\.getPropertyValue\(property\)/u);
  assert.match(provider, /priority: style\.getPropertyPriority\(property\)/u);
  assert.match(provider, /return \(\) => \{/u);
  assert.match(provider, /style\.setProperty\(property, previousValue, priority\)/u);
  assert.match(provider, /else style\.removeProperty\(property\)/u);
  assert.match(provider, /\[resolution\.theme\.tokens\]/u);
});

test('admin row actions and notices use the readable link role rather than filled-surface hover colors', async () => {
  const sources = await Promise.all([
    readFile(new URL('../features/forms/FormsWorkspace.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../components/admin-v2/DatabaseWorkspace.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../app/globals.css', import.meta.url), 'utf8'),
  ]);
  for (const source of sources) {
    assert.match(source, /var\(--link\)/u);
    assert.doesNotMatch(source, /text-\[var\(--(?:accent-hover|teal-700)\)\]/u);
  }
  assert.doesNotMatch(sources[2], /color: var\(--teal-700\)/u);
});

test('public and local Site design mappings use the same strong filled color authority', async () => {
  const sources = await Promise.all([
    readFile(new URL('../app/appearance.css', import.meta.url), 'utf8'),
    readFile(new URL('../lib/siteDesignSystem.ts', import.meta.url), 'utf8'),
  ]);
  assert.match(sources[0], /--accent-strong: var\(--site-primary\)/u);
  assert.match(sources[0], /--danger-strong: var\(--site-danger\)/u);
  assert.match(sources[1], /'--accent-strong': 'var\(--site-primary\)'/u);
  assert.match(sources[1], /'--danger-strong': 'var\(--site-danger\)'/u);
});
