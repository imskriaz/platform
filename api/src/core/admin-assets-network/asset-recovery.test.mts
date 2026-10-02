import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm, stat, truncate, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { AssetStorageRecovery, assetRecoveryConfiguration } from './asset-recovery.ts';
import { AdminAssetMutationService, AssetContentUnavailableError, FileAssetObjectStore, MAX_ASSET_BYTES, newAssetObjectKey } from './assets.ts';
import type { AssetMetadata, AssetMutationObjectStore, AssetMutationRepository, TransactionRunner } from './types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

type Row = { id: string; object_key: string; storage_state: string; status: string; size_bytes: string; checksum_sha256: string; purge_started_at: Date | null };
const signal = () => new AbortController().signal;
const content = Buffer.from('recovery fixture');
const hash = createHash('sha256').update(content).digest('hex');

function ledger(rows: Map<string, Row>): TransactionRunner {
  return async (_context, operation) => operation({ query: async (sql: string, values: unknown[]) => {
    if (sql.includes('SELECT id::text FROM assets')) return { rows: [...rows.values()].filter((row) => row.storage_state === 'staged' || row.purge_started_at !== null).slice(0, Number(values[1])).map(({ id }) => ({ id })) };
    if (sql.includes('FOR UPDATE SKIP LOCKED')) { const row = rows.get(String(values[0])); return { rows: row ? [row] : [] }; }
    if (sql.includes("SET storage_state='ready'")) { rows.get(String(values[0]))!.storage_state = 'ready'; return { rowCount: 1, rows: [] }; }
    if (sql.includes("SET status='deleted'")) { const row = rows.get(String(values[0]))!; row.status = 'deleted'; row.purge_started_at = new Date(); return { rowCount: 1, rows: [] }; }
    if (sql.includes('DELETE FROM assets')) { rows.delete(String(values[0])); return { rowCount: 1, rows: [] }; }
    if (sql.includes('SELECT storage_state')) { const row = [...rows.values()].find((item) => item.object_key === values[0]); return { rows: row ? [{ storage_state: row.storage_state }] : [], rowCount: row ? 1 : 0 }; }
    throw new Error('Unexpected recovery ledger operation.');
  } } as never);
}

test('recovery finalizes a valid staged upload, claims partial/missing files and resumes committed purge intent', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-asset-recovery-'));
  const store = new FileAssetObjectStore(root);
  const rows = new Map<string, Row>();
  const recovery = new AssetStorageRecovery(root, assetRecoveryConfiguration({}), ledger(rows));
  try {
    const valid = await store.put('7', '9', content);
    const partial = await store.put('7', '9', Buffer.from('partial'));
    const missingKey = newAssetObjectKey('7', '9');
    for (const [index, key] of [valid.object_key, partial.object_key, missingKey].entries()) rows.set(String(index + 1), {
      id: String(index + 1), object_key: key, storage_state: 'staged', status: 'active', size_bytes: String(content.length), checksum_sha256: hash, purge_started_at: null,
    });
    const first = await recovery.run(signal(), new Date(Date.now() + 2 * 60 * 60_000));
    assert.equal(first.finalized, 1);
    assert.equal(rows.get('1')?.storage_state, 'ready');
    assert.equal(rows.get('2')?.status, 'deleted');
    assert.ok(rows.get('2')?.purge_started_at);
    assert.ok(rows.get('3')?.purge_started_at);
    const second = await recovery.run(signal(), new Date(Date.now() + 2 * 60 * 60_000));
    assert.equal(second.purged, 2);
    assert.equal(await store.exists(partial.object_key), false);
    assert.equal(rows.has('2'), false);
    assert.equal(await store.verify(valid.object_key, content.length, hash), true);
  } finally { await recovery.close(); await rm(root, { recursive: true, force: true }); }
});

test('bounded scan resumes across pages and removes aged orphan/temp objects while preserving attached and unknown files', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-asset-scan-'));
  const rows = new Map<string, Row>();
  const store = new FileAssetObjectStore(root);
  const recovery = new AssetStorageRecovery(root, { ...assetRecoveryConfiguration({}), scanEntries: 1 }, ledger(rows));
  try {
    const attached = await store.put('7', '9', content);
    rows.set('1', { id: '1', object_key: attached.object_key, storage_state: 'ready', status: 'active', size_bytes: String(content.length), checksum_sha256: hash, purge_started_at: null });
    const orphan = await store.put('7', '9', content);
    const temporary = `${attached.object_key}.upload-${randomUUID()}`;
    await writeFile(path.join(root, ...temporary.split('/')), content);
    await writeFile(path.join(root, 'unmanaged.txt'), content);
    const now = new Date(Date.now() + 2 * 60 * 60_000);
    let removed = 0;
    for (let index = 0; index < 30; index += 1) removed += (await recovery.run(signal(), now)).orphans;
    assert.equal(removed, 2);
    assert.equal(await store.exists(attached.object_key), true);
    assert.equal(await store.exists(orphan.object_key), false);
    assert.equal(await store.exists(temporary), false);
    assert.ok((await stat(path.join(root, 'unmanaged.txt'))).isFile());
  } finally { await recovery.close(); await rm(root, { recursive: true, force: true }); }
});

test('storage failure defers one object without concealing database errors or blocking other recoverable rows', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-asset-dependency-'));
  const store = new FileAssetObjectStore(root);
  const rows = new Map<string, Row>();
  const recovery = new AssetStorageRecovery(root, assetRecoveryConfiguration({}), ledger(rows));
  try {
    const first = await store.put('7', '9', content);
    const second = await store.put('7', '9', content);
    for (const [index, key] of [first.object_key, second.object_key].entries()) rows.set(String(index + 1), {
      id: String(index + 1), object_key: key, storage_state: 'staged', status: 'active', size_bytes: String(content.length), checksum_sha256: hash, purge_started_at: null,
    });
    const verify = recovery.store.verify.bind(recovery.store);
    recovery.store.verify = async (key, size, checksum) => {
      if (key === first.object_key) throw new AssetContentUnavailableError('Storage is unavailable.');
      return verify(key, size, checksum);
    };
    const result = await recovery.run(signal(), new Date(Date.now() + 2 * 60 * 60_000));
    assert.equal(result.deferred, 1);
    assert.equal(result.finalized, 1);
    assert.equal(rows.get('1')?.storage_state, 'staged');
    recovery.store.verify = verify;
    assert.equal((await recovery.run(signal(), new Date(Date.now() + 2 * 60 * 60_000))).finalized, 1);
    const offline = new AssetStorageRecovery(root, assetRecoveryConfiguration({}), async () => { throw new Error('database offline'); });
    await assert.rejects(() => offline.run(signal()), /database offline/);
    await offline.close();
  } finally { await recovery.close(); await rm(root, { recursive: true, force: true }); }
});

test('file reads reject oversized objects before allocation and cancelled writes never publish', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-asset-resources-'));
  try {
    const store = new FileAssetObjectStore(root);
    await writeFile(path.join(root, 'oversized'), '');
    await truncate(path.join(root, 'oversized'), MAX_ASSET_BYTES + 1);
    await assert.rejects(() => store.open('oversized'), AssetContentUnavailableError);
    const key = newAssetObjectKey('7', '9');
    const controller = new AbortController(); controller.abort();
    await assert.rejects(() => store.put('7', '9', content, key, controller.signal));
    assert.equal(await store.exists(key), false);
    const stored = await store.put('7', '9', content, key);
    assert.equal(stored.object_key, key);
    await assert.rejects(() => store.put('7', '9', Buffer.from('replacement'), key));
    assert.equal((await store.open(key)).toString(), content.toString(), 'immutable publication does not overwrite an object');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('upload reserves metadata before storage-full/deadline failures and preserves ambiguous final commits', async () => {
  const tenant = { network_id: '7', site_id: '9' } as TenantContext;
  const actor = { userId: '1', platformAdmin: false, networkAdmin: false, siteAdmin: true };
  const events: string[] = [];
  const metadata = { id: '1' } as AssetMetadata;
  const repository = {
    create: async () => { events.push('reserve'); return metadata; },
    finalizeUpload: async () => { events.push('finalize'); throw new Error('commit acknowledgement lost'); },
  } as unknown as AssetMutationRepository;
  const transaction: TransactionRunner = async (_context, operation) => operation({} as never);
  const store = { put: async () => { events.push('write'); throw Object.assign(new Error('storage full'), { code: 'ENOSPC' }); }, remove: async () => { events.push('remove'); } } as unknown as AssetMutationObjectStore;
  const input = { file_name: 'fixture.txt', declared_type: 'text/plain', alt_text: '', content };
  const service = new AdminAssetMutationService(repository, store, transaction, { operationTimeoutMs: 20 });
  await assert.rejects(() => service.upload(tenant, actor, input), AssetContentUnavailableError);
  assert.deepEqual(events, ['reserve', 'write']);
  events.length = 0;
  store.put = async (_network, _site, body, objectKey) => ({ object_key: objectKey!, size_bytes: body.length, checksum_sha256: createHash('sha256').update(body).digest('hex') });
  await assert.rejects(() => service.upload(tenant, actor, input), /acknowledgement lost/);
  assert.deepEqual(events, ['reserve', 'finalize'], 'ambiguous successful storage is not compensated by destructive deletion');
  events.length = 0;
  store.put = async () => { await new Promise((resolve) => setTimeout(resolve, 40)); throw new Error('slow provider'); };
  await assert.rejects(() => service.upload(tenant, actor, input), AssetContentUnavailableError);
  assert.deepEqual(events, ['reserve']);
});

test('recovery configuration and cancellation are bounded before storage work', async () => {
  assert.throws(() => assetRecoveryConfiguration({ ASSET_RECOVERY_BATCH_SIZE: '1001' }), /bounds/);
  assert.throws(() => assetRecoveryConfiguration({ ASSET_RECOVERY_STALE_MS: '0' }), /bounds/);
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-asset-cancel-'));
  const recovery = new AssetStorageRecovery(root, assetRecoveryConfiguration({}), async () => { throw new Error('must not query'); });
  const controller = new AbortController(); controller.abort();
  try { await assert.rejects(() => recovery.run(controller.signal)); }
  finally { await recovery.close(); await rm(root, { recursive: true, force: true }); }
});
