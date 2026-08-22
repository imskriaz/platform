import assert from 'node:assert/strict';
import test from 'node:test';
import { AdminAssetMutationService, AdminAssetReadService, AssetContentUnavailableError, AssetNotFoundError, FileAssetObjectStore } from './assets.ts';
import type { AssetMutationObjectStore, AssetMutationRepository } from './types.ts';
import { AdminNetworkSiteReadService } from './network-sites.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

const tenant = { network_id: '7', network_name: 'Network', site_id: '9', site_name: 'Site', site_icon_url: null,
  url: 'http://site.test', scope: 'site', surface: 'website', access_mode: 'public', origin: 'http://site.test', path_prefix: '' } as TenantContext;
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
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', object_key: '7/9/4', checksum_sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' };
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

test('asset mutations validate uploads and remove objects when metadata creation fails', async () => {
  const removed: string[] = [];
  const objectStore: AssetMutationObjectStore = {
    open: async () => Buffer.from(''), put: async () => ({ object_key: '7/9/new', size_bytes: 8, checksum_sha256: 'hash' }),
    exists: async () => true, remove: async (key) => { removed.push(key); },
  };
  const repository = {
    list: async () => ({ items: [], page: { limit: 1, offset: 0, total: 0 } }), active: async () => undefined,
    create: async () => { throw new Error('metadata failed'); }, get: async () => undefined,
    updateMetadata: async () => { throw new Error('unused'); }, changeState: async () => ({ updated: 0 }), delete: async () => { throw new Error('unused'); },
  } satisfies AssetMutationRepository;
  const service = new AdminAssetMutationService(repository, objectStore, runTransaction);
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  await assert.rejects(() => service.upload(tenant, { userId: '1', platformAdmin: false, networkAdmin: false, siteAdmin: true },
    { file_name: 'avatar.png', declared_type: 'image/png', alt_text: 'Avatar', content: png }), /metadata failed/);
  assert.deepEqual(removed, ['7/9/new']);
  await assert.rejects(() => service.upload(tenant, { userId: '1', platformAdmin: false, networkAdmin: false, siteAdmin: true },
    { file_name: '../avatar.png', declared_type: 'image/png', alt_text: '', content: png }), /File name/);
});

test('asset state changes enforce revisions, duplicate ids, and bounded restore checks', async () => {
  const revision = 'A'.repeat(43);
  const metadata = { id: '4', file_name: 'photo.png', mime_type: 'image/png', kind: 'image' as const, size_bytes: 3,
    alt_text: '', status: 'deleted' as const, content_url: '/api/v1/assets/4/content', revision,
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', object_key: '7/9/4', checksum_sha256: 'hash' };
  let called = false;
  const repository = {
    list: async () => ({ items: [], page: { limit: 1, offset: 0, total: 0 } }), active: async () => undefined,
    create: async () => metadata, get: async () => metadata, updateMetadata: async () => metadata,
    changeState: async (_client: never, _tenant: TenantContext, input: { items: Array<{ id: string; revision: string }> }, validate: (items: typeof metadata[]) => Promise<void>) => {
      called = true; await validate([metadata]); return { updated: input.items.length };
    }, delete: async () => metadata,
  } satisfies AssetMutationRepository;
  const store: AssetMutationObjectStore = { open: async () => Buffer.from(''), put: async () => ({ object_key: 'x', size_bytes: 1, checksum_sha256: 'x' }), exists: async () => true, remove: async () => {} };
  const service = new AdminAssetMutationService(repository, store, runTransaction);
  const actor = { userId: '1', platformAdmin: false, networkAdmin: false, siteAdmin: true };
  await service.changeState(tenant, actor, { status: 'active', items: [{ id: '4', revision }] });
  assert.equal(called, true);
  await assert.rejects(() => service.changeState(tenant, actor, { status: 'active', items: [{ id: '4', revision }, { id: '4', revision }] }), /state input/i);
});
