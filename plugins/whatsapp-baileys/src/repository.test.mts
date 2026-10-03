import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { PoolClient, QueryResult } from 'pg';
import { InvalidWhatsAppPairingRequestError, WhatsAppBaileysRevisionConflictError, WhatsAppBaileysPairingConflictError } from './errors.ts';
import { PostgreSQLWhatsAppBaileysStateRepository } from './repository.ts';

const networkScope = { networkId: '9', platformAdmin: false, networkAdmin: true };

test('disconnect replaces only the physically settled exact pairing generation', async () => {
  const cancelled = 'a'.repeat(32);
  for (const matching of [true, false]) {
    const calls: Array<{ sql: string; values: unknown[] }> = [];
    let active = true;
    const repository = new PostgreSQLWhatsAppBaileysStateRepository(async (_context, operation) => operation({
      query: async (sql: string, values: unknown[] = []) => {
        calls.push({ sql, values });
        if (/SELECT id::TEXT, network_id::TEXT/u.test(sql)) return { rows: [{
          id: '8', network_id: '9', driver_key: 'whatsapp-baileys.web', status: 'disabled', revision: '2',
        }] } as unknown as QueryResult;
        if (/DELETE FROM channel_meta/u.test(sql)) {
          assert.match(sql, /value_json->>'owner' = \$3/u);
          assert.equal(values[2], cancelled);
          if (matching) active = false;
        }
        if (/ AS active FROM channel_meta/u.test(sql)) return { rows: [{ active }] } as unknown as QueryResult;
        return { rows: [] } as unknown as QueryResult;
      },
    } as unknown as PoolClient));
    const request = repository.prepareDisconnect({ ...networkScope, cancelledAttemptId: cancelled }, '2', 'b'.repeat(32), 90_000);
    if (matching) await request;
    else await assert.rejects(request, WhatsAppBaileysPairingConflictError);
    assert.equal(calls.some(({ sql }) => /JSONB_BUILD_OBJECT/u.test(sql)), matching);
  }
});

test('malformed cancelled generation cannot enter a transaction', async () => {
  const repository = new PostgreSQLWhatsAppBaileysStateRepository(async () => { throw new Error('transaction entered'); });
  assert.throws(() => repository.prepareDisconnect({ ...networkScope, cancelledAttemptId: 'arbitrary' }, '2', 'b'.repeat(32), 90_000), InvalidWhatsAppPairingRequestError);
});

test('effective inherited Platform status is connected but uses revision zero for a Network override', async () => {
  const queries: string[] = [];
  const repository = new PostgreSQLWhatsAppBaileysStateRepository(async (_context, operation) => operation({
    query: async (sql: string) => {
      queries.push(sql);
      return ({ rows: [{
        id: '8', network_id: null, driver_key: 'whatsapp-baileys.web',
        status: 'enabled', revision: '7', driver_active: true,
      }] }) as QueryResult;
    },
  } as unknown as PoolClient));
  const status = await repository.status(networkScope);
  assert.equal(status.source, 'platform');
  assert.equal(status.revision, '0');
  assert.equal(status.connected, true);
  assert.match(queries[0] ?? '', /effective_network_plugin_status/u);
  assert.match(queries[0] ?? '', /pairing_attempt_ciphertext/u);
  assert.match(queries[0] ?? '', /clock_timestamp\(\)/u);
  assert.doesNotMatch(queries[0] ?? '', /EXISTS\s*\(\s*SELECT 1 FROM plugins/u);
});

test('disconnect never mutates an inherited Platform or ancestor session', async () => {
  const calls: string[] = [];
  const repository = new PostgreSQLWhatsAppBaileysStateRepository(async (_context, operation) => operation({
    query: async (sql: string) => {
      calls.push(sql);
      return { rows: [] } as unknown as QueryResult;
    },
  } as unknown as PoolClient));
  await assert.rejects(
    repository.disconnect(networkScope, '7', 'a'.repeat(32)),
    WhatsAppBaileysRevisionConflictError,
  );
  assert.equal(calls.some((sql) => /UPDATE channels SET status/u.test(sql)), false);
  assert.match(calls.find((sql) => /FROM channels/u.test(sql)) ?? '', /network_id IS NOT DISTINCT FROM/u);
});

test('pairing atomically selects the exact driver, removes incompatible provider secrets, and uses DB time', async () => {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const repository = new PostgreSQLWhatsAppBaileysStateRepository(async (_context, operation) => operation({
    query: async (sql: string, values: unknown[] = []) => {
      calls.push({ sql, values });
      if (/effective_network_plugin_status/u.test(sql)) {
        return { rows: [{ active: true }] } as unknown as QueryResult;
      }
      if (/SELECT id::TEXT, network_id::TEXT/u.test(sql)) {
        return { rows: [{
          id: '8', network_id: '9', driver_key: 'core.http-json', status: 'enabled', revision: '1',
        }] } as unknown as QueryResult;
      }
      if (/ AS active FROM channel_meta/u.test(sql)) {
        return { rows: [{ active: false }] } as unknown as QueryResult;
      }
      if (/ AS limited FROM channel_meta/u.test(sql)) {
        return { rows: [{ limited: false }] } as unknown as QueryResult;
      }
      if (/UPDATE channels/u.test(sql)) {
        return { rows: [{
          id: '8', network_id: '9', driver_key: 'whatsapp-baileys.web', status: 'disabled', revision: '2',
        }] } as unknown as QueryResult;
      }
      return { rows: [] } as unknown as QueryResult;
    },
  } as PoolClient));
  const result = await repository.preparePairing(networkScope, '1', 'a'.repeat(32), 120_000);
  assert.equal(result.driverKey, 'whatsapp-baileys.web');
  assert.equal(result.revision, '2');
  const removal = calls.find((call) => /DELETE FROM channel_meta[\s\S]*credential_ciphertext/u.test(call.sql));
  assert.match(removal?.sql ?? '', /credential_ciphertext/u);
  assert.match(removal?.sql ?? '', /endpoint_url/u);
  assert.match(removal?.sql ?? '', /timeout_ms/u);
  const channelUpdate = calls.find((call) => /UPDATE channels/u.test(call.sql));
  assert.match(channelUpdate?.sql ?? '', /sender_identity = NULL/u);
  const lease = calls.find((call) => /JSONB_BUILD_OBJECT/u.test(call.sql));
  assert.match(lease?.sql ?? '', /clock_timestamp\(\)/u);
  const rate = calls.find((call) => /value_timestamp\)\s*VALUES[\s\S]*clock_timestamp\(\)/u.test(call.sql));
  assert.ok(rate);
});

test('schema limits delivery writes to exact managed-driver state and excludes state from payload snapshots', () => {
  const migration = readFileSync(new URL('../../../api/db/migrations/00016_managed_channel_state.sql', import.meta.url), 'utf8');
  const deliveryRepository = readFileSync(new URL('../../../api/src/core/channels/repository.ts', import.meta.url), 'utf8');
  assert.match(migration, /managed_channel_state_key_matches_driver/u);
  assert.match(migration, /app_notification_channel_is_effective/u);
  assert.match(migration, /notification_channel_is_effective_for_network/u);
  assert.match(migration, /channel_meta_managed_state_size_check/u);
  assert.match(migration, /existing_rows >= 2048/u);
  assert.match(migration, /existing_bytes \+ new_bytes > 8388608/u);
  assert.match(migration, /pg_advisory_xact_lock/u);
  assert.match(migration, /channels_managed_delivery_guard/u);
  assert.match(deliveryRepository, /meta\.meta_key NOT LIKE 'state\.%'/u);
});

test('credential writes are fenced by the current unexpired lease generation', async () => {
  const calls: string[] = [];
  const repository = new PostgreSQLWhatsAppBaileysStateRepository(async (_context, operation) => operation({
    query: async (sql: string) => {
      calls.push(sql);
      if (/ AS owned FROM channel_meta/u.test(sql)) {
        return { rows: [{ owned: false }] } as unknown as QueryResult;
      }
      return { rows: [] } as unknown as QueryResult;
    },
  } as unknown as PoolClient));
  await assert.rejects(
    repository.saveCredentials({
      id: '8', networkId: '9', channelKey: 'core.whatsapp', type: 'whatsapp',
      driverKey: 'whatsapp-baileys.web',
    }, 'a'.repeat(32), 'sealed'),
  );
  assert.equal(calls.some((sql) => /INSERT INTO channel_meta/u.test(sql)), false);
});

test('pairing snapshots are lease-fenced and stored only as ciphertext', async () => {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const repository = new PostgreSQLWhatsAppBaileysStateRepository(async (_context, operation) => operation({
    query: async (sql: string, values: unknown[] = []) => {
      calls.push({ sql, values });
      if (/ AS owned FROM channel_meta/u.test(sql)) {
        return { rows: [{ owned: true }] } as unknown as QueryResult;
      }
      return { rows: [] } as unknown as QueryResult;
    },
  } as unknown as PoolClient));
  const ciphertext = 'v1.current.encrypted-artifact.authentication-tag';
  await repository.savePairingAttempt({
    id: '8', networkId: '9', effectiveNetworkId: '9', channelKey: 'core.whatsapp',
    type: 'whatsapp', driverKey: 'whatsapp-baileys.web',
  }, 'a'.repeat(32), ciphertext);

  const save = calls.find((call) => /pairing-attempt/u.test(String(call.values[1])));
  assert.equal(save?.values[2], ciphertext);
  assert.doesNotMatch(JSON.stringify(calls), /ephemeral-qr-value/u);
  assert.ok(calls.some((call) => / AS owned FROM channel_meta/u.test(call.sql)));
});

test('state cleanup is capped by the per-channel row quota', async () => {
  const calls: string[] = [];
  const repository = new PostgreSQLWhatsAppBaileysStateRepository(async (_context, operation) => operation({
    query: async (sql: string) => {
      calls.push(sql);
      if (/SELECT id::TEXT, network_id::TEXT/u.test(sql)) {
        return { rows: [{
          id: '8', network_id: '9', driver_key: 'whatsapp-baileys.web',
          status: 'enabled', revision: '2',
        }] } as unknown as QueryResult;
      }
      if (/ AS owned FROM channel_meta/u.test(sql)) {
        return { rows: [{ owned: true }] } as unknown as QueryResult;
      }
      if (/UPDATE channels/u.test(sql)) {
        return { rows: [{ revision: '3' }] } as unknown as QueryResult;
      }
      return { rows: [] } as unknown as QueryResult;
    },
  } as unknown as PoolClient));
  await repository.disconnect(networkScope, '2', 'a'.repeat(32));
  const cleanup = calls.find((sql) => /WITH bounded AS MATERIALIZED/u.test(sql));
  assert.match(cleanup ?? '', /LIMIT \$3/u);
});

test('delivery state for an inherited Platform channel uses the target Network context', async () => {
  let context: unknown;
  const repository = new PostgreSQLWhatsAppBaileysStateRepository(async (received, operation) => {
    context = received;
    return operation({ query: async () => ({ rows: [] }) } as unknown as PoolClient);
  });

  await repository.loadCredentials({
    id: '8', effectiveNetworkId: '9', channelKey: 'core.whatsapp', type: 'whatsapp',
    driverKey: 'whatsapp-baileys.web',
  });
  assert.deepEqual(context, { networkId: '9', notificationDelivery: true });
});
