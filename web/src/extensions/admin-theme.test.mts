import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import type { SiteDesignSystem } from '@platform/api-client';
import { adminThemeStyle, installedAdminThemeRegistry, resolveAdminTheme } from './admin-theme.tsx';
import { siteDesignSystemStyle } from '../lib/siteDesignSystem.ts';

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
  assert.match(provider, /siteDesignSystemStyle\(designSystem\)/u);
  assert.match(provider, /adminThemeStyle\(resolution\.theme\.tokens\)/u);
  assert.match(provider, /property\.startsWith\('--'\)/u);
  assert.match(provider, /previousValue: style\.getPropertyValue\(property\)/u);
  assert.match(provider, /priority: style\.getPropertyPriority\(property\)/u);
  assert.match(provider, /return \(\) => \{/u);
  assert.match(provider, /style\.setProperty\(property, previousValue, priority\)/u);
  assert.match(provider, /else style\.removeProperty\(property\)/u);
  assert.match(provider, /\[designSystem, resolution\.theme\.tokens\]/u);
});

test('portal tokens follow the typed Site design, update on Site changes and restore exact prior styles', async () => {
  const source = await readFile(new URL('./admin-theme.tsx', import.meta.url), 'utf8');
  const parsed = ts.createSourceFile('admin-theme.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const provider = parsed.statements.find(statement => ts.isFunctionDeclaration(statement) && statement.name?.text === 'AdminThemeProvider');
  assert.ok(provider);
  const compiled = ts.transpileModule(provider.getText(parsed), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const styles = new Map<string, { value: string; priority: string }>([
    ['--site-control-height', { value: '41px', priority: 'important' }],
    ['fontSize', { value: '19px', priority: '' }], ['--unrelated', { value: 'preserved', priority: '' }],
  ]);
  const original = structuredClone(styles);
  const style = {
    getPropertyValue: (property: string) => styles.get(property)?.value ?? '',
    getPropertyPriority: (property: string) => styles.get(property)?.priority ?? '',
    setProperty: (property: string, value: string, priority = '') => { styles.set(property, { value, priority }); },
    removeProperty: (property: string) => { styles.delete(property); },
  };
  let effect!: () => () => void;
  const loaded = { exports: {} as { AdminThemeProvider: (props: Record<string, unknown>) => unknown } };
  const execute = vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`, {
    document: { documentElement: { style } }, resolveAdminTheme, adminThemeStyle, siteDesignSystemStyle,
    AdminThemeContext: { Provider: 'ThemeContext' }, useEffect: (callback: typeof effect) => { effect = callback; },
    useCallback: (callback: unknown) => callback, useMemo: (callback: () => unknown) => callback(),
  });
  execute((name: string) => name === 'react/jsx-runtime' ? { jsx: () => null } : assert.fail(name), loaded, loaded.exports);
  const design: SiteDesignSystem = {
    logo_asset_id: null, primary_color: '#111111', secondary_color: '#222222', accent_color: '#333333',
    background_color: '#FFFFFF', surface_color: '#F8F8F8', text_color: '#111111', muted_text_color: '#666666',
    border_color: '#DDDDDD', link_color: '#0000EE', focus_color: '#0000EE', success_color: '#008000',
    warning_color: '#AA6600', danger_color: '#CC0000', body_font: 'system', heading_font: 'system', base_font_size: 18,
    heading_scale: 1.25, body_line_height: 1.5, heading_weight: 700, letter_spacing: 0, spacing_scale: 1,
    page_gutter: 24, section_gap: 32, component_gap: 24, card_padding: 16, content_width: 1200, wide_content_width: 1600,
    header_height: 64, navigation_width: 240, control_radius: 4, card_radius: 4, border_width: 1, shadow_preset: 'subtle',
    control_height: 48, button_size: 'md', icon_size: 20, input_density: 'comfortable', focus_ring_width: 2,
    card_treatment: 'bordered', navigation_treatment: 'plain', field_treatment: 'outline', button_treatment: 'solid',
    motion_preset: 'standard', transition_duration: 150,
  };
  for (const selected of [design, { ...design, control_height: 56, component_gap: 32 }]) {
    loaded.exports.AdminThemeProvider({ registry: installedAdminThemeRegistry, designSystem: selected, children: null });
    const cleanup = effect();
    assert.equal(style.getPropertyValue('--site-control-height'), `${selected.control_height}px`);
    assert.equal(style.getPropertyValue('--site-component-gap'), `${selected.component_gap}px`);
    assert.equal(style.getPropertyValue('--site-font-size'), '18px');
    assert.equal(style.getPropertyValue('--admin-control-height'), 'var(--site-control-height)');
    assert.equal(style.getPropertyValue('--surface'), installedAdminThemeRegistry.resolve(undefined).theme.tokens['surface.panel']);
    assert.equal(style.getPropertyValue('fontSize'), '19px', 'Only CSS variables may be published to the document');
    cleanup(); assert.deepEqual(styles, original, 'Public values and priorities survive Site changes and admin unmount');
  }
  loaded.exports.AdminThemeProvider({ registry: installedAdminThemeRegistry, children: null });
  const cleanup = effect();
  assert.equal(style.getPropertyValue('--site-control-height'), '41px', 'Unavailable Site data does not invent a design');
  cleanup(); assert.deepEqual(styles, original);
});

test('builder portal controls retain shared spacing and touch rules for placement and both clipboard editors', async () => {
  const css = await readFile(new URL('../../../core/ui/src/page-builder.css', import.meta.url), 'utf8');
  const controls = css.match(/\.platform-page-builder-search input, \.platform-page-builder-search select, \.platform-page-builder-search textarea \{([^}]+)\}/u)?.[1];
  assert.ok(controls);
  assert.match(controls, /min-height: max\(44px, var\(--site-control-height\)\)/u);
  assert.match(controls, /padding-inline: calc\(var\(--site-component-gap\) \/ 2\)/u);
  assert.match(css, /\.platform-page-builder-search textarea \{ padding-block: calc\(var\(--site-component-gap\) \/ 2\)/u);
  assert.match(css, /\.platform-page-builder-inline-editor \{[^}]*padding: calc\(var\(--site-component-gap\) \/ 2\)/u);
  const shell = await readFile(new URL('../components/admin-v2/AdminShell.tsx', import.meta.url), 'utf8');
  assert.match(shell, /<AdminThemeProvider[^>]*designSystem=\{siteInfo\.data\?\.design_system\}/u);
});

test('admin row actions and notices use the readable link role rather than filled-surface hover colors', async () => {
  const sources = await Promise.all([
    readFile(new URL('../../../plugins/forms/src/browser/FormsWorkspace.tsx', import.meta.url), 'utf8'),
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
