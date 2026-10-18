import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PassThrough } from 'node:stream';
import { AdminAssetMutationService, AdminAssetReadService, AdminAssetRepository, AssetContentUnavailableError, AssetNotFoundError, FileAssetObjectStore, MAX_ASSET_BYTES } from './assets.ts';
import type { AssetMutationObjectStore, AssetMutationRepository } from './types.ts';
import { AdminNetworkSiteReadService, NetworkSiteRepositoryImpl } from './network-sites.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

const tenant = { network_id: '7', network_name: 'Network', site_id: '9', site_name: 'Site', site_icon_url: null,
  url: 'http://site.test', scope: 'site', status: 'public', origin: 'http://site.test', path_prefix: '' } as TenantContext;
const runTransaction = async <T,>(_context: object, operation: (client: never) => Promise<T>): Promise<T> => operation({} as never);

test('repository projects PostgreSQL BIGINT asset sizes as bounded numeric metadata with stable revisions', async () => {
  const repository = new AdminAssetRepository();
  const row = { id: '4', object_key: '7/9/4', file_name: 'fixture.txt', mime_type: 'text/plain',
    checksum_sha256: createHash('sha256').update('abc').digest('hex'), alt_text: '', status: 'active', purge_started_at: null,
    created_at: new Date('2026-01-01T00:00:00Z'), updated_at: new Date('2026-01-01T00:00:00Z') };
  let size: unknown = '3';
  const client = { query: async (sql: string) => ({ rows: sql.includes('COUNT(*)') ? [{ total: '1' }] : [{ ...row, size_bytes: size }], rowCount: 1 }) };
  const input = { file_name: 'fixture.txt', declared_type: 'text/plain', alt_text: '', content: Buffer.from('abc') };
  const actor = { userId: '1', platformAdmin: false, networkAdmin: false, siteAdmin: true };
  const metadata = { object_key: row.object_key, size_bytes: 3, checksum_sha256: row.checksum_sha256, mime_type: row.mime_type };
  let revision: string | undefined;
  for (const valid of ['3', 3, '1', String(MAX_ASSET_BYTES)]) {
    size = valid;
    const active = await repository.active(client as never, tenant, '4'); assert.ok(active);
    assert.equal(active.size_bytes, Number(valid)); assert.equal(typeof JSON.parse(JSON.stringify(active)).size_bytes, 'number');
    if (valid === '3') revision = active.revision;
    if (valid === 3) assert.equal(active.revision, revision, 'pg numeric parser choice is not business revision data');
    assert.equal((await repository.get(client as never, tenant, '4'))?.size_bytes, Number(valid));
    assert.equal((await repository.list(client as never, tenant, { limit: 1, offset: 0 })).items[0]?.size_bytes, Number(valid));
    assert.equal((await repository.create(client as never, tenant, actor, input, metadata)).size_bytes, Number(valid));
  }
  let opens = 0;
  const service = new AdminAssetReadService(repository, { open: async () => { opens += 1; return Buffer.from('abc'); } },
    async (_context, operation) => operation(client as never));
  for (const invalid of [undefined, null, '', '0', 0, '-1', -1, '03', '3\n', '3.0', ' 3', 'NaN', 3.5, Number.NaN,
    Number.POSITIVE_INFINITY, String(MAX_ASSET_BYTES + 1), '9007199254740993']) {
    size = invalid;
    await assert.rejects(service.content(tenant, '4'), AssetContentUnavailableError);
    await assert.rejects(repository.list(client as never, tenant, { limit: 1, offset: 0 }), AssetContentUnavailableError);
  }
  assert.equal(opens, 0, 'invalid database metadata cannot admit content I/O');
  size = '3'; assert.equal((await service.content(tenant, '4')).body.toString(), 'abc'); assert.equal(opens, 1);
});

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
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', object_key: '7/9/4',
    checksum_sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', purge_started_at: null };
  const service = new AdminAssetReadService({ list: async () => ({ items: [], page: { limit: 1, offset: 0, total: 0 } }), active: async () => metadata }, { open: async () => Buffer.from('abc') }, runTransaction);
  const result = await service.content(tenant, '4');
  assert.equal(result.body.toString(), 'abc');
  const unavailable = new AdminAssetReadService({ list: async () => ({ items: [], page: { limit: 1, offset: 0, total: 0 } }), active: async () => metadata }, { open: async () => Buffer.from('ab') }, runTransaction);
  await assert.rejects(() => unavailable.content(tenant, '4'), AssetContentUnavailableError);
  const missing = new AdminAssetReadService({ list: async () => ({ items: [], page: { limit: 1, offset: 0, total: 0 } }), active: async () => undefined }, { open: async () => Buffer.from('') }, runTransaction);
  await assert.rejects(() => missing.content(tenant, '4'), AssetNotFoundError);
});

test('only content delivery opts into inherited presentation logos', async () => {
  const requested: Array<boolean | undefined> = [];
  const metadata = { id: '4', file_name: 'logo.png', mime_type: 'image/png', kind: 'image' as const, size_bytes: 3,
    alt_text: '', status: 'active' as const, content_url: '/api/v1/assets/4/content', revision: 'r',
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', object_key: '7/8/4',
    checksum_sha256: createHash('sha256').update('abc').digest('hex'), purge_started_at: null };
  const service = new AdminAssetReadService({
    list: async () => ({ items: [], page: { limit: 1, offset: 0, total: 0 } }),
    active: async (_client, _tenant, _id, includePresentationLogo) => { requested.push(includePresentationLogo); return metadata; },
  }, {
    open: async () => Buffer.from('abc'),
    openStream: async () => { const stream = new PassThrough(); stream.end('abc'); return stream; },
  }, runTransaction);
  assert.equal((await service.content(tenant, '4')).body.toString(), 'abc');
  const delivered = await service.streamContent(tenant, '4');
  const chunks: Buffer[] = [];
  for await (const chunk of delivered.stream as AsyncIterable<Buffer>) chunks.push(Buffer.from(chunk));
  assert.equal(Buffer.concat(chunks).toString(), 'abc');
  assert.deepEqual(requested, [true, true]);
});

test('file object store rejects path traversal before touching disk', async () => {
  const store = new FileAssetObjectStore('C:\\tmp\\alumni-assets');
  await assert.rejects(() => store.open('../outside'), AssetContentUnavailableError);
});

test('file object store streams bounded ranges without materializing the asset', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-assets-'));
  try {
    await writeFile(path.join(root, 'asset.bin'), Buffer.from('0123456789'));
    const store = new FileAssetObjectStore(root);
    const info = await store.stat('asset.bin');
    assert.deepEqual(info, { size: 10 });
    const stream = await store.openStream('asset.bin', { start: 2, end: 5 });
    const chunks: Buffer[] = [];
    for await (const chunk of stream as AsyncIterable<Buffer>) chunks.push(Buffer.from(chunk));
    assert.equal(Buffer.concat(chunks).toString(), '2345');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('object verification checks integrity and closes streams when cancellation arrives during open or reading', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-verify-'));
  try {
    const store = new FileAssetObjectStore(root);
    const bytes = Buffer.from('private integrity');
    const published = await store.put('7', '9', bytes);
    assert.equal(await store.verify(published.object_key, bytes.length, published.checksum_sha256), true);
    assert.equal(await store.verify(published.object_key, bytes.length + 1, published.checksum_sha256), false);
    assert.equal(await store.verify(published.object_key, bytes.length, '0'.repeat(64)), false);
    assert.equal(await store.verify('missing.bin', bytes.length, published.checksum_sha256), false);
    const opening = new AbortController();
    const unopened = new PassThrough();
    store.openStream = async () => { opening.abort(new Error('cancel during open')); return unopened; };
    await assert.rejects(store.verify(published.object_key, bytes.length, published.checksum_sha256, opening.signal), /cancel during open/u);
    assert.equal(unopened.destroyed, true);
    const reading = new AbortController();
    const stream = new PassThrough();
    store.openStream = async () => stream;
    const verification = store.verify(published.object_key, bytes.length, published.checksum_sha256, reading.signal);
    setImmediate(() => reading.abort(new Error('cancel during read')));
    await assert.rejects(verification, /cancel during read/u);
    assert.equal(stream.destroyed, true);
  } finally { await rm(root, { recursive: true, force: true }); }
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

test('network repository binds only parameters referenced by each hierarchy query', async () => {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const client = {
    query: async (sql: string, values: unknown[]) => {
      calls.push({ sql, values });
      return calls.length === 1 ? { rows: [{ total: '0' }] } : { rows: [] };
    },
  };
  const repository = new NetworkSiteRepositoryImpl();

  await repository.networks(client as never, {
    limit: 25,
    offset: 0,
    search: 'Alumni',
    eligible_parent_for: '7',
  });

  assert.deepEqual(calls[0]?.values, ['Alumni', '7']);
  assert.match(calls[0]?.sql ?? '', /\$2::BIGINT/u);
  assert.deepEqual(calls[1]?.values, ['Alumni', 25, 0, '7']);
  assert.match(calls[1]?.sql ?? '', /\$4::BIGINT/u);
});

test('asset mutations reserve metadata before file writes and never remove ambiguous committed content', async () => {
  const removed: string[] = [];
  const objectStore: AssetMutationObjectStore = {
    open: async () => Buffer.from(''), put: async () => ({ object_key: '7/9/new', size_bytes: 8, checksum_sha256: 'hash' }),
    exists: async () => true, remove: async (key) => { removed.push(key); },
  };
  const repository = {
    list: async () => ({ items: [], page: { limit: 1, offset: 0, total: 0 } }), active: async () => undefined,
    create: async () => { throw new Error('metadata failed'); }, get: async () => undefined,
    finalizeUpload: async () => { throw new Error('unused'); },
    updateMetadata: async () => { throw new Error('unused'); }, changeState: async () => ({ updated: 0 }),
    beginPurge: async () => { throw new Error('unused'); }, completePurge: async () => { throw new Error('unused'); },
  } satisfies AssetMutationRepository;
  const service = new AdminAssetMutationService(repository, objectStore, runTransaction);
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  await assert.rejects(() => service.upload(tenant, { userId: '1', platformAdmin: false, networkAdmin: false, siteAdmin: true },
    { file_name: 'avatar.png', declared_type: 'image/png', alt_text: 'Avatar', content: png }), /metadata failed/);
  assert.deepEqual(removed, []);
  await assert.rejects(() => service.upload(tenant, { userId: '1', platformAdmin: false, networkAdmin: false, siteAdmin: true },
    { file_name: '../avatar.png', declared_type: 'image/png', alt_text: '', content: png }), /File name/);
});

test('asset uploads accept bounded MP4 media through the canonical asset authority', async () => {
  let storedMimeType = '';
  const video = Buffer.alloc(16);
  video.writeUInt32BE(16, 0);
  video.write('ftyp', 4, 'ascii');
  video.write('isom', 8, 'ascii');
  const metadata = {
    id: '5', file_name: 'clip.mp4', mime_type: 'video/mp4', kind: 'video' as const, size_bytes: video.length,
    alt_text: '', status: 'active' as const, content_url: '/api/v1/assets/5/content', revision: 'A'.repeat(43),
    created_at: '2026-08-25T00:00:00.000Z', updated_at: '2026-08-25T00:00:00.000Z', object_key: '7/9/clip',
    checksum_sha256: 'hash', purge_started_at: null,
  };
  const repository = {
    list: async () => ({ items: [], page: { limit: 1, offset: 0, total: 0 } }), active: async () => undefined,
    create: async (_client: never, _tenant: TenantContext, _actor: object, _input: object, stored: { mime_type: string }) => {
      storedMimeType = stored.mime_type;
      return metadata;
    },
    finalizeUpload: async () => metadata,
    get: async () => undefined, updateMetadata: async () => metadata, changeState: async () => ({ updated: 0 }),
    beginPurge: async () => ({ object_key: metadata.object_key }), completePurge: async () => undefined,
  } as unknown as AssetMutationRepository;
  const store: AssetMutationObjectStore = {
    open: async () => video,
    put: async (_network, _site, content, objectKey) => ({ object_key: objectKey!, size_bytes: content.length, checksum_sha256: createHash('sha256').update(content).digest('hex') }),
    exists: async () => true,
    remove: async () => undefined,
  };
  const service = new AdminAssetMutationService(repository, store, runTransaction);
  const result = await service.upload(tenant, { userId: '1', platformAdmin: false, networkAdmin: false, siteAdmin: true }, {
    file_name: 'clip.mp4', declared_type: 'video/mp4', alt_text: '', content: video,
  });
  assert.equal(result.kind, 'video');
  assert.equal(storedMimeType, 'video/mp4');
});

test('asset state changes enforce revisions, duplicate ids, and bounded restore checks', async () => {
  const revision = 'A'.repeat(43);
  const metadata = { id: '4', file_name: 'photo.png', mime_type: 'image/png', kind: 'image' as const, size_bytes: 3,
    alt_text: '', status: 'deleted' as const, content_url: '/api/v1/assets/4/content', revision,
    created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z', object_key: '7/9/4', checksum_sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', purge_started_at: null };
  let called = false;
  const repository = {
    list: async () => ({ items: [], page: { limit: 1, offset: 0, total: 0 } }), active: async () => undefined,
    create: async () => metadata, get: async () => metadata, updateMetadata: async () => metadata,
    finalizeUpload: async () => metadata,
    changeState: async (_client: never, _tenant: TenantContext, input: { items: Array<{ id: string; revision: string }> }, validate: (items: typeof metadata[]) => Promise<void>) => {
      called = true; await validate([metadata]); return { updated: input.items.length };
    }, beginPurge: async () => ({ object_key: metadata.object_key }), completePurge: async () => {},
  } satisfies AssetMutationRepository;
  const store: AssetMutationObjectStore = { open: async () => Buffer.from('abc'), put: async () => ({ object_key: 'x', size_bytes: 1, checksum_sha256: 'x' }), exists: async () => true, remove: async () => {} };
  const service = new AdminAssetMutationService(repository, store, runTransaction);
  const actor = { userId: '1', platformAdmin: false, networkAdmin: false, siteAdmin: true };
  await service.changeState(tenant, actor, { status: 'active', items: [{ id: '4', revision }] });
  assert.equal(called, true);
  await assert.rejects(() => service.changeState(tenant, actor, { status: 'active', items: [{ id: '4', revision }, { id: '4', revision }] }), /state input/i);
});

test('asset purge removes content before metadata and propagates cleanup failures for retry', async () => {
  const revision = 'A'.repeat(43);
  const events: string[] = [];
  let removalFails = true;
  const repository = {
    list: async () => ({ items: [], page: { limit: 1, offset: 0, total: 0 } }), active: async () => undefined,
    create: async () => { throw new Error('unused'); }, get: async () => undefined,
    finalizeUpload: async () => { throw new Error('unused'); },
    updateMetadata: async () => { throw new Error('unused'); }, changeState: async () => ({ updated: 0 }),
    beginPurge: async () => { events.push('metadata-claimed'); return { object_key: '7/9/4' }; },
    completePurge: async () => { events.push('metadata-deleted'); },
  } satisfies AssetMutationRepository;
  const store: AssetMutationObjectStore = {
    open: async () => Buffer.from(''),
    put: async () => ({ object_key: 'x', size_bytes: 1, checksum_sha256: 'x' }),
    exists: async () => true,
    remove: async () => {
      events.push('object-remove');
      if (removalFails) throw new Error('storage unavailable');
    },
  };
  const service = new AdminAssetMutationService(repository, store, runTransaction);
  const actor = { userId: '1', platformAdmin: false, networkAdmin: false, siteAdmin: true };

  await assert.rejects(() => service.delete(tenant, actor, '4', revision), AssetContentUnavailableError);
  assert.deepEqual(events, ['metadata-claimed', 'object-remove']);

  removalFails = false;
  await service.delete(tenant, actor, '4', revision);
  assert.deepEqual(events, ['metadata-claimed', 'object-remove', 'metadata-claimed', 'object-remove', 'metadata-deleted']);
});

test('asset purge claim is durable and an in-progress purge accepts a retry', async () => {
  const row = {
    id: '4', object_key: '7/9/4', file_name: 'photo.png', mime_type: 'image/png', size_bytes: 3,
    checksum_sha256: 'hash', alt_text: '', status: 'deleted' as const,
    created_at: new Date('2026-01-01T00:00:00.000Z'), updated_at: new Date('2026-01-01T00:00:00.000Z'),
  };
  let purgeStartedAt: Date | null = null;
  const queries: string[] = [];
  const client = {
    query: async (sql: string) => {
      queries.push(sql);
      if (sql.includes('SELECT id::TEXT')) return { rows: [{ ...row, purge_started_at: purgeStartedAt }], rowCount: 1 };
      if (sql.includes('UPDATE assets SET purge_started_at')) return { rows: [], rowCount: 1 };
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  const repository = new AdminAssetRepository();
  const current = await repository.get(client as never, tenant, '4');
  assert.ok(current);
  queries.length = 0;

  assert.deepEqual(await repository.beginPurge(client as never, tenant, '4', current.revision), { object_key: '7/9/4' });
  assert.equal(queries.some((sql) => sql.includes('UPDATE assets SET purge_started_at')), true);

  purgeStartedAt = new Date('2026-01-01T00:01:00.000Z');
  queries.length = 0;
  assert.deepEqual(await repository.beginPurge(client as never, tenant, '4', 'B'.repeat(43)), { object_key: '7/9/4' });
  assert.equal(queries.some((sql) => sql.includes('UPDATE assets SET purge_started_at')), false);
});

test('asset purge finalization is idempotent after a concurrent retry completes it', async () => {
  const queries: string[] = [];
  let alreadyDeleted = false;
  const client = {
    query: async (sql: string) => {
      queries.push(sql);
      if (sql.includes('DELETE FROM assets')) return { rows: [], rowCount: alreadyDeleted ? 0 : 1 };
      if (sql.includes('SELECT 1 FROM assets')) return { rows: [], rowCount: 0 };
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  const repository = new AdminAssetRepository();
  await repository.completePurge(client as never, tenant, '4', '7/9/4');
  alreadyDeleted = true;
  await repository.completePurge(client as never, tenant, '4', '7/9/4');
  assert.equal(queries.filter((sql) => sql.includes('DELETE FROM assets')).length, 2);
});
