import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { AssetContentUnavailableError, newAssetObjectKey } from '../../core/admin-assets-network/assets.ts';
import { assetRecoveryConfiguration } from '../../core/admin-assets-network/asset-recovery.ts';
import type { TransactionRunner } from '../../core/admin-assets-network/types.ts';
import { FormAttachmentRecovery, formAttachmentRecoveryTask } from './attachment-maintenance.ts';

type Row = { id: string; object_key: string; state: string; size_bytes: string; checksum_sha256: string; expires_at: Date; updated_at: Date; file_name?: string | null; mime_type?: string | null };
const content = Buffer.from('private recovery fixture');
const checksum = createHash('sha256').update(content).digest('hex');
const signal = () => new AbortController().signal;

function ledger(rows: Map<string, Row>): TransactionRunner {
  return async (context, operation) => {
    assert.equal(context.taskWorker, true);
    const pending = new Map([...rows].map(([id, row]) => [id, { ...row }]));
    const result = await operation({ query: async (sql: string, values: unknown[]) => {
      const eligible = (row: Row, now: Date, cutoff: Date) => row.state === 'purging'
        || (['staged', 'ready', 'purged'].includes(row.state) && row.expires_at <= now)
        || (row.state === 'staged' && row.updated_at <= cutoff);
      if (sql.includes('SELECT id::text FROM')) return { rows: [...pending.values()].filter((row) => eligible(row, values[0] as Date, values[1] as Date)).slice(0, Number(values[2])).map(({ id }) => ({ id })) };
      if (sql.includes('FOR UPDATE SKIP LOCKED')) { const row = pending.get(String(values[0])); return { rows: row && eligible(row, values[1] as Date, values[2] as Date) ? [row] : [] }; }
      if (sql.includes('UPDATE form_attachment')) {
        const state = sql.match(/SET state='([^']+)'/u)![1]!;
        pending.get(String(values[0]))!.state = state;
        if (state === 'purged') {
          assert.match(sql, /file_name=NULL, mime_type=NULL/u);
          Object.assign(pending.get(String(values[0]))!, { file_name: null, mime_type: null });
        }
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('DELETE FROM')) { pending.delete(String(values[0])); return { rows: [], rowCount: 1 }; }
      if (sql.includes('SELECT state FROM')) { const row = [...pending.values()].find((item) => item.object_key === values[0]); return { rows: row ? [{ state: row.state }] : [], rowCount: row ? 1 : 0 }; }
      throw new Error(`Unexpected attachment recovery SQL: ${sql}`);
    } } as never);
    rows.clear();
    for (const [id, row] of pending) rows.set(id, row);
    return result;
  };
}

test('private recovery finalizes complete writes, commits purge before deletion, retains replay tombstones, and excludes claimed files', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-private-recovery-'));
  const rows = new Map<string, Row>();
  const recovery = new FormAttachmentRecovery(root, assetRecoveryConfiguration({}), ledger(rows));
  const now = new Date();
  const expiry = new Date(now.getTime() + 24 * 60 * 60_000);
  const add = (key: string, state = 'staged', expires = expiry) => {
    const id = randomUUID();
    rows.set(id, { id, object_key: key, state, size_bytes: String(content.length), checksum_sha256: checksum,
      expires_at: expires, updated_at: new Date(now.getTime() - 2 * 60 * 60_000), file_name: 'private.txt', mime_type: 'text/plain' });
    return id;
  };
  try {
    const complete = await recovery.store.put('7', '9', content);
    const corrupt = await recovery.store.put('7', '9', Buffer.from('partial'));
    const claimed = await recovery.store.put('7', '9', content);
    const validId = add(complete.object_key);
    const corruptId = add(corrupt.object_key);
    const missingId = add(newAssetObjectKey('7', '9'));
    const claimedId = add(claimed.object_key, 'claimed', new Date(0));
    assert.equal((await recovery.run(signal(), now)).finalized, 1);
    assert.equal(rows.get(validId)?.state, 'ready');
    assert.equal(rows.get(corruptId)?.state, 'purging');
    assert.equal(rows.get(missingId)?.state, 'purging');
    assert.equal(await recovery.store.exists(corrupt.object_key), true, 'purge intent is committed before deletion');
    assert.equal((await recovery.run(signal(), now)).purged, 2);
    assert.equal(rows.get(corruptId)?.state, 'purged');
    assert.equal(rows.get(corruptId)?.file_name, null);
    assert.equal(rows.get(corruptId)?.mime_type, null);
    assert.equal(await recovery.store.exists(corrupt.object_key), false);
    assert.equal(rows.get(claimedId)?.state, 'claimed');
    assert.equal(await recovery.store.exists(claimed.object_key), true);
    assert.equal((await recovery.run(signal(), new Date(expiry.getTime() + 1))).deleted, 2);
    assert.equal(rows.get(validId)?.state, 'purging');
    assert.equal(rows.has(corruptId), false);
    const orphan = await recovery.store.put('7', '9', content);
    // A cancelled writer can publish after the worker commits physical deletion.
    // Its retained tombstone must not shelter the late object from the scanner.
    const late = await recovery.store.put('7', '9', content);
    const lateId = add(late.object_key, 'purged', new Date(expiry.getTime() + 24 * 60 * 60_000));
    Object.assign(rows.get(lateId)!, { file_name: null, mime_type: null });
    const temporary = `${claimed.object_key}.upload-${randomUUID()}`;
    await writeFile(path.join(recovery.root, ...temporary.split('/')), content);
    let orphans = 0;
    for (let i = 0; i < 3; i += 1) orphans += (await recovery.run(signal(), new Date(expiry.getTime() + 2))).orphans;
    assert.equal(orphans, 3);
    assert.equal(await recovery.store.exists(orphan.object_key), false);
    assert.equal(await recovery.store.exists(late.object_key), false);
    assert.equal(rows.has(lateId), true, 'opaque replay tombstone remains until its own expiry');
    assert.equal(await recovery.store.exists(claimed.object_key), true);
  } finally { await recovery.close(); await rm(root, { recursive: true, force: true }); }
});

test('unavailable storage defers safely, cancellation rolls back, and malformed configuration fails before scheduling', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-private-deferred-'));
  const rows = new Map<string, Row>();
  const recovery = new FormAttachmentRecovery(root, assetRecoveryConfiguration({}), ledger(rows));
  try {
    const item = await recovery.store.put('7', '9', content);
    const id = randomUUID();
    rows.set(id, { id, object_key: item.object_key, state: 'staged', size_bytes: String(content.length), checksum_sha256: checksum,
      expires_at: new Date(Date.now() + 24 * 60 * 60_000), updated_at: new Date(0) });
    const verify = recovery.store.verify.bind(recovery.store);
    recovery.store.verify = async () => { throw new AssetContentUnavailableError('Storage offline'); };
    assert.equal((await recovery.run(signal())).deferred, 1);
    assert.equal(rows.get(id)?.state, 'staged');
    const controller = new AbortController();
    recovery.store.verify = async () => { controller.abort(new Error('cancelled')); return true; };
    await assert.rejects(() => recovery.run(controller.signal), /cancelled/);
    assert.equal(rows.get(id)?.state, 'staged');
    recovery.store.verify = verify;
    assert.equal((await recovery.run(signal())).finalized, 1);
    assert.throws(() => formAttachmentRecoveryTask({}), /ASSET_STORAGE_ROOT/);
    assert.throws(() => new FormAttachmentRecovery(root, { ...assetRecoveryConfiguration({}), batchSize: 0 }), /resource bounds/);
    const task = formAttachmentRecoveryTask({ ASSET_STORAGE_ROOT: root }, ledger(rows));
    assert.equal(task.schedule.queueKey, 'server');
    assert.equal(task.definition.taskType, task.schedule.taskType);
    await task.recovery.close();
  } finally { await recovery.close(); await rm(root, { recursive: true, force: true }); }
});

test('timed-out native deletion retains admission until physical settlement and retries the durable purge', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-private-deadline-'));
  const rows = new Map<string, Row>();
  const recovery = new FormAttachmentRecovery(root, assetRecoveryConfiguration({}), ledger(rows), 100);
  let complete: (() => void) | undefined;
  try {
    const item = await recovery.store.put('7', '9', content);
    const id = randomUUID();
    rows.set(id, { id, object_key: item.object_key, state: 'purging', size_bytes: String(content.length), checksum_sha256: checksum,
      expires_at: new Date(Date.now() + 24 * 60 * 60_000), updated_at: new Date(0) });
    const remove = recovery.store.remove.bind(recovery.store);
    recovery.store.remove = () => new Promise<void>((resolve) => { complete = resolve; });
    // Keep the event loop alive while the production deadline is unref'd.
    const keepAlive = setInterval(() => {}, 100);
    try {
      assert.equal((await recovery.run(signal())).deferred, 1);
      assert.equal(rows.get(id)?.state, 'purging');
      await assert.rejects(() => recovery.run(signal()), /already running/);
      complete!();
      await Promise.resolve();
      recovery.store.remove = remove;
      assert.equal((await recovery.run(signal())).purged, 1);
      assert.equal(rows.get(id)?.state, 'purged');
    } finally { clearInterval(keepAlive); }
  } finally { complete?.(); await recovery.close(); await rm(root, { recursive: true, force: true }); }
});
