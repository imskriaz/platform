import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { Client, type PoolClient } from 'pg';
import { createPluginOperationCommandKey, pluginOperationCommandExpiry } from '@platform/api-client/plugin-operation-command';
import { PluginOperationCommandLedger, pluginOperationCommand, pluginOperationRequestHash } from './operation-command-ledger.ts';
import { PluginApplicationConflictError } from './application-settings.ts';
import { applicationManifest } from './application-test-fixture.mts';
import type { AdminRequestContext } from '../admin-control/types.ts';

test('PostgreSQL operation receipts share rollback, immutable expiry and requester RLS with effects', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL required for operation receipt acceptance', timeout: 30000,
}, async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000, statement_timeout: 5000, lock_timeout: 1000 });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query("SELECT set_config('app.is_platform_admin','true',true)");
    const suffix = randomUUID();
    const tenant = (await client.query<{ network: string; site: string }>("SELECT site.network_id::TEXT AS network,site.id::TEXT AS site FROM sites site JOIN networks network ON network.id=site.network_id WHERE network.status='active' AND site.status IN ('public','private') ORDER BY site.id LIMIT 1")).rows[0];
    assert.ok(tenant, 'An active fixture Site is required for operation receipt acceptance');
    const { network, site } = tenant;
    const user = (await client.query<{ id: string }>("INSERT INTO users(email,display_name) VALUES ($1,'Operation receipt requester') RETURNING id::TEXT",
      [`operation-${suffix}@example.test`])).rows[0]!.id;
    await client.query("SELECT set_config('app.is_platform_admin','false',true),set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),set_config('app.user_id',$3,true)", [network, site, user]);
    const context = { tenant: { network_id: network, site_id: site }, actor: { userId: user } } as AdminRequestContext;
    const ledger = new PluginOperationCommandLedger();
    const command = pluginOperationCommand(applicationManifest, context, 'text-analysis.analyze', '9',
      createPluginOperationCommandKey(), pluginOperationRequestHash({ revision: 'a'.repeat(64), value: { text: 'original' } }));
    const result = { version: applicationManifest.version, activation_generation: '9', output: { words: 1 } };
    const evidence = { capabilities: [{ capabilityKey: 'text-analysis.analysis', action: 'analyze' }], records: [] };
    const poolClient = client as unknown as PoolClient;
    const effectKey = `receipt_effect_${suffix.replaceAll('-', '')}`;
    await client.query('SAVEPOINT failed_operation');
    assert.equal(await ledger.admitInTransaction(poolClient, command), undefined);
    await client.query("SELECT set_config('app.is_site_admin','true',true)");
    await client.query("INSERT INTO setting(network_id,site_id,setting_key,value_kind,value_integer) VALUES ($1::BIGINT,$2::BIGINT,$3,'integer',1)", [network, site, effectKey]);
    await client.query('ROLLBACK TO SAVEPOINT failed_operation');
    await client.query('RELEASE SAVEPOINT failed_operation');
    assert.equal((await client.query('SELECT 1 FROM plugin_operation_command')).rowCount, 0);
    assert.equal((await client.query('SELECT 1 FROM setting WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND setting_key=$3', [network, site, effectKey])).rowCount, 0);
    assert.equal(await ledger.admitInTransaction(poolClient, command), undefined);
    await ledger.completeInTransaction(poolClient, command, result, evidence);
    assert.deepEqual(await ledger.admitInTransaction(poolClient, command), { result, ...evidence });
    const saved = (await client.query<{ expiry: string }>('SELECT (EXTRACT(EPOCH FROM expires_at)*1000)::TEXT AS expiry FROM plugin_operation_command')).rows[0]!;
    assert.equal(Number(saved.expiry), pluginOperationCommandExpiry(command.commandKey));
    await assert.rejects(ledger.admitInTransaction(poolClient, { ...command, requestHash: 'b'.repeat(64) }), PluginApplicationConflictError);
    await client.query("SELECT set_config('app.user_id','',true)");
    assert.equal((await client.query('SELECT 1 FROM plugin_operation_command')).rowCount, 0);
    await client.query("SELECT set_config('app.user_id',$1,true),set_config('app.site_id','',true)", [user]);
    assert.equal((await client.query('SELECT 1 FROM plugin_operation_command')).rowCount, 0);
  } finally {
    try { await client.query('ROLLBACK'); }
    finally { await client.end(); }
  }
});

test('concurrent PostgreSQL retries wait for one committed receipt without admitting a second command', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL required for operation concurrency acceptance', timeout: 30000,
}, async () => {
  const options = { connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000, statement_timeout: 5000, lock_timeout: 3000 };
  const admin = new Client({ ...options, connectionString: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL }), first = new Client(options), retry = new Client(options);
  let network: string | undefined, site: string | undefined, user: string | undefined;
  await admin.connect();
  try {
    await first.connect(); await retry.connect();
    await admin.query('BEGIN');
    await admin.query("SELECT set_config('app.is_platform_admin','true',true)");
    const suffix = randomUUID();
    const tenant = (await admin.query<{ network: string; site: string }>("SELECT site.network_id::TEXT AS network,site.id::TEXT AS site FROM sites site JOIN networks network ON network.id=site.network_id WHERE network.status='active' AND site.status IN ('public','private') ORDER BY site.id LIMIT 1")).rows[0];
    assert.ok(tenant, 'An active fixture Site is required for committed concurrency acceptance');
    network = tenant.network; site = tenant.site;
    user = (await admin.query<{ id: string }>("INSERT INTO users(email,display_name) VALUES ($1,'Concurrent operation requester') RETURNING id::TEXT", [`concurrent-operation-${suffix}@example.test`])).rows[0]!.id;
    await admin.query('COMMIT');
    const context = { tenant: { network_id: network, site_id: site }, actor: { userId: user } } as AdminRequestContext;
    const command = pluginOperationCommand(applicationManifest, context, 'text-analysis.analyze', '9', createPluginOperationCommandKey(), 'a'.repeat(64));
    const result = { version: applicationManifest.version, activation_generation: '9', output: { words: 1 } };
    const ledger = new PluginOperationCommandLedger();
    await first.query('BEGIN');
    await first.query('SET LOCAL ROLE app_runtime');
    await first.query("SELECT set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),set_config('app.user_id',$3,true)", [network, site, user]);
    assert.equal(await ledger.admitInTransaction(first as unknown as PoolClient, command), undefined);
    await assert.rejects(first.query('COMMIT'), /must complete within its owning transaction/u);
    await first.query('ROLLBACK');
    assert.equal((await admin.query('SELECT 1 FROM plugin_operation_command WHERE requester_user_id=$1::BIGINT', [user])).rowCount, 0);
    for (const client of [first, retry]) {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE app_runtime');
      await client.query("SELECT set_config('app.is_platform_admin','false',true),set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),set_config('app.user_id',$3,true)", [network, site, user]);
    }
    const retryPid = (await retry.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
    assert.equal(await ledger.admitInTransaction(first as unknown as PoolClient, command), undefined);
    await ledger.completeInTransaction(first as unknown as PoolClient, command, result, { capabilities: [], records: [] });
    const waiting = ledger.admitInTransaction(retry as unknown as PoolClient, command);
    // Observe actual lock contention before releasing the authoritative commit.
    let blocked = false;
    for (let attempt = 0; attempt < 100 && !blocked; attempt += 1) {
      blocked = (await admin.query<{ blocked: boolean }>('SELECT cardinality(pg_blocking_pids($1))>0 AS blocked', [retryPid])).rows[0]!.blocked;
      if (!blocked) await new Promise((resolve) => setTimeout(resolve, 10));
    }
    if (!blocked) {
      await first.query('ROLLBACK');
      await waiting;
      assert.fail('Concurrent retry did not encounter the held requester transaction lock');
    }
    await first.query('COMMIT');
    assert.deepEqual(await waiting, { result, capabilities: [], records: [] });
    await retry.query('COMMIT');
    const receipts = await admin.query<{ count: string }>('SELECT COUNT(*)::TEXT AS count FROM plugin_operation_command WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT', [network, site, user]);
    assert.equal(receipts.rows[0]!.count, '1');
  } finally {
    await first.query('ROLLBACK').catch(() => undefined);
    await retry.query('ROLLBACK').catch(() => undefined);
    await first.end().catch(() => undefined); await retry.end().catch(() => undefined);
    await admin.query('ROLLBACK').catch(() => undefined);
    try { if (network && site && user) {
      await admin.query('BEGIN');
      await admin.query("SELECT set_config('app.is_platform_admin','true',true)");
      await admin.query('DELETE FROM plugin_operation_command WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT', [network, site, user]);
      await admin.query('DELETE FROM users WHERE id=$1::BIGINT', [user]);
      await admin.query('COMMIT');
    } } finally { await admin.end(); }
  }
});
