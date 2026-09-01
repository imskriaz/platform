import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveEffectiveLifecycle, resolveNearestLifecycle, type LifecycleManifest, type LifecycleRow } from './resolve.ts';
import type { AdminScope } from '../admin-control/types.ts';

const scope: AdminScope = { scopeType: 'site', networkId: '2', siteId: '9' };
const manifest: LifecycleManifest = { key: 'sample-plugin', version: '1.0.0', allowedScopes: ['platform', 'network', 'site'], dependencies: [] };
const row = (networkId: string | null, siteId: string | null, status: LifecycleRow['status'], networkDepth?: number): LifecycleRow => ({ networkId, siteId, status, key: manifest.key, ...(networkDepth === undefined ? {} : { networkDepth }) });

test('lifecycle resolves the nearest permitted scope', () => {
  assert.deepEqual(resolveNearestLifecycle(scope, [row(null, null, 'enabled'), row('1', null, 'enabled', 0), row('2', null, 'disabled', 1), row('2', '9', 'enabled')], manifest), { state: 'enabled', source: scope });
  assert.deepEqual(resolveNearestLifecycle(scope, [row(null, null, 'enabled'), row('2', null, 'disabled', 1)], manifest), { state: 'disabled', source: { scopeType: 'network', networkId: '2' } });
});

test('lifecycle fails closed when a dependency is unavailable or inactive', () => {
  const dependent = { ...manifest, key: 'dependent', dependencies: [{ key: manifest.key, version: manifest.version }] };
  const manifests = new Map([[manifest.key, manifest], [dependent.key, dependent]]);
  assert.equal(resolveEffectiveLifecycle(scope, [row(null, null, 'disabled'), { ...row(null, null, 'enabled'), key: dependent.key }], dependent, manifests).state, 'disabled');
  assert.equal(resolveEffectiveLifecycle(
    scope,
    [{ ...row('2', '9', 'enabled'), key: dependent.key }],
    dependent,
    manifests,
    { activationMode: 'site-only', dependencyMode: 'available' },
  ).state, 'enabled');
});

test('Platform availability does not activate a Plugin or Language below Platform', () => {
  const rows = [row(null, null, 'enabled')];
  assert.equal(resolveEffectiveLifecycle(scope, rows, manifest, new Map([[manifest.key, manifest]])).state, 'disabled');
  assert.equal(resolveEffectiveLifecycle({ scopeType: 'platform' }, rows, manifest, new Map([[manifest.key, manifest]])).state, 'enabled');
});

test('Theme activation is Site-only while Network remains an availability scope', () => {
  const rows = [row(null, null, 'enabled'), row('2', null, 'enabled', 1)];
  assert.equal(resolveEffectiveLifecycle({ scopeType: 'network', networkId: '2' }, rows, manifest, new Map([[manifest.key, manifest]]), { activationMode: 'site-only' }).state, 'disabled');
  assert.equal(resolveEffectiveLifecycle(scope, [...rows, row('2', '9', 'enabled')], manifest, new Map([[manifest.key, manifest]]), { activationMode: 'site-only' }).state, 'enabled');
});
