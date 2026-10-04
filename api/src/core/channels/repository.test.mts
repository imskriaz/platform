import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient, QueryResult } from 'pg';
import { DeliveryPayloadVault } from './payload-vault.ts';
import { NotificationDeliveryRepository } from './repository.ts';

test('terminal payload cleanup locks its authorized notification owner, remains bounded and retries dependency failure', async () => {
  const calls: { sql: string; values: unknown[] }[] = []; let failing = true;
  const repository = new NotificationDeliveryRepository(async (networkId, operation) => {
    assert.equal(networkId, '3');
    return operation({ query: async (sql: string, values: unknown[]) => {
      calls.push({ sql, values }); if (failing) throw new Error('lock timeout');
      return { rows: [], rowCount: sql.includes('DELETE FROM notifications') ? 2 : 1 };
    } } as unknown as PoolClient);
  });
  await assert.rejects(repository.cleanupTerminal('3', 4), /lock timeout/u);
  assert.equal(calls.length, 1);
  failing = false; calls.length = 0;
  assert.equal(await repository.cleanupTerminal('3', 4), 2);
  assert.equal(calls.length, 2); assert.deepEqual(calls.map(({ values }) => values), [['3', 4], ['3', 4]]);
  assert.match(calls[0]!.sql, /notification.delivery_status IN \('sent', 'delivered', 'failed'\)/u);
  assert.match(calls[0]!.sql, /LIMIT \$2 FOR UPDATE OF notification SKIP LOCKED/u);
  assert.doesNotMatch(calls[0]!.sql, /FOR UPDATE OF meta|UPDATE notification_meta/u);
  assert.match(calls[1]!.sql, /updated_at <= NOW\(\) - INTERVAL '30 days'/u);
});

test('resolves an exact Network override before its inherited Platform channel', async () => {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const responses = [
    { rows: [{
      id: '8', network_id: '3', channel_key: 'core.mail', channel_type: 'mail',
      driver_key: 'core.http-json', sender_identity: 'network@example.com',
      meta_key: 'endpoint_url', value_kind: 'text',
      value_text: 'https://provider.example/send', value_integer: null, value_boolean: null,
    }] },
  ];
  const repository = new NotificationDeliveryRepository(async (networkId, operation) => {
    assert.equal(networkId, '3');
    return operation({
      query: async (sql: string, values: unknown[]) => {
        calls.push({ sql, values });
        return responses.shift() as QueryResult;
      },
    } as unknown as PoolClient);
  });

  const result = await repository.resolveChannel('3', 'mail');
  assert.equal(result?.networkId, '3');
  assert.equal(result?.metadata.endpoint_url, 'https://provider.example/send');
  assert.match(calls[0]?.sql ?? '', /DISTINCT ON \(channel\.channel_key\)/u);
  assert.match(calls[0]?.sql ?? '', /ancestor\.network_id IS NOT NULL OR channel\.network_id IS NULL/u);
  assert.match(calls[0]?.sql ?? '', /ancestor\.depth DESC NULLS LAST/u);
  assert.match(calls[0]?.sql ?? '', /effective_network_plugin_status\(/u);
  assert.match(calls[0]?.sql ?? '', /SPLIT_PART\(effective_channels\.driver_key, '\.', 1\)/u);
  assert.match(calls[0]?.sql ?? '', /meta\.meta_key NOT LIKE 'state\.%'/u);
  assert.equal(calls.length, 1);
});

test('preserves source scope while binding an inherited Platform channel to the target Network', async () => {
  const repository = new NotificationDeliveryRepository(async (networkId, operation) => {
    assert.equal(networkId, '3');
    return operation({
      query: async () => ({ rows: [{
        id: '8', network_id: null, channel_key: 'core.whatsapp', channel_type: 'whatsapp',
        driver_key: 'community.whatsapp', sender_identity: null,
        meta_key: null, value_kind: null, value_text: null, value_integer: null, value_boolean: null,
      }] }) as unknown as QueryResult,
    } as unknown as PoolClient);
  });

  const result = await repository.resolveChannel('3', 'whatsapp');
  assert.equal(result?.networkId, undefined);
  assert.equal(result?.effectiveNetworkId, '3');
});

test('applies a disabled exact Network row before filtering enabled effective channels', async () => {
  let sql = '';
  const repository = new NotificationDeliveryRepository(async (_networkId, operation) => operation({
    query: async (query: string) => {
      sql = query;
      return { rows: [] } as unknown as QueryResult;
    },
  } as unknown as PoolClient));
  assert.equal(await repository.resolveChannel('3', 'mail'), undefined);
  assert.ok(sql.indexOf('DISTINCT ON (channel.channel_key)') < sql.indexOf("WHERE status = 'enabled'"));
});

test('persists only redacted sensitive content before claiming delivery', async () => {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const responses = [
    { rows: [] },
    { rows: [{
      id: '7', network_id: '3', channel_key: 'core.sms', channel_type: 'sms',
      driver_key: 'core.http-json', sender_identity: null, meta_key: null,
      value_kind: null, value_text: null, value_integer: null, value_boolean: null,
    }] },
    { rows: [{
      id: '44', network_id: '3', site_id: '31', channel_id: '7',
      request_hash: 'a'.repeat(64), idempotency_key: 'otp.keyed-hash',
      delivery_status: 'pending', attempt_count: 0, delivery_lease_token: null,
      provider_message_id: null,
    }] },
    { rows: [] },
    { rows: [{
      id: '44', network_id: '3', site_id: '31', channel_id: '7',
      request_hash: 'a'.repeat(64), idempotency_key: 'otp.keyed-hash',
      delivery_status: 'sending', attempt_count: 1,
      delivery_lease_token: '00000000-0000-4000-8000-000000000044',
      delivery_lease_expires_at: new Date(Date.now() + 120_000),
      provider_message_id: null, encrypted_payload: 'sealed',
    }] },
  ];
  const payloadKey = Buffer.alloc(32, 7).toString('base64url');
  const repository = new NotificationDeliveryRepository(async (_networkId, operation) => operation({
    query: async (sql: string, values: unknown[]) => {
      calls.push({ sql, values });
      if (values?.[0] === 'notification-outbox:3') return { rows: [] } as unknown as QueryResult;
      if (sql.includes('bounded_active')) return { rows: [{ active: '0', payloads: '0' }] } as unknown as QueryResult;
      if (sql.includes('attempt_count >= 10') && sql.includes('DELETE FROM notification_meta')) return { rows: [] } as unknown as QueryResult;
      return responses.shift() as QueryResult;
    },
  } as unknown as PoolClient), {
    NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ current: payloadKey }),
    NOTIFICATION_PAYLOAD_CURRENT_KEY: 'current',
  });

  const result = await repository.reserve({
    network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site', site_icon_url: null,
    url: 'https://example.com', origin: 'https://example.com', path_prefix: '/', scope: 'site',
    status: 'public',
  }, {
    type: 'sms', recipient: '+8801700000000', recipientUserId: '101',
    notificationType: 'core.auth.login-otp', subject: 'Sensitive notification', deliverySubject: 'SMS notification',
    body: 'Sensitive notification content was redacted.', deliveryBody: 'Your code is 123456.',
    visibility: 'delivery_only', sensitive: true, idempotencyKey: 'otp.keyed-hash',
    requestHash: 'a'.repeat(64),
    deliveryMode: 'sync',
    supersedePending: false,
  }, true);

  assert.equal(result.claimed, true);
  const insert = calls.find((call) => /INSERT INTO notifications/u.test(call.sql));
  const payload = calls.find((call) => /INSERT INTO notification_meta/u.test(call.sql));
  assert.ok(insert?.values.includes('Sensitive notification content was redacted.'));
  assert.ok(!calls.flatMap((call) => call.values).includes('Your code is 123456.'));
  assert.match(String(payload?.values[2]), /^v1\./u);
});

test('terminalizes only older pending deliveries in the exact supersession key', async () => {
  const calls: string[] = [];
  const responses = [
    { rows: [] },
    { rows: [] },
    { rows: [] },
    { rows: [{
      id: '7', network_id: '3', channel_key: 'core.sms', channel_type: 'sms',
      driver_key: 'core.http-json', sender_identity: null, meta_key: null,
      value_kind: null, value_text: null, value_integer: null, value_boolean: null,
    }] },
    { rows: [] },
    { rows: [] },
    { rows: [{
      id: '45', network_id: '3', site_id: '31', channel_id: '7', request_hash: 'b'.repeat(64),
      idempotency_key: 'otp.new', delivery_status: 'pending', attempt_count: 0,
      delivery_lease_token: null, provider_message_id: null,
    }] },
    { rows: [] },
  ];
  const repository = new NotificationDeliveryRepository(async (_networkId, operation) => operation({
    query: async (sql: string, values: unknown[]) => {
      calls.push(sql);
      if (values?.[0] === 'notification-outbox:3') return { rows: [] } as unknown as QueryResult;
      if (sql.includes('bounded_active')) return { rows: [{ active: '0', payloads: '0' }] } as unknown as QueryResult;
      return responses.shift() as QueryResult;
    },
  } as unknown as PoolClient), {
    NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ current: Buffer.alloc(32, 7).toString('base64url') }),
    NOTIFICATION_PAYLOAD_CURRENT_KEY: 'current',
  });
  await repository.reserve({
    network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site', site_icon_url: null,
    url: 'https://example.com', origin: 'https://example.com', path_prefix: '/', scope: 'site',
    status: 'public',
  }, {
    type: 'sms', recipient: '+8801700000000', recipientUserId: '101',
    notificationType: 'core.auth.login-otp', subject: 'Sensitive notification', deliverySubject: 'SMS notification',
    body: 'Sensitive notification content was redacted.', deliveryBody: 'Your code is 654321.',
    visibility: 'delivery_only', sensitive: true, idempotencyKey: 'otp.new',
    requestHash: 'b'.repeat(64), deliveryMode: 'queued', supersedePending: true,
  }, false);
  const supersession = calls.find((sql) => /supersede|candidate\.notification_type/u.test(sql));
  assert.ok(calls.some((sql) => /pg_advisory_xact_lock/u.test(sql)));
  assert.match(supersession ?? '', /candidate\.delivery_status = 'pending'/u);
  assert.match(supersession ?? '', /candidate\.visibility = 'delivery_only'/u);
  assert.match(supersession ?? '', /channel\.channel_type = \$5/u);
  assert.match(supersession ?? '', /DELETE FROM notification_meta/u);
});

test('an idempotent replay waiting on supersession does not cancel its matching delivery', async () => {
  const calls: string[] = [];
  const existing = {
    id: '45', network_id: '3', site_id: '31', channel_id: '7', request_hash: 'b'.repeat(64),
    idempotency_key: 'otp.same', delivery_status: 'pending', attempt_count: 0,
    delivery_lease_token: null, provider_message_id: null,
  };
  const responses = [{ rows: [] }, { rows: [] }, { rows: [existing] }];
  const repository = new NotificationDeliveryRepository(async (_networkId, operation) => operation({
    query: async (sql: string, values: unknown[]) => {
      calls.push(sql);
      if (values?.[0] === 'notification-outbox:3') return { rows: [] } as unknown as QueryResult;
      return responses.shift() as QueryResult;
    },
  } as unknown as PoolClient));

  const result = await repository.reserve({
    network_id: '3', network_name: 'Network', site_id: '31', site_name: 'Site', site_icon_url: null,
    url: 'https://example.com', origin: 'https://example.com', path_prefix: '/', scope: 'site',
    status: 'public',
  }, {
    type: 'sms', recipient: '+8801700000000', recipientUserId: '101',
    notificationType: 'core.auth.login-otp', subject: 'Sensitive notification', deliverySubject: 'SMS notification',
    body: 'Sensitive notification content was redacted.', deliveryBody: 'Your code is 654321.',
    visibility: 'delivery_only', sensitive: true, idempotencyKey: 'otp.same',
    requestHash: 'b'.repeat(64), deliveryMode: 'queued', supersedePending: true,
  }, false);

  assert.equal(result.created, false);
  assert.equal(result.status, 'pending');
  assert.equal(calls.filter((sql) => /FROM notifications[\s\S]*idempotency_key/u.test(sql)).length, 2);
  assert.ok(calls.some((sql) => /pg_advisory_xact_lock/u.test(sql)));
  assert.ok(!calls.some((sql) => /candidate\.notification_type/u.test(sql)));
  assert.ok(!calls.some((sql) => /FROM channels/u.test(sql)));
});

test('discovers due Networks after a cursor and wraps so a noisy Network cannot starve peers', async () => {
  let discoverySQL = '';
  let discoveryValues: unknown[] = [];
  const workerTransaction = async <T,>(operation: (client: PoolClient) => Promise<T>) => operation({
    query: async (sql: string, values: unknown[]) => {
      discoverySQL = sql;
      discoveryValues = values;
      // Network 7 represents a large older backlog. PostgreSQL has already
      // reduced it to one candidate, so Networks 11 and 19 remain visible.
      return { rows: [{ network_id: '7' }, { network_id: '11' }, { network_id: '19' }] } as QueryResult;
    },
  } as unknown as PoolClient);
  const repository = new NotificationDeliveryRepository(undefined, undefined, workerTransaction);

  assert.deepEqual(await repository.discoverDueNetworks(3, '5'), ['7', '11', '19']);
  assert.deepEqual(discoveryValues, [3, '5']);
  assert.match(discoverySQL, /FROM networks AS network/u);
  assert.match(discoverySQL, /network\.id > \$2::BIGINT/u);
  assert.match(discoverySQL, /network\.id <= \$2::BIGINT/u);
  assert.match(discoverySQL, /notification\.network_id = network\.id/u);
  assert.match(discoverySQL, /notification\.expires_at IS NOT NULL/u);
  assert.match(discoverySQL, /effective_network_plugin_status\(/u);
  assert.match(discoverySQL, /active_channel\.status = 'enabled'/u);
  assert.match(discoverySQL, /ORDER BY traversal_pass, network_id/u);
  assert.equal((discoverySQL.match(/LIMIT \$1/gu) ?? []).length, 3);
});

test('discovers retention cleanup Networks with the same cursor fairness', async () => {
  let discoverySQL = '';
  let discoveryValues: unknown[] = [];
  const workerTransaction = async <T,>(operation: (client: PoolClient) => Promise<T>) => operation({
    query: async (sql: string, values: unknown[]) => {
      discoverySQL = sql;
      discoveryValues = values;
      return { rows: [{ network_id: '23' }, { network_id: '2' }] } as QueryResult;
    },
  } as unknown as PoolClient);
  const repository = new NotificationDeliveryRepository(undefined, undefined, workerTransaction);

  assert.deepEqual(await repository.discoverCleanupNetworks(2, '19'), ['23', '2']);
  assert.deepEqual(discoveryValues, [2, '19']);
  assert.match(discoverySQL, /notification\.visibility = 'delivery_only'/u);
  assert.match(discoverySQL, /notification\.updated_at <= NOW\(\) - INTERVAL '30 days'/u);
  assert.match(discoverySQL, /ORDER BY traversal_pass, network_id/u);
});

test('claims only active tenant work and terminalizes deactivated tenant deliveries', async () => {
  const calls: string[] = [];
  const repository = new NotificationDeliveryRepository(async (_networkId, operation) => operation({
    query: async (sql: string) => {
      calls.push(sql);
      return { rows: [] } as unknown as QueryResult;
    },
  } as unknown as PoolClient));

  assert.deepEqual(await repository.claimDue('7', 4), []);
  assert.match(calls[0] ?? '', /NOT EXISTS \([\s\S]*FROM networks AS active_network/u);
  assert.match(calls[0] ?? '', /NOT EXISTS \([\s\S]*FROM sites AS active_site/u);
  assert.match(calls[1] ?? '', /EXISTS \([\s\S]*FROM networks AS active_network/u);
  assert.match(calls[1] ?? '', /EXISTS \([\s\S]*FROM sites AS active_site/u);
  assert.match(calls[0] ?? '', /selected_channels AS MATERIALIZED/u);
  assert.match(calls[0] ?? '', /current_channel\.id = notifications\.channel_id/u);
  assert.match(calls[1] ?? '', /JOIN selected_channels AS current_channel/u);
  assert.match(calls[1] ?? '', /current_channel\.credential_authority/u);
});

test('returns only claims whose immutable channel authority still matches and terminalizes stale claims in bulk', async () => {
  const payloadKey = Buffer.alloc(32, 7).toString('base64url');
  const environment = {
    NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ current: payloadKey }),
    NOTIFICATION_PAYLOAD_CURRENT_KEY: 'current',
  };
  const vault = new DeliveryPayloadVault(environment);
  const channel = {
    id: '9', networkId: '3', effectiveNetworkId: '3', channelKey: 'core.mail', type: 'mail' as const,
    driverKey: 'test.mail', revision: '4',
    metadata: { credential_ciphertext: 'sealed-credential-a' },
  };
  const row = (
    id: string,
    current: { revision: string; driver: string; credential: string },
  ) => {
    const binding = {
      id, networkId: '3', siteId: '31', channelId: '9', requestHash: id.repeat(64).slice(0, 64),
    };
    return {
      id, network_id: '3', site_id: '31', channel_id: '9', request_hash: binding.requestHash,
      idempotency_key: `delivery.${id}`, delivery_status: 'sending' as const, attempt_count: 1,
      delivery_lease_token: `00000000-0000-4000-8000-${id.padStart(12, '0')}`,
      delivery_lease_expires_at: new Date(Date.now() + 120_000),
      provider_message_id: null,
      encrypted_payload: vault.seal(binding, {
        channel, message: { type: 'mail', to: 'member@example.com', body: 'Hello' },
      }),
      current_channel_revision: current.revision,
      current_driver_key: current.driver,
      current_credential_authority: current.credential,
    };
  };
  const rows = [
    row('41', { revision: '4', driver: 'test.mail', credential: 'sealed-credential-a' }),
    row('42', { revision: '5', driver: 'test.mail', credential: 'sealed-credential-a' }),
    row('43', { revision: '4', driver: 'replacement.mail', credential: 'sealed-credential-a' }),
    row('44', { revision: '4', driver: 'test.mail', credential: 'sealed-credential-b' }),
  ];
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const responses = [{ rows: [] }, { rows }, { rows: [] }];
  const repository = new NotificationDeliveryRepository(async (_networkId, operation) => operation({
    query: async (sql: string, values: unknown[]) => {
      calls.push({ sql, values });
      return responses.shift() as QueryResult;
    },
  } as unknown as PoolClient), environment);

  const claims = await repository.claimDue('3', 8);
  assert.deepEqual(claims.map((claim) => claim.id), ['41']);
  assert.equal(calls.length, 3);
  assert.match(calls[2]?.sql ?? '', /UNNEST\(\$2::BIGINT\[\], \$3::UUID\[\]\)/u);
  assert.deepEqual(calls[2]?.values, [
    '3', ['42', '43', '44'], [
      '00000000-0000-4000-8000-000000000042',
      '00000000-0000-4000-8000-000000000043',
      '00000000-0000-4000-8000-000000000044',
    ],
  ]);
});

test('preserves retry semantics when a claimed payload key is temporarily unavailable', async () => {
  const oldEnvironment = {
    NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ old: Buffer.alloc(32, 4).toString('base64url') }),
    NOTIFICATION_PAYLOAD_CURRENT_KEY: 'old',
  };
  const binding = {
    id: '47', networkId: '3', siteId: '31', channelId: '9', requestHash: 'c'.repeat(64),
  };
  const encryptedPayload = new DeliveryPayloadVault(oldEnvironment).seal(binding, {
    channel: {
      id: '9', networkId: '3', effectiveNetworkId: '3', channelKey: 'core.mail',
      type: 'mail', driverKey: 'test.mail', revision: '4', metadata: {},
    },
    message: { type: 'mail', to: 'member@example.com', body: 'Recover me' },
  });
  const responses = [{ rows: [] }, { rows: [{
    id: '47', network_id: '3', site_id: '31', channel_id: '9', request_hash: binding.requestHash,
    idempotency_key: 'rotation.47', delivery_status: 'sending', attempt_count: 1,
    delivery_lease_token: '00000000-0000-4000-8000-000000000047', provider_message_id: null,
    delivery_lease_expires_at: new Date(Date.now() + 120_000),
    encrypted_payload: encryptedPayload, current_channel_revision: '4', current_driver_key: 'test.mail',
    current_credential_authority: null,
  }] }];
  const repository = new NotificationDeliveryRepository(async (_networkId, operation) => operation({
    query: async () => responses.shift() as QueryResult,
  } as unknown as PoolClient), {
    NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ current: Buffer.alloc(32, 8).toString('base64url') }),
    NOTIFICATION_PAYLOAD_CURRENT_KEY: 'current',
  });

  assert.deepEqual((await repository.claimDue('3', 1)).map((claim) => claim.id), ['47']);
});
