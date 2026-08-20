import assert from 'node:assert/strict';
import test from 'node:test';
import { AdminAssetReadService, AssetContentUnavailableError, AssetNotFoundError, FileAssetObjectStore } from './assets.ts';
import { AdminNetworkSiteReadService } from './network-sites.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

const tenant = { network_id: '7', network_name: 'Network', site_id: '9', site_name: 'Site', site_icon_url: null,
  url: 'http://site.test', scope: 'site', surface: 'website', origin: 'http://site.test', path_prefix: '' } as TenantContext;
const runTransaction = async <T,>(_context: object, operation: (client: never) => Promise<T>): Promise<T> => operation({} as never);

test('asset service validates actor and page input before repository access', async () => {
  const service = new AdminAssetReadService({
    list: async () => { throw new Error('must not run'); },
    active: async () => undefined,
  }, { open: async () => Buffer.from('') }, runTransaction);
  await assert.rejects(async () => service.list(tenant, { userId: '0', platformAdmin: false, networkAdmin: false, siteAdmin: false }, { limit: 1, offset: 0 }), /Authenticated user/);
  await assert.rejects(async () => service.list(tenant, { userId: '1', platformAdmin: false, networkAdmin: false, siteAdmin: false }, { limit: 101, offset: 0 }), /limit/);
});

test('asset content requires active metadata and verifies object size', async () => {
  const metadata = { id: '4', file_name: 'photo.png', mime_type: 'image/png', kind: 'image' as const, size_bytes: 3,
    alt_text: '', status: 'active' as const, content_url: '/api/v1/assets/4/content', revision: 'r',
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', object_key: '7/9/4' };
  const service = new AdminAssetReadService({ list: async () => ({ items: [], page: { limit: 1, offset: 0, total: 0 } }), active: async () => metadata }, { open: async () => Buffer.from('abc') }, runTransaction);
  const result = await service.content(tenant, '4');
  assert.equal(result.body.toString(), 'abc');
  const unavailable = new AdminAssetReadService({ list: async () => ({ items: [], page: { limit: 1, offset: 0, total: 0 } }), active: async () => metadata }, { open: async () => Buffer.from('ab') }, runTransaction);
  await assert.rejects(() => unavailable.content(tenant, '4'), AssetContentUnavailableError);
  const missing = new AdminAssetReadService({ list: async () => ({ items: [], page: { limit: 1, offset: 0, total: 0 } }), active: async () => undefined }, { open: async () => Buffer.from('') }, runTransaction);
  await assert.rejects(() => missing.content(tenant, '4'), AssetNotFoundError);
});

test('file object store rejects path traversal before touching disk', async () => {
  const store = new FileAssetObjectStore('C:\\tmp\\alumni-assets');
  await assert.rejects(() => store.open('../outside'), AssetContentUnavailableError);
});

test('network and site reads enforce scope authority and network binding', async () => {
  const calls: object[] = [];
  const repository = {
    networks: async (_client: never, input: object) => { calls.push(input); return { items: [], page: { limit: 1, offset: 0, total: 0 } }; },
    sites: async (_client: never, input: object) => { calls.push(input); return { items: [], page: { limit: 1, offset: 0, total: 0 } }; },
  };
  const service = new AdminNetworkSiteReadService(repository, runTransaction);
  await assert.rejects(async () => service.listPlatformNetworks(tenant, { userId: '1', platformAdmin: false, networkAdmin: false }, { limit: 1, offset: 0 }), /Platform administrator/);
  await service.listNetworkSites(tenant, { userId: '1', platformAdmin: false, networkAdmin: true }, { limit: 1, offset: 0 });
  assert.deepEqual(calls, [{ limit: 1, offset: 0, network_id: '7', search: '' }]);
});
