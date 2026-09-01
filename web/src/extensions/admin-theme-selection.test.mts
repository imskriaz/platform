import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { createAdminTheme, createAdminThemeRegistry, type AdminThemeShell } from '@platform/ui/admin-theme';
import {
  adminThemePersistenceScope,
  adminThemeStorageKey,
  readRememberedAdminTheme,
  rememberAdminTheme,
  selectedAdminThemeKey,
} from './admin-theme-selection.ts';

const Component = () => createElement('div');
const shell: AdminThemeShell = {
  Root: ({ children }) => createElement('div', null, children),
  Topbar: Component,
  Navigation: ({ children }) => createElement('nav', null, children),
  Content: ({ children }) => createElement('main', null, children),
  Footer: ({ children }) => createElement('footer', null, children),
};
const core = createAdminTheme('core', { shell }, () => {});
const editorial = createAdminTheme('editorial', { shell }, () => {});
const registry = createAdminThemeRegistry([core, editorial], core.key);

test('scopes Admin Theme preferences independently by administration authority', () => {
  assert.equal(adminThemePersistenceScope({ area: 'platform', networkID: '2', siteID: '3' }), 'platform');
  assert.equal(adminThemePersistenceScope({ area: 'network', networkID: '2', siteID: '3' }), 'network.2');
  assert.equal(adminThemePersistenceScope({ area: 'site', networkID: '2', siteID: '3' }), 'site.3');
  assert.equal(adminThemeStorageKey('site.3'), 'platform.adminTheme.site.3');
});

test('persists only compiled Admin Theme keys', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };

  assert.equal(rememberAdminTheme(storage, 'site.3', registry, 'editorial'), true);
  assert.equal(readRememberedAdminTheme(storage, 'site.3'), 'editorial');
  assert.equal(rememberAdminTheme(storage, 'site.3', registry, 'removed-theme'), false);
  assert.equal(readRememberedAdminTheme(storage, 'site.3'), 'editorial');
});

test('resolves missing and removed persisted keys to the canonical Core fallback', () => {
  assert.equal(selectedAdminThemeKey(registry, null), 'core');
  assert.equal(selectedAdminThemeKey(registry, 'removed-theme'), 'core');
  assert.equal(selectedAdminThemeKey(registry, 'editorial'), 'editorial');
  assert.equal(selectedAdminThemeKey(registry, 'editorial', 'core'), 'core');
  assert.equal(selectedAdminThemeKey(registry, 'editorial', null), null);
});

test('storage failures fail closed without blocking the active page', () => {
  const storage = {
    getItem: () => { throw new Error('denied'); },
    setItem: () => { throw new Error('denied'); },
  };
  assert.equal(readRememberedAdminTheme(storage, 'site.3'), null);
  assert.equal(rememberAdminTheme(storage, 'site.3', registry, 'editorial'), true);
});
