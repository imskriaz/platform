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
  { key: 'language-two', name: 'Language Two', summary: 'Language Two.', author: 'Platform Test Team', version: '1.0.0', hostApi: 1, dependencies: [], locale: 'bb', flagEmoji: '🇧🇩', pathSegment: 'bb', catalogs: [],
    allowedScopes: ['platform', 'network', 'site'] },
  { key: 'language-one', name: 'Language One', summary: 'Language One.', author: 'Platform Test Team', version: '1.0.0', hostApi: 1, dependencies: [], locale: 'aa', flagEmoji: '🇬🇧', pathSegment: 'aa', catalogs: [],
    allowedScopes: ['platform', 'network', 'site'] },
];

const tenant: TenantContext = {
  network_id: '2', network_name: 'Network', site_id: '20', site_name: 'Site',
  site_icon_url: null, url: 'http://example.test', scope: 'site', status: 'public',
  origin: 'http://example.test', path_prefix: '/',
};

test('resolves language lifecycle from Site through Network to Platform', () => {
  const catalog = validateLanguageCatalog(manifests);
  assert.deepEqual(activeLanguages(catalog, [
    { networkId: null, siteId: null, key: 'language-one', status: 'enabled' },
    { networkId: '2', siteId: null, key: 'language-two', status: 'enabled' },
    { networkId: '2', siteId: '20', key: 'language-two', status: 'disabled' },
  ], tenant), []);
});

test('uses the nearest ancestor Network language override', () => {
  const catalog = validateLanguageCatalog([manifests[0]!]);
  assert.deepEqual(activeLanguages(catalog, [
    { networkId: null, siteId: null, key: 'language-two', status: 'disabled' },
    { networkId: '1', siteId: null, networkDepth: 0, key: 'language-two', status: 'enabled' },
    { networkId: '2', siteId: null, networkDepth: 1, key: 'language-two', status: 'disabled' },
  ], tenant), []);
});

test('uses the Site language path without changing the language locale', () => {
  const catalog = validateLanguageCatalog([manifests[0]!]);
  assert.deepEqual(activeLanguages(catalog, [
    { networkId: null, siteId: null, key: 'language-two', status: 'enabled' }, {
    networkId: '2', siteId: '20', key: 'language-two', status: 'enabled',
  }], tenant, new Map([['bb', 'bd']])), [{
    language_key: 'language-two', name: 'Language Two', locale: 'bb', flag_emoji: '🇧🇩', path_segment: 'bd',
  }]);
});

test('treats Platform lifecycle as an availability gate for Site activation', () => {
  const catalog = validateLanguageCatalog([manifests[0]!]);
  assert.deepEqual(activeLanguages(catalog, [
    { networkId: null, siteId: null, key: 'language-two', status: 'disabled' },
    { networkId: '2', siteId: '20', key: 'language-two', status: 'enabled' },
  ], tenant), []);
});

test('rejects duplicate lifecycle authority rows', () => {
  const catalog = validateLanguageCatalog([manifests[0]!]);
  const row = {
    networkId: '2', siteId: '20', key: 'language-two', status: 'enabled' as const,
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
  assert.throws(() => validateLanguageCatalog([{
    ...manifests[0]!, version: 'latest',
  }]), /invalid/u);
  assert.throws(() => validateLanguageCatalog([{
    ...manifests[0]!, dependencies: [{ key: 'missing-language', version: '1.0.0' }],
  }]), /requires unavailable dependency/u);
  assert.throws(() => validateLanguageCatalog([
    { ...manifests[0]!, dependencies: [{ key: manifests[1]!.key, version: manifests[1]!.version }] },
    { ...manifests[1]!, dependencies: [{ key: manifests[0]!.key, version: manifests[0]!.version }] },
  ]), /dependency cycle/u);
});

test('loads lifecycle rows in resolved tenant RLS context', async () => {
  let context: Parameters<TransactionRunner>[0] | undefined;
  let languageKeys: readonly string[] = [];
  const service = new ActiveLanguagesService(manifests, {
    listLifecycle: async (_client, _tenant, keys) => {
      languageKeys = keys;
      return [{ networkId: null, siteId: null, key: 'language-one', status: 'enabled' }];
    },
    listPathSegments: async () => new Map([['aa', 'custom-aa']]),
  }, async (value, operation) => {
    context = value;
    return operation({} as PoolClient);
  });

  assert.deepEqual(await service.list(tenant), []);
  assert.deepEqual(languageKeys, ['language-one', 'language-two']);
  assert.deepEqual(context, { networkId: '2', siteId: '20' });
});
