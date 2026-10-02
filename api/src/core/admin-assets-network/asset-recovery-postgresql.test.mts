import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Client } from 'pg';
import { AssetStorageRecovery, assetRecoveryConfiguration } from './asset-recovery.ts';
import { AdminAssetMutationService, AdminAssetReadService, AdminAssetRepository, FileAssetObjectStore, newAssetObjectKey } from './assets.ts';
import type { TransactionRunner } from './types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

test('PostgreSQL staged asset lifecycle preserves Site RLS, read visibility, crash recovery and purge intent', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for asset recovery acceptance.',
  timeout: 30_000,
}, async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-asset-postgresql-'));
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5_000, statement_timeout: 5_000 });
  await client.connect();
  let recovery: AssetStorageRecovery | undefined;
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query("SELECT set_config('app.is_platform_admin','true',true)");
    const network = await client.query<{ id: string }>("INSERT INTO networks(name) VALUES ('Asset recovery fixture') RETURNING id::text");
    const networkId = network.rows[0]!.id;
    const site = await client.query<{ id: string }>("INSERT INTO sites(network_id,name,url,is_primary) VALUES ($1,'Asset root',$2,true) RETURNING id::text", [networkId, `https://asset-${randomUUID()}.test`]);
    const siteId = site.rows[0]!.id;
    const other = await client.query<{ id: string }>("INSERT INTO sites(network_id,name,url) VALUES ($1,'Asset other',$2) RETURNING id::text", [networkId, `https://other-${randomUUID()}.test`]);
    const user = await client.query<{ id: string }>("INSERT INTO users(email,display_name) VALUES ($1,'Asset fixture') RETURNING id::text", [`asset-${randomUUID()}@example.test`]);
    const userId = user.rows[0]!.id;
    const tenant = { network_id: networkId, site_id: siteId } as TenantContext;
    const actor = { userId, platformAdmin: false, networkAdmin: false, siteAdmin: true };
    // Savepoints permit failure-path assertions while the outer transaction
    // rolls back every fixture, including the permanent Network root Site.
    const transaction: TransactionRunner = async (context, operation) => {
      await client.query('SAVEPOINT asset_recovery_operation');
      try {
        await client.query(`SELECT set_config('app.is_platform_admin',$1,true), set_config('app.is_network_admin',$2,true),
          set_config('app.is_site_admin',$3,true), set_config('app.network_id',$4,true), set_config('app.site_id',$5,true), set_config('app.user_id',$6,true)`,
        [String(context.platformAdmin ?? false), String(context.networkAdmin ?? false), String(context.siteAdmin ?? false), context.networkId ?? '', context.siteId ?? '', context.userId ?? '']);
        const result = await operation(client as never);
        await client.query('RELEASE SAVEPOINT asset_recovery_operation');
        return result;
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT asset_recovery_operation');
        await client.query('RELEASE SAVEPOINT asset_recovery_operation');
        throw error;
      }
    };
    const repository = new AdminAssetRepository();
    const store = new FileAssetObjectStore(root);
    const read = new AdminAssetReadService(repository, store, transaction);
    const mutation = new AdminAssetMutationService(repository, store, transaction);
    const body = Buffer.from('persisted asset fixture');
    const checksum = createHash('sha256').update(body).digest('hex');
    const input = { file_name: 'fixture.txt', declared_type: 'text/plain', alt_text: '', content: body };
    const key = newAssetObjectKey(networkId, siteId);
    const staged = await transaction({ networkId, siteId, userId, siteAdmin: true }, (db) => repository.create(db, tenant, actor, input,
      { object_key: key, size_bytes: body.length, checksum_sha256: checksum, mime_type: 'text/plain' }));
    assert.equal((await read.list(tenant, actor, { limit: 10, offset: 0 })).items.length, 0, 'staged rows are not public media');
    await assert.rejects(() => read.content(tenant, staged.id), /not found/);
    await store.put(networkId, siteId, body, key);
    recovery = new AssetStorageRecovery(root, assetRecoveryConfiguration({}), transaction);
    assert.equal((await recovery.run(new AbortController().signal, new Date(Date.now() + 2 * 60 * 60_000))).finalized, 1);
    const ready = await transaction({ networkId, siteId }, (db) => repository.get(db, tenant, staged.id));
    assert.ok(ready);
    assert.equal(ready.size_bytes, body.length, 'BIGINT metadata is projected to bounded numeric API bytes');
    assert.equal((await read.content(tenant, ready.id)).body.toString(), body.toString());
    const streamed = await read.streamContent(tenant, ready.id, { start: 0, end: 8 });
    assert.equal(streamed.size, body.length);
    const chunks: Buffer[] = [];
    for await (const chunk of streamed.stream as AsyncIterable<Buffer>) chunks.push(Buffer.from(chunk));
    assert.equal(Buffer.concat(chunks).toString(), body.subarray(0, 9).toString());
    await assert.rejects(() => read.content({ ...tenant, site_id: other.rows[0]!.id }, ready.id), /not found/);
    await assert.rejects(() => mutation.upload(tenant, { ...actor, siteAdmin: false }, input), (error: unknown) => Boolean(error && typeof error === 'object' && 'code' in error && error.code === '42501'));
    const trashed = await mutation.changeState(tenant, actor, { status: 'deleted', items: [{ id: ready.id, revision: ready.revision }] });
    assert.equal(trashed.updated, 1);
    const deleted = await transaction({ networkId, siteId }, (db) => repository.get(db, tenant, ready.id));
    assert.ok(deleted);
    await transaction({ networkId, siteId, userId, siteAdmin: true }, (db) => repository.beginPurge(db, tenant, deleted.id, deleted.revision));
    await assert.rejects(() => mutation.changeState(tenant, actor, { status: 'active', items: [{ id: deleted.id, revision: deleted.revision }] }), /deletion is already in progress/);
    assert.equal((await recovery.run(new AbortController().signal)).purged, 1, 'reboot recovery resumes durable purge without the original actor');
    assert.equal(await store.exists(key), false);
    assert.equal(await transaction({ networkId, siteId }, (db) => repository.get(db, tenant, deleted.id)), undefined);
  } finally {
    await recovery?.close();
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
    await rm(root, { recursive: true, force: true });
  }
});
