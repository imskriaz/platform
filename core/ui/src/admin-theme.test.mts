import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import {
  ADMIN_THEME_API_VERSION,
  ADMIN_THEME_DEFAULT_TOKENS,
  createAdminTheme,
  createAdminThemeRegistry,
  type AdminThemeShell,
} from './admin-theme.ts';

const Component = () => createElement('div');
const shell: AdminThemeShell = {
  Root: ({ children }) => createElement('div', null, children),
  Topbar: Component,
  Navigation: ({ children }) => createElement('nav', null, children),
  Content: ({ children }) => createElement('main', null, children),
  Footer: ({ children }) => createElement('footer', null, children),
};

test('registers an immutable Admin Theme with shell, menus, screens, tables, editors, settings, and assets', () => {
  const theme = createAdminTheme('classic-admin', { shell, tokens: { 'accent.primary': 'var(--brand-accent)' } }, ({
    register_menu,
    register_screen,
    register_table,
    register_editor_panel,
    register_settings_section,
    register_settings_field,
    register_asset,
  }) => {
    register_screen({ key: 'classic-admin.dashboard', area: 'site', kind: 'dashboard', route: '/admin/dashboard', title: 'Dashboard', capability: 'read', render: Component });
    register_screen({ key: 'classic-admin.settings', area: 'site', kind: 'settings', route: '/admin/settings', title: 'Settings', capability: 'manage_options', render: Component });
    register_menu({ key: 'classic-admin.dashboard-menu', area: 'site', page_title: 'Dashboard', menu_title: 'Dashboard', capability: 'read', menu_slug: 'dashboard', href: '/admin/dashboard', screen_key: 'classic-admin.dashboard' });
    register_table({ key: 'classic-admin.dashboard-table', screen_key: 'classic-admin.dashboard', label: 'Items', primary_column: 'name', columns: [{ key: 'name', label: 'Name', sortable: true, render: Component }] });
    register_editor_panel({ key: 'classic-admin.editor-panel', screen_key: 'classic-admin.dashboard', title: 'Details', render: Component });
    register_settings_section({ key: 'classic-admin.general-section', screen_key: 'classic-admin.settings', title: 'General' });
    register_settings_field({ key: 'classic-admin.brand-field', section_key: 'classic-admin.general-section', setting_key: 'brand_name', label: 'Brand name', type: 'select', options: [{ value: 'platform', label: 'Platform' }] });
    register_asset({ key: 'classic-admin.styles', kind: 'style', src: '/admin/classic.css', screen_key: 'classic-admin.dashboard' });
  });

  assert.equal(theme.apiVersion, ADMIN_THEME_API_VERSION);
  assert.equal(theme.tokens['accent.primary'], 'var(--brand-accent)');
  assert.equal(theme.tokens['surface.canvas'], ADMIN_THEME_DEFAULT_TOKENS['surface.canvas']);
  assert.ok(Object.isFrozen(theme));
  assert.ok(Object.isFrozen(theme.tokens));
  assert.ok(Object.isFrozen(theme.menus));
  assert.ok(Object.isFrozen(theme.tables[0].columns));
  assert.ok(Object.isFrozen(theme.settingsFields[0].options ?? []));
  assert.throws(() => (theme.menus as unknown as Array<unknown>).push({}));

  const registry = createAdminThemeRegistry([theme], 'classic-admin');
  assert.equal(registry.defaultKey, 'classic-admin');
  assert.deepEqual(registry.keys(), ['classic-admin']);
  assert.equal(registry.resolve('classic-admin').fallbackReason, null);
  assert.equal(registry.resolve('missing').fallbackReason, 'unknown');
  assert.equal(registry.resolve(undefined).fallbackReason, 'missing');
  assert.equal(registry.resolve('missing').theme, theme);
  assert.equal(registry.menus('classic-admin', 'site').length, 1);
  assert.equal(registry.screens('classic-admin', 'site').length, 2);
  assert.equal(registry.screen('classic-admin', 'classic-admin.settings')?.title, 'Settings');
  assert.equal(registry.table('classic-admin', 'classic-admin.dashboard-table')?.label, 'Items');
  assert.equal(registry.editorPanels('classic-admin', 'classic-admin.dashboard').length, 1);
  assert.equal(registry.settingsSections('classic-admin', 'classic-admin.settings').length, 1);
  assert.equal(registry.settingsFields('classic-admin', 'classic-admin.general-section').length, 1);
  assert.equal(registry.assets('classic-admin', 'classic-admin.dashboard').length, 1);
});

test('rejects invalid contribution ownership and cross-screen references', () => {
  assert.throws(() => createAdminTheme('classic-admin', { shell }, ({ register_screen }) => {
    register_screen({ key: 'other.dashboard', area: 'site', kind: 'dashboard', route: '/admin/dashboard', title: 'Dashboard', capability: 'read', render: Component });
  }), /namespaced to Admin Theme classic-admin/u);

  assert.throws(() => createAdminTheme('classic-admin', { shell }, ({ register_table }) => {
    register_table({ key: 'classic-admin.table', screen_key: 'classic-admin.missing', label: 'Items', columns: [{ key: 'name', label: 'Name', render: Component }] });
  }), /references unregistered screen/u);

  assert.throws(() => createAdminTheme('classic-admin', { shell }, ({ register_screen, register_screen: duplicate }) => {
    register_screen({ key: 'classic-admin.dashboard', area: 'site', kind: 'dashboard', route: '/admin/dashboard', title: 'Dashboard', capability: 'read', render: Component });
    duplicate({ key: 'classic-admin.dashboard', area: 'site', kind: 'dashboard', route: '/admin/dashboard-two', title: 'Dashboard', capability: 'read', render: Component });
  }), /registered more than once/u);
});

test('rejects unsafe tokens, asset URLs, and malformed screen contracts', () => {
  assert.throws(() => createAdminTheme('classic-admin', { shell, tokens: { 'surface.canvas': 'red; background:url(x)' } }, () => {}), /token surface.canvas has an invalid value/u);
  assert.throws(() => createAdminTheme('classic-admin', { shell }, ({ register_asset }) => {
    register_asset({ key: 'classic-admin.bad-script', kind: 'script', src: 'javascript:alert(1)' });
  }), /source is invalid/u);
  assert.throws(() => createAdminTheme('classic-admin', { shell }, ({ register_screen }) => {
    register_screen({ key: 'classic-admin.bad', area: 'site', kind: 'list', route: 'admin/list', title: 'List', capability: 'read', render: Component });
  }), /route.*invalid/u);
  assert.throws(() => createAdminTheme('classic-admin', { shell }, ({ register_settings_field }) => {
    register_settings_field({ key: 'classic-admin.select', section_key: 'classic-admin.general', setting_key: 'choice', label: 'Choice', type: 'select' });
  }), /select options are required/u);
});

test('requires a declared default theme and matching compiled manifest', () => {
  const theme = createAdminTheme('classic-admin', { shell }, () => {});
  assert.throws(() => createAdminThemeRegistry([theme], 'missing'), /does not contain default theme/u);
  assert.throws(() => createAdminThemeRegistry([{ manifest: { key: 'other-admin', apiVersion: ADMIN_THEME_API_VERSION }, theme }], 'classic-admin'), /does not match manifest/u);
  assert.throws(() => createAdminThemeRegistry([{ manifest: { key: 'classic-admin', apiVersion: 99 }, theme }], 'classic-admin'), /unsupported API version/u);
});
