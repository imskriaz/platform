import assert from 'node:assert/strict';
import test from 'node:test';
import {
  composeSiteTheme,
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

function registration(key, _isDefault = false, slotApiVersion = SITE_THEME_SLOT_API_VERSION) {
  return { manifest: { key, slotApiVersion }, theme: theme(key, slotApiVersion) };
}

test('resolves a compiled theme and falls back to its single default', () => {
  const registry = createSiteThemeRegistry([
    registration('default'),
    registration('alternate'),
  ], 'default');

  assert.equal(registry.resolve('alternate').theme.key, 'alternate');
  assert.equal(registry.resolve('alternate').fallbackReason, null);
  assert.equal(registry.resolve('missing').theme.key, 'default');
  assert.equal(registry.resolve('missing').fallbackReason, 'unknown');
  assert.equal(registry.resolve(undefined).fallbackReason, 'missing');
  assert.deepEqual(registry.keys(), ['default', 'alternate']);
});

test('composes a child Theme deterministically over its parent', () => {
  const parent = theme('parent');
  const ChildHome = () => null;
  const composed = composeSiteTheme(parent, {
    key: 'child',
    Home: ChildHome,
    menuLocations: [{ id: 'primary', label: 'Child primary' }, { id: 'secondary', label: 'Secondary' }],
  });
  assert.equal(composed.key, 'child');
  assert.equal(composed.Home, ChildHome);
  assert.equal(composed.Header, parent.Header);
  assert.deepEqual(composed.menuLocations, [
    { id: 'primary', label: 'Child primary' },
    { id: 'secondary', label: 'Secondary' },
  ]);
  assert.ok(Object.isFrozen(composed));
  assert.throws(() => composeSiteTheme(parent, { key: 'child', slotApiVersion: 99 }), /unsupported/u);
});

test('uses the compiled Twenty Twenty-Five key when no default is supplied', () => {
  const registry = createSiteThemeRegistry([
    registration('twentytwentyfive'),
    registration('alternate'),
  ]);
  assert.equal(registry.resolve('missing').theme.key, 'twentytwentyfive');
});

test('rejects incompatible, duplicate, and ambiguous theme registrations', () => {
  assert.throws(() => createSiteThemeRegistry([
    registration('broken', false, SITE_THEME_SLOT_API_VERSION + 1),
  ], 'broken'), /unsupported Site Theme/u);
  assert.throws(() => createSiteThemeRegistry([{
    manifest: { key: 'broken', slotApiVersion: SITE_THEME_SLOT_API_VERSION },
    theme: {
      ...theme('broken'),
      blockTheme: { key: 'other', apiVersion: BLOCK_THEME_API_VERSION, renderers: [] },
    },
  }]), /incompatible block renderer contract/u);
  assert.throws(() => createSiteThemeRegistry([registration('default'), registration('default')], 'default'), /registered more than once/u);
  assert.throws(() => createSiteThemeRegistry([registration('one'), registration('two')], 'default'), /default theme/u);
  assert.throws(() => createSiteThemeRegistry([{
    manifest: { key: 'broken', slotApiVersion: SITE_THEME_SLOT_API_VERSION },
    theme: { ...theme('broken'), Header: null },
  }]), /invalid slot component/u);
});
