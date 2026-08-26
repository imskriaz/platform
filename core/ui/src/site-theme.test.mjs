import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createSiteThemeRegistry,
  SITE_THEME_SLOT_API_VERSION,
} from './site-theme.ts';
import { BLOCK_THEME_API_VERSION, createBlockTheme } from './block-theme.ts';

function theme(key, slotApiVersion = SITE_THEME_SLOT_API_VERSION) {
  const Component = () => null;
  return {
    key,
    slotApiVersion,
    blockTheme: createBlockTheme(key, () => {}),
    formAdapter: {},
    menuLocations: [],
    widgetAreas: [],
    Root: Component,
    Header: Component,
    Footer: Component,
    Home: Component,
    Page: Component,
    Collection: Component,
    Card: Component,
    Pagination: Component,
    Auth: Component,
  };
}

function registration(key, isDefault = false, slotApiVersion = SITE_THEME_SLOT_API_VERSION) {
  return { manifest: { key, theme: { isDefault, slotApiVersion } }, theme: theme(key, slotApiVersion) };
}

test('resolves a compiled theme and falls back to its single default', () => {
  const registry = createSiteThemeRegistry([
    registration('default', true),
    registration('alternate'),
  ]);

  assert.equal(registry.resolve('alternate').theme.key, 'alternate');
  assert.equal(registry.resolve('alternate').fallbackReason, null);
  assert.equal(registry.resolve('missing').theme.key, 'default');
  assert.equal(registry.resolve('missing').fallbackReason, 'unknown');
  assert.equal(registry.resolve(undefined).fallbackReason, 'missing');
  assert.deepEqual(registry.keys(), ['default', 'alternate']);
});

test('rejects incompatible, duplicate, and ambiguous theme registrations', () => {
  assert.throws(() => createSiteThemeRegistry([
    registration('broken', true, SITE_THEME_SLOT_API_VERSION + 1),
  ]), /unsupported Site Theme/u);
  assert.throws(() => createSiteThemeRegistry([{
    manifest: { key: 'broken', theme: { isDefault: true, slotApiVersion: SITE_THEME_SLOT_API_VERSION } },
    theme: {
      ...theme('broken'),
      blockTheme: { key: 'other', apiVersion: BLOCK_THEME_API_VERSION, renderers: [] },
    },
  }]), /incompatible block renderer contract/u);
  assert.throws(() => createSiteThemeRegistry([registration('default', true), registration('default')]), /registered more than once/u);
  assert.throws(() => createSiteThemeRegistry([registration('one', true), registration('two', true)]), /exactly one default/u);
});
