import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADMIN_NAVIGATION_MAX_WIDTH,
  ADMIN_NAVIGATION_MIN_WIDTH,
  clampAdminNavigationWidth,
  readRememberedAdminNavigationWidth,
  rememberAdminNavigationWidth,
} from './adminNavigationWidth.ts';

test('admin navigation widths stay within the bounded desktop range', () => {
  assert.equal(clampAdminNavigationWidth(100), ADMIN_NAVIGATION_MIN_WIDTH);
  assert.equal(clampAdminNavigationWidth(301.6), 302);
  assert.equal(clampAdminNavigationWidth(999), ADMIN_NAVIGATION_MAX_WIDTH);
});

test('admin navigation width preferences tolerate malformed storage and persist clamped values', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  const scope = 'site.7';
  assert.equal(readRememberedAdminNavigationWidth(storage, scope), null);
  rememberAdminNavigationWidth(storage, scope, 500);
  assert.equal(readRememberedAdminNavigationWidth(storage, scope), ADMIN_NAVIGATION_MAX_WIDTH);
  values.set('platform.adminNavigationWidth.site.7', 'not-a-width');
  assert.equal(readRememberedAdminNavigationWidth(storage, scope), null);
});
