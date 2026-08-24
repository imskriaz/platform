import assert from 'node:assert/strict';
import test from 'node:test';
import type { PackageLifecycleRow } from '../admin-roles-packages/types.ts';
import { CompiledPackageCatalog, DEFAULT_THEME_KEY, type CompiledPackageRegistration } from './catalog.ts';
import { resolveNearestPackageLifecycle } from './lifecycle.ts';
import { resolveSiteTheme } from './theme-resolver.ts';

const packages = [
  theme(DEFAULT_THEME_KEY, true),
  theme('community', false),
  theme('network-brand', false),
] satisfies readonly CompiledPackageRegistration[];
const catalog = new CompiledPackageCatalog(packages);

test('resolves the nearest enabled compiled theme for a Site', () => {
  const rows: PackageLifecycleRow[] = [
    row(DEFAULT_THEME_KEY, 'enabled', null, null),
    row('community', 'enabled', '7', null),
    row('network-brand', 'enabled', '7', '11'),
  ];

  const resolved = resolveSiteTheme(catalog, rows, { networkId: '7', siteId: '11' });

  assert.equal(resolved.key, 'network-brand');
  assert.equal(resolved.source?.scopeType, 'site');
  assert.equal(resolved.reason, 'activation');
});

test('uses each package key when resolving lifecycle from a mixed row set', () => {
  const community = catalog.themes().find(({ key }) => key === 'community')!;
  const lifecycle = resolveNearestPackageLifecycle(
    { scopeType: 'site', networkId: '7', siteId: '11' },
    [row('network-brand', 'enabled', '7', '11'), row('community', 'enabled', null, null)],
    community,
  );

  assert.equal(lifecycle.state, 'enabled');
  assert.equal(lifecycle.source?.scopeType, 'platform');
});

test('a nearer disabled row prevents inheritance for that theme', () => {
  const resolved = resolveSiteTheme(catalog, [
    row('community', 'enabled', null, null),
    row('community', 'disabled', '7', '11'),
  ], { networkId: '7', siteId: '11' });

  assert.equal(resolved.key, DEFAULT_THEME_KEY);
  assert.equal(resolved.reason, 'default_no_activation');
});

test('a child Network uses the nearest ancestor package row by hierarchy depth', () => {
  const community = catalog.themes().find(({ key }) => key === 'community')!;
  const lifecycle = resolveNearestPackageLifecycle(
    { scopeType: 'site', networkId: '9', siteId: '11' },
    [
      { ...row('community', 'enabled', '2', null), networkDepth: 0 },
      { ...row('community', 'disabled', '7', null), networkDepth: 1 },
      { ...row('community', 'enabled', null, null) },
    ],
    community,
  );

  assert.equal(lifecycle.state, 'disabled');
  assert.deepEqual(lifecycle.source, { scopeType: 'network', networkId: '7' });
});

test('falls back to the compiled default when equally near themes conflict', () => {
  const resolved = resolveSiteTheme(catalog, [
    row('community', 'enabled', '7', null),
    row('network-brand', 'enabled', '7', null),
  ], { networkId: '7', siteId: '11' });

  assert.equal(resolved.key, DEFAULT_THEME_KEY);
  assert.equal(resolved.source, null);
  assert.equal(resolved.reason, 'default_conflict');
});

function theme(key: string, isDefault: boolean): CompiledPackageRegistration {
  return {
    type: 'theme',
    manifest: {
      key,
      type: 'theme',
      name: key,
      summary: `${key} theme.`,
      version: '1.0.0',
      hostApi: 1,
      allowedScopes: ['platform', 'network', 'site'],
      dependencies: [],
      theme: { isDefault, slotApiVersion: 1 },
    },
  };
}

function row(
  packageKey: string,
  status: PackageLifecycleRow['status'],
  networkId: string | null,
  siteId: string | null,
): PackageLifecycleRow {
  return { packageKey, packageType: 'theme', status, networkId, siteId };
}
