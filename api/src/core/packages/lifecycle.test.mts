import assert from 'node:assert/strict';
import test from 'node:test';
import type { AdminScope, PackageLifecycleRow, PackageManifest } from '../admin-roles-packages/types.ts';
import { resolveEffectivePackageLifecycle, resolveNearestPackageLifecycle } from './lifecycle.ts';

const manifest: PackageManifest = {
  key: 'sample-module',
  type: 'module',
  name: 'Sample module',
  summary: 'Sample module.',
  version: '1.0.0',
  hostApi: 1,
  allowedScopes: ['platform', 'network', 'site'],
};

const siteScope: AdminScope = { scopeType: 'site', networkId: '2', siteId: '9' };

test('package lifecycle resolves the nearest explicit scope', () => {
  const rows: PackageLifecycleRow[] = [
    row(null, null, 'enabled'),
    row('1', null, 'enabled', 0),
    row('2', null, 'disabled', 1),
    row('2', '9', 'enabled'),
  ];

  assert.deepEqual(resolveNearestPackageLifecycle(siteScope, rows, manifest), {
    state: 'enabled',
    source: siteScope,
  });
});

test('package lifecycle uses the nearest Network override when the Site inherits', () => {
  const rows: PackageLifecycleRow[] = [
    row(null, null, 'enabled'),
    row('1', null, 'enabled', 0),
    row('2', null, 'disabled', 1),
  ];

  assert.deepEqual(resolveNearestPackageLifecycle(siteScope, rows, manifest), {
    state: 'disabled',
    source: { scopeType: 'network', networkId: '2' },
  });
});

test('package lifecycle uses the Platform default when lower scopes inherit', () => {
  assert.deepEqual(resolveNearestPackageLifecycle(siteScope, [row(null, null, 'enabled')], manifest), {
    state: 'enabled',
    source: { scopeType: 'platform' },
  });
});

test('package lifecycle ignores rows at scopes the manifest does not permit', () => {
  const platformOnly = { ...manifest, allowedScopes: ['platform'] as const };
  const rows: PackageLifecycleRow[] = [
    row(null, null, 'enabled'),
    row('2', null, 'disabled', 1),
    row('2', '9', 'disabled'),
  ];

  assert.deepEqual(resolveNearestPackageLifecycle(siteScope, rows, platformOnly), {
    state: 'enabled',
    source: { scopeType: 'platform' },
  });
});

test('effective lifecycle fails closed when a required package is inactive or unavailable', () => {
  const dependent = {
    ...manifest,
    key: 'dependent',
    dependencies: [{ key: manifest.key, version: manifest.version }],
  };
  const manifests = new Map([[manifest.key, manifest], [dependent.key, dependent]]);
  const rows = [
    row(null, null, 'disabled'),
    { ...row(null, null, 'enabled'), packageKey: dependent.key },
  ];

  assert.equal(resolveEffectivePackageLifecycle(siteScope, rows, dependent, manifests).state, 'disabled');
  assert.equal(resolveEffectivePackageLifecycle(siteScope, rows, dependent, new Map([[dependent.key, dependent]])).state, 'disabled');
});

function row(
  networkId: string | null,
  siteId: string | null,
  status: PackageLifecycleRow['status'],
  networkDepth?: number,
): PackageLifecycleRow {
  return {
    networkId,
    siteId,
    ...(networkDepth === undefined ? {} : { networkDepth }),
    packageKey: manifest.key,
    packageType: manifest.type,
    status,
  };
}
