import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import {
  activeLanguages,
  ActiveLanguagesService,
  type LanguageManifest,
  type TransactionRunner,
  validateLanguageCatalog,
} from './service.ts';

const manifests: LanguageManifest[] = [
  { key: 'language-two', name: 'Language Two', locale: 'bb', pathSegment: 'bb',
    allowedScopes: ['platform', 'network', 'site'] },
  { key: 'language-one', name: 'Language One', locale: 'aa', pathSegment: 'aa',
    allowedScopes: ['platform', 'network', 'site'] },
];

const tenant: TenantContext = {
  network_id: '2', network_name: 'Network', site_id: '20', site_name: 'Site',
  site_icon_url: null, url: 'http://example.test', scope: 'site', surface: 'website',
  access_mode: 'public',
  origin: 'http://example.test', path_prefix: '/',
};

test('resolves language lifecycle from Site through Network to Platform', () => {
  const catalog = validateLanguageCatalog(manifests);
  assert.deepEqual(activeLanguages(catalog, [
    { networkId: null, siteId: null, packageKey: 'language-one',
      packageType: 'language', status: 'enabled' },
    { networkId: '2', siteId: null, packageKey: 'language-two',
      packageType: 'language', status: 'enabled' },
    { networkId: '2', siteId: '20', packageKey: 'language-two',
      packageType: 'language', status: 'disabled' },
  ], tenant), [{
    package_key: 'language-one', name: 'Language One', locale: 'aa', path_segment: 'aa',
  }]);
});

test('uses the nearest ancestor Network language override', () => {
  const catalog = validateLanguageCatalog([manifests[0]!]);
  assert.deepEqual(activeLanguages(catalog, [
    { networkId: null, siteId: null, packageKey: 'language-two',
      packageType: 'language', status: 'disabled' },
    { networkId: '1', siteId: null, networkDepth: 0, packageKey: 'language-two',
      packageType: 'language', status: 'enabled' },
    { networkId: '2', siteId: null, networkDepth: 1, packageKey: 'language-two',
      packageType: 'language', status: 'disabled' },
  ], tenant), []);
});

test('fails closed on a mismatched lifecycle package type', () => {
  const catalog = validateLanguageCatalog([manifests[0]!]);
  assert.deepEqual(activeLanguages(catalog, [{
    networkId: '2', siteId: '20', packageKey: 'language-two',
    packageType: 'theme', status: 'enabled',
  }], tenant), []);
});

test('rejects duplicate lifecycle authority rows', () => {
  const catalog = validateLanguageCatalog([manifests[0]!]);
  const row = {
    networkId: '2', siteId: '20', packageKey: 'language-two',
    packageType: 'language', status: 'enabled',
  };
  assert.throws(() => activeLanguages(catalog, [row, row], tenant));
});

test('validates, deduplicates, and deterministically orders compiled language manifests', () => {
  assert.deepEqual(validateLanguageCatalog(manifests).map((item) => item.key), [
    'language-one', 'language-two',
  ]);
  assert.throws(() => validateLanguageCatalog([
    manifests[0]!,
    { ...manifests[1]!, locale: manifests[0]!.locale },
  ]));
  assert.throws(() => validateLanguageCatalog([{
    ...manifests[0]!, allowedScopes: ['site', 'site'],
  }]));
});

test('loads lifecycle rows in resolved tenant RLS context', async () => {
  let context: Parameters<TransactionRunner>[0] | undefined;
  let packageKeys: readonly string[] = [];
  const service = new ActiveLanguagesService(manifests, {
    listLifecycle: async (_client, _tenant, keys) => {
      packageKeys = keys;
      return [{ networkId: null, siteId: null, packageKey: 'language-one',
        packageType: 'language', status: 'enabled' }];
    },
  }, async (value, operation) => {
    context = value;
    return operation({} as PoolClient);
  });

  assert.deepEqual(await service.list(tenant), [{
    package_key: 'language-one', name: 'Language One', locale: 'aa', path_segment: 'aa',
  }]);
  assert.deepEqual(packageKeys, ['language-one', 'language-two']);
  assert.deepEqual(context, { networkId: '2', siteId: '20' });
});
