import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { Client, Pool, type PoolClient } from 'pg';
import { NotificationSendFailedError, type NotificationTransport } from '@platform/notification-contracts';
import { NotificationDeliveryRepository } from './repository.ts';
import { normalizeNotification } from './validation.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { NotificationDeliveryTransactionRunner } from './types.ts';

const environment = {
  NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ current: Buffer.alloc(32, 7).toString('base64url') }),
  NOTIFICATION_PAYLOAD_CURRENT_KEY: 'current',
};
const required = process.env.DATABASE_URL ? false : 'DATABASE_URL is required for outbox recovery acceptance.';

test('restricted PostgreSQL outbox fences expiry and crashes, preserves live final attempts, and releases payloads on acknowledgement', {
  skip: required, timeout: 30_000,
}, async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5_000, statement_timeout: 5_000 });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query("SELECT set_config('app.is_platform_admin','true',true)");
    const network = await client.query<{ id: string }>("INSERT INTO networks(name) VALUES ('Outbox recovery fixture') RETURNING id::text");
    const networkId = network.rows[0]!.id;
    const site = await client.query<{ id: string }>("INSERT INTO sites(network_id,name,url,is_primary) VALUES ($1,'Outbox root',$2,true) RETURNING id::text", [networkId, `https://outbox-${randomUUID()}.test`]);
    await insertChannel(client as unknown as PoolClient, networkId, 'core.recovery');
    const tenant = { network_id: networkId, site_id: site.rows[0]!.id } as TenantContext;
    const transaction: NotificationDeliveryTransactionRunner = async (scope, operation) => {
      await client.query('SAVEPOINT outbox_operation');
      try {
        await client.query("SELECT set_config('app.is_platform_admin','false',true), set_config('app.notification_delivery','true',true), set_config('app.notification_worker','false',true), set_config('app.network_id',$1,true)", [scope]);
        const result = await operation(client as unknown as PoolClient);
        await client.query('RELEASE SAVEPOINT outbox_operation');
        return result;
      } catch (error) {
        await client.query('ROLLBACK TO SAVEPOINT outbox_operation');
        await client.query('RELEASE SAVEPOINT outbox_operation');
        throw error;
      }
    };
    const repository = new NotificationDeliveryRepository(transaction, environment);
    const first = await repository.reserve(tenant, message('core.recovery', 'recovery.first'), false);
    const [owned] = await repository.claimDue(networkId, 1);
    assert.ok(owned);
    assert.equal(owned.id, first.id);
    assert.equal(owned.attemptCount, 1);
    assert.equal(await repository.renew({ ...owned, leaseToken: randomUUID() }), false);
    assert.equal(await repository.renew({ ...owned, networkId: String(BigInt(networkId) + 1n) }), false);
    await assert.rejects(() => repository.markSent({ ...owned, leaseToken: randomUUID() }));
    await transaction(networkId, async (db) => { await db.query("UPDATE notifications SET last_attempt_at=NOW()-INTERVAL '3 minutes', delivery_lease_expires_at=NOW()-INTERVAL '1 minute' WHERE id=$1", [owned.id]); });
    assert.equal(await repository.renew(owned), false);
    await assert.rejects(() => repository.markSent(owned));
    await assert.rejects(() => repository.scheduleRetry(owned, new Date(Date.now() + 10_000)));
    await assert.rejects(() => repository.markFailed(owned));
    const [recovered] = await repository.claimDue(networkId, 1);
    assert.ok(recovered);
    assert.equal(recovered.attemptCount, 2, 'crash attempts remain accounted');
    assert.notEqual(recovered.leaseToken, owned.leaseToken);
    await assert.rejects(() => repository.markSent(owned));
    await repository.markSent(recovered, 'recovered-accepted');
    await assert.rejects(() => repository.markSent(recovered), /could not be marked sent/u);
    const payloads = await transaction(networkId, (db) => db.query("SELECT notification_id FROM notification_meta WHERE notification_id=$1 AND meta_key='delivery_payload'", [recovered.id]));
    assert.equal(payloads.rows.length, 0);
    assert.equal((await repository.reserve(tenant, message('core.recovery', 'recovery.first'), true)).status, 'sent');

    const final = await repository.reserve(tenant, message('core.recovery', 'recovery.final'), true);
    assert.ok(final.claim);
    await transaction(networkId, (db) => db.query('UPDATE notifications SET attempt_count=10 WHERE id=$1', [final.id]));
    await repository.claimDue(networkId, 1);
    const stillOwned = await transaction(networkId, (db) => db.query('SELECT delivery_status FROM notifications WHERE id=$1', [final.id]));
    assert.equal(stillOwned.rows[0]?.delivery_status, 'sending', 'cleanup cannot terminalize live final provider work');
    await repository.markSent(final.claim);
    assert.equal((await transaction(networkId, (db) => db.query("SELECT notification_id FROM notification_meta WHERE meta_key='delivery_payload'"))).rows.length, 0,
      'successful final-attempt acknowledgement releases its exact payload');

    const missing = await repository.reserve(tenant, message('core.recovery', 'recovery.partial'), false);
    await transaction(networkId, (db) => db.query("DELETE FROM notification_meta WHERE notification_id=$1 AND meta_key='delivery_payload'", [missing.id]));
    await repository.claimDue(networkId, 1);
    const partial = await transaction(networkId, (db) => db.query('SELECT delivery_status FROM notifications WHERE id=$1', [missing.id]));
    assert.equal(partial.rows[0]?.delivery_status, 'failed', 'missing durable bytes fail closed rather than remaining a permanent queue blocker');
    const stranded = await repository.reserve(tenant, message('core.recovery', 'recovery.stranded'), false);
    await transaction(networkId, (db) => db.query("UPDATE notifications SET delivery_status='failed', failed_at=NOW(), last_attempt_at=NOW(), attempt_count=1, next_attempt_at=NULL WHERE id=$1", [stranded.id]));
    await transaction(networkId, async (db) => {
      await db.query("SELECT set_config('app.notification_delivery','false',true), set_config('app.notification_worker','false',true)");
      assert.equal((await db.query("SELECT id FROM notification_meta WHERE notification_id=$1 AND meta_key='delivery_payload'", [stranded.id])).rows.length, 0, 'ordinary identities cannot read encrypted outbox bytes');
    });
    const discovery = new NotificationDeliveryRepository(transaction, environment, (operation) => transaction(networkId, async (db) => {
      await db.query("SELECT set_config('app.notification_delivery','false',true), set_config('app.notification_worker','true',true)");
      return operation(db);
    }));
    assert.ok((await discovery.discoverCleanupNetworks(10)).includes(networkId), 'worker discovery sees stranded payload cleanup through its explicit policy');
    assert.deepEqual((await transaction(networkId, (db) => db.query("SELECT notification_id::TEXT AS id FROM notification_meta WHERE meta_key='delivery_payload' ORDER BY notification_id"))).rows,
      [{ id: stranded.id }], 'only the deliberately stranded terminal payload occupies retained capacity');
    const payloadBound = new NotificationDeliveryRepository(transaction, { ...environment,
      NOTIFICATION_OUTBOX_ACTIVE_CAPACITY: '1', NOTIFICATION_OUTBOX_RETAINED_PAYLOAD_CAPACITY: '1',
    });
    await assert.rejects(() => payloadBound.reserve(tenant, message('core.recovery', 'recovery.payload-full'), false), NotificationSendFailedError);
    await repository.cleanupTerminal(networkId, 1);
    assert.deepEqual((await transaction(networkId, (db) => db.query("SELECT notification_id::TEXT AS id FROM notification_meta WHERE meta_key='delivery_payload' ORDER BY notification_id"))).rows, [],
      'bounded cleanup removes the exact stranded payload under delivery authority');
    assert.ok((await payloadBound.reserve(tenant, message('core.recovery', 'recovery.payload-full'), false)).created);
    const retainedObject = await transaction(networkId, (db) => db.query('SELECT id FROM notifications WHERE id=$1', [stranded.id]));
    assert.equal(retainedObject.rows.length, 1, 'payload cleanup retains the notification object and audit lifecycle');
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
});

test('concurrent PostgreSQL reservation bounds active work and retained payloads while duplicates succeed at capacity', {
  skip: required, timeout: 30_000,
}, async () => {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 4, connectionTimeoutMillis: 5_000, statement_timeout: 5_000, lock_timeout: 2_000 });
  const key = `recovery.${randomUUID().replaceAll('-', '')}` as NotificationTransport;
  let networkId: string | undefined;
  const transact = async <T,>(scope: string, operation: (client: PoolClient) => Promise<T>, fixtureAdmin = false): Promise<T> => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE app_runtime');
      await client.query("SELECT set_config('app.is_platform_admin',$1,true), set_config('app.notification_delivery','true',true), set_config('app.network_id',$2,true)", [String(fixtureAdmin), scope]);
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  };
  const transaction: NotificationDeliveryTransactionRunner = (scope, operation) => transact(scope, operation);
  try {
    const fixture = await transact('', async (db) => {
      const scope = await db.query<{ network_id: string; site_id: string }>("SELECT network.id::text AS network_id, site.id::text AS site_id FROM networks network JOIN sites site ON site.network_id=network.id AND site.is_primary WHERE network.status='active' AND site.status IN ('public','private') ORDER BY network.id LIMIT 1");
      assert.ok(scope.rows[0], 'a seeded Network is required; the fixture never leaves a permanent root Site behind');
      const tenant = scope.rows[0]!;
      await insertChannel(db, tenant.network_id, key);
      const occupancy = await db.query<{ active: string; payloads: string }>("SELECT (SELECT COUNT(*) FROM notifications WHERE network_id=$1 AND delivery_status IN ('pending','sending'))::text AS active, (SELECT COUNT(*) FROM notification_meta WHERE network_id=$1 AND meta_key='delivery_payload' AND value_kind='text')::text AS payloads", [tenant.network_id]);
      return { tenant, occupancy: occupancy.rows[0]! };
    }, true);
    networkId = fixture.tenant.network_id;
    const tenant = fixture.tenant as TenantContext;
    const capacities = { ...environment,
      NOTIFICATION_OUTBOX_ACTIVE_CAPACITY: String(Number(fixture.occupancy.active) + 2),
      NOTIFICATION_OUTBOX_RETAINED_PAYLOAD_CAPACITY: String(Math.max(Number(fixture.occupancy.active), Number(fixture.occupancy.payloads)) + 2),
    };
    const repository = new NotificationDeliveryRepository(transaction, capacities);
    const duplicate = message(key, `${key}.once`);
    const results = await Promise.all([repository.reserve(tenant, duplicate, false), repository.reserve(tenant, duplicate, false)]);
    assert.equal(results[0]!.id, results[1]!.id);
    assert.equal(results.filter((record) => record.created).length, 1);
    const admission = await Promise.allSettled(Array.from({ length: 3 }, (_value, index) => repository.reserve(tenant, message(key, `${key}.${index}`), false)));
    assert.equal(admission.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(admission.filter((result) => result.status === 'rejected' && result.reason instanceof NotificationSendFailedError && result.reason.retryable).length, 2);
    assert.equal((await repository.reserve(tenant, duplicate, false)).created, false);
  } finally {
    if (networkId) await transact(networkId, async (db) => {
      await db.query("UPDATE notifications SET delivery_status='failed', failed_at=NOW(), last_attempt_at=NOW(), attempt_count=GREATEST(attempt_count,1), next_attempt_at=NULL, delivery_lease_token=NULL, delivery_lease_expires_at=NULL WHERE idempotency_key LIKE $1", [`${key}.%`]);
      await db.query('DELETE FROM notifications WHERE idempotency_key LIKE $1', [`${key}.%`]);
      await db.query('DELETE FROM channels WHERE channel_key=$1', [key]);
    }, true);
    await pool.end();
  }
});

function message(type: NotificationTransport, idempotencyKey: string) {
  return normalizeNotification({ type, recipient: 'fixture@example.test', notificationType: 'core.recovery', body: 'Recovery fixture', idempotencyKey, deliveryMode: 'queued' });
}

async function insertChannel(client: PoolClient, networkId: string, type: NotificationTransport) {
  await client.query("INSERT INTO channels(network_id,channel_key,channel_type,driver_key,name,status,priority) VALUES ($1,$2,$2,'core.http-json','Outbox recovery fixture','enabled',0)", [networkId, type]);
}
