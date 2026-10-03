import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { createPluginOperationCommandKey, pluginOperationCommandExpiry, pluginOperationCommandPolicy as policy } from '@platform/api-client/plugin-operation-command';
import { PluginOperationCommandLedger, pluginOperationCommand, pluginOperationRequestHash, type PluginOperationEvidence } from './operation-command-ledger.ts';
import { PluginApplicationConflictError } from './application-settings.ts';
import type { PluginManifest } from './types.ts';
import type { AdminRequestContext } from '../admin-control/types.ts';

const manifest = { key: 'text-analysis', version: '1.0.0' } as PluginManifest;
const context = { tenant: { network_id: '3', site_id: '31' }, actor: { userId: '42', platformAdmin: false }, transactionContext: {} } as AdminRequestContext;
const command = (key = createPluginOperationCommandKey()) => pluginOperationCommand(manifest, context, 'text-analysis.analyze', '9', key,
  pluginOperationRequestHash({ revision: 'a'.repeat(64), value: { text: 'hello' } }));
const result = { version: '1.0.0', activation_generation: '9', output: { words: 1 } };
const record = { tableKey: 'entries', id: '018f0f2c-7b1a-8abc-8def-0123456789ab', revision: '2', deleted: false };
const evidence: PluginOperationEvidence = { capabilities: [{ capabilityKey: 'text-analysis.entries', action: 'read' }], records: [record] };

function fakeClient(options: { rows?: unknown[]; count?: unknown; rowCount?: number | null; onQuery?: (sql: string) => void } = {}) {
  const queries: { sql: string; values: unknown[] }[] = [];
  const client = { query: async (sql: string, values: unknown[] = []) => {
    queries.push({ sql, values }); options.onQuery?.(sql);
    if (/SELECT request_hash/u.test(sql)) return { rows: options.rows ?? [], rowCount: options.rows?.length ?? 0 };
    if (/SELECT COUNT/u.test(sql)) return { rows: [{ count: options.count ?? '0' }], rowCount: 1 };
    if (/UPDATE plugin_operation_command/u.test(sql)) return { rows: [], rowCount: options.rowCount === undefined ? 1 : options.rowCount };
    return { rows: [], rowCount: 1 };
  } } as unknown as PoolClient;
  return { ledger: new PluginOperationCommandLedger(), client, queries };
}
function row(item: ReturnType<typeof command>, overrides: Record<string, unknown> = {}) {
  return { request_hash: item.requestHash, owner_version: item.ownerVersion, activation_generation: item.generation,
    status: 'completed', result, capability_witnesses: evidence.capabilities, record_witnesses: evidence.records,
    expiry_ms: String(pluginOperationCommandExpiry(item.commandKey)), receipt_bytes: 512, expired: false, ...overrides };
}

test('canonical request hash includes revision and nested input order', () => {
  const hash = pluginOperationRequestHash({ revision: 'a', value: { nested: { b: 2, a: 1 }, items: [1, 2] } });
  assert.match(hash, /^[a-f0-9]{64}$/u);
  assert.equal(hash, pluginOperationRequestHash({ revision: 'a', value: { items: [1, 2], nested: { a: 1, b: 2 } } }));
  assert.notEqual(hash, pluginOperationRequestHash({ revision: 'b', value: { nested: { b: 2, a: 1 }, items: [1, 2] } }));
  assert.notEqual(hash, pluginOperationRequestHash({ revision: 'a', value: { nested: { b: 2, a: 1 }, items: [2, 1] } }));
});

test('command requires authenticated Network and Site scope', () => {
  for (const invalid of [{ ...context, actor: { ...context.actor, userId: null } },
    { ...context, tenant: { ...context.tenant, site_id: null } }, { ...context, tenant: { ...context.tenant, network_id: null } }]) {
    assert.throws(() => pluginOperationCommand(manifest, invalid as never, 'text-analysis.analyze', '9', createPluginOperationCommandKey(), 'a'.repeat(64)), PluginApplicationConflictError);
  }
});

test('admission and receipt use caller transaction, requester lock, bounded pruning and immutable expiry', async () => {
  const item = command(createPluginOperationCommandKey(Date.now() - 60_000));
  const { ledger, client, queries } = fakeClient();
  assert.equal(await ledger.admitInTransaction(client, item), undefined);
  await ledger.completeInTransaction(client, item, result, evidence);
  assert.equal(queries.length, 6);
  assert.deepEqual(queries[0]!.values, ['plugin-operation:3:31:42']);
  assert.match(queries[1]!.sql, /FOR UPDATE/u);
  assert.deepEqual(queries[1]!.values, ['3', '31', '42', 'text-analysis', 'text-analysis.analyze', item.commandKey]);
  assert.equal(queries[2]!.values[3], policy.cleanupBatch);
  assert.equal(queries[4]!.values[9], pluginOperationCommandExpiry(item.commandKey));
  assert.match(queries[4]!.sql, /'\[\]'::JSONB,'\[\]'::JSONB/u);
  assert.match(queries[5]!.sql, /status='pending'/u);
  assert.match(queries[5]!.sql, /expires_at > clock_timestamp\(\)/u);
  assert.match(queries[5]!.sql, /octet_length\(jsonb_build_object/u);
  assert.deepEqual(JSON.parse(queries[5]!.values[10] as string), evidence.capabilities);
  assert.deepEqual(JSON.parse(queries[5]!.values[11] as string), evidence.records);
  assert.equal(queries[5]!.values[13], policy.maximumReceiptBytes);
  assert.equal(queries.some(({ sql }) => /\b(?:BEGIN|COMMIT|ROLLBACK)\b/u.test(sql)), false);
  assert.equal('admit' in ledger, false); assert.equal('complete' in ledger, false);
});

test('valid completed receipt replays result and authorization witnesses without insertion', async () => {
  const item = command(); const { ledger, client, queries } = fakeClient({ rows: [row(item)] });
  assert.deepEqual(await ledger.admitInTransaction(client, item), { ...evidence, result });
  assert.equal(queries.length, 2);
});

test('expired, future, old variants and malformed UUIDs are denied even after receipt pruning', async () => {
  for (const key of [createPluginOperationCommandKey(Date.now() - policy.lifetimeMs - 1),
    createPluginOperationCommandKey(Date.now() + policy.futureSkewMs + 60_000), '018f0f2c-7b1a-4abc-8def-0123456789ab',
    createPluginOperationCommandKey().toUpperCase(), 'invalid']) {
    const { ledger, client, queries } = fakeClient();
    await assert.rejects(ledger.admitInTransaction(client, command(key)), PluginApplicationConflictError);
    await assert.rejects(ledger.completeInTransaction(client, command(key), result, evidence), PluginApplicationConflictError);
    assert.equal(queries.length, 0);
  }
});

test('near-future UUID allowed by clock skew retains original expiry', async () => {
  const item = command(createPluginOperationCommandKey(Date.now() + 10_000));
  const { ledger, client, queries } = fakeClient(); await ledger.admitInTransaction(client, item);
  assert.equal(queries.at(-1)!.values[9], pluginOperationCommandExpiry(item.commandKey));
});

test('deadline crossing while awaiting admission is denied before replay or effect admission', async t => {
  const now = Date.now();
  const item = command(createPluginOperationCommandKey(now - policy.lifetimeMs + 1_000));
  for (const target of ['pg_advisory_xact_lock', 'SELECT request_hash', 'SELECT COUNT', 'INSERT']) {
    let clock = now;
    const mock = t.mock.method(Date, 'now', () => clock);
    try {
      const { ledger, client, queries } = fakeClient({ onQuery: sql => { if (sql.includes(target)) clock += 2_000; } });
      await assert.rejects(ledger.admitInTransaction(client, item), PluginApplicationConflictError);
      assert.equal(queries.at(-1)!.sql.includes(target), true);
    } finally { mock.mock.restore(); }
  }
});

test('pending, legacy, expired and changed receipt identity fail closed', async () => {
  const item = command();
  for (const overrides of [{ status: 'pending', result: null }, { status: 'retired' }, { expired: true }, { expired: null },
    { request_hash: 'b'.repeat(64) }, { owner_version: '2.0.0' }, { activation_generation: '10' },
    { expiry_ms: String(Number(pluginOperationCommandExpiry(item.commandKey)) + 1) }, { expiry_ms: undefined },
    { capability_witnesses: null }, { record_witnesses: undefined }, { result: null },
    { receipt_bytes: undefined }, { receipt_bytes: 65_537 }, { receipt_bytes: -1 }, { receipt_bytes: 0.5 }]) {
    const { ledger, client, queries } = fakeClient({ rows: [row(item, overrides)] });
    await assert.rejects(ledger.admitInTransaction(client, item), PluginApplicationConflictError);
    assert.equal(queries.length, 2);
  }
});

test('full or malformed capacity denies insertion after bounded cleanup', async () => {
  for (const count of ['256', '9007199254740993', '-1', 'invalid', '1'.repeat(1000), '1\n', 0]) {
    const { ledger, client, queries } = fakeClient({ count });
    await assert.rejects(ledger.admitInTransaction(client, command()), PluginApplicationConflictError);
    assert.equal(queries.some(({ sql }) => /INSERT/u.test(sql)), false); assert.equal(queries[2]!.values[3], 64);
  }
  const { ledger, client } = fakeClient({ count: '255' });
  assert.equal(await ledger.admitInTransaction(client, command()), undefined);
});

test('abort before and during admission awaits propagates for caller rollback', async () => {
  const item = command(); const initial = fakeClient();
  await assert.rejects(initial.ledger.admitInTransaction(initial.client, item, AbortSignal.abort()));
  assert.equal(initial.queries.length, 0);
  for (const target of ['pg_advisory_xact_lock', 'SELECT request_hash', 'WITH expired', 'SELECT COUNT', 'INSERT']) {
    const controller = new AbortController();
    const { ledger, client, queries } = fakeClient({ onQuery: sql => { if (sql.includes(target)) controller.abort(new Error('Canceled')); } });
    await assert.rejects(ledger.admitInTransaction(client, item, controller.signal), /Canceled/u);
    assert.equal(queries.at(-1)!.sql.includes(target), true);
  }
});

test('dependency failures propagate without opening another transaction', async () => {
  for (const target of ['pg_advisory_xact_lock', 'SELECT request_hash', 'WITH expired', 'SELECT COUNT', 'INSERT', 'UPDATE']) {
    const failure = new Error('Storage unavailable');
    const { ledger, client, queries } = fakeClient({ onQuery: sql => { if (sql.includes(target)) throw failure; } });
    await assert.rejects(target === 'UPDATE' ? ledger.completeInTransaction(client, command(), result, evidence)
      : ledger.admitInTransaction(client, command()), error => error === failure);
    assert.equal(queries.at(-1)!.sql.includes(target), true);
  }
});

test('corrupt or oversized result and witnesses deny both completion and replay', async () => {
  const item = command();
  const variants: { result?: unknown; capabilities?: unknown; records?: unknown }[] = [
    { result: { ...result, version: '2.0.0' } }, { result: { ...result, activation_generation: '10' } },
    { result: { version: '1.0.0', output: {} } }, { result: { ...result, extra: true } },
    { result: { ...result, output: [] } }, { result: { ...result, output: { words: Infinity } } },
    { result: { ...result, output: { nested: {} } } }, { result: { ...result, output: { text: '界'.repeat(22_000) } } },
    { capabilities: null }, { capabilities: [{ capabilityKey: 'bad', action: 'read' }] },
    { capabilities: [{ capabilityKey: 'text-analysis.entries', action: 'read\n' }] },
    { capabilities: [...evidence.capabilities, ...evidence.capabilities] },
    { capabilities: Array.from({ length: policy.maximumCapabilities + 1 }, (_, index) => ({ capabilityKey: `text-analysis.a${index}`, action: 'read' })) },
    { records: null }, { records: [{ ...record, tableKey: 'unsafe.name' }] }, { records: [{ ...record, tableKey: 'entries\n' }] },
    { records: [{ ...record, id: 'bad' }] }, { records: [{ ...record, revision: '0' }] }, { records: [{ ...record, revision: '1\n' }] },
    { records: [{ ...record, revision: '9223372036854775808' }] }, { records: [{ ...record, revision: null, deleted: false }] },
    { records: [{ ...record, deleted: 'true' }] }, { records: [record, record] },
    { records: Array.from({ length: policy.maximumRecordWitnesses + 1 }, () => record) },
  ];
  for (const variant of variants) {
    const currentResult = Object.hasOwn(variant, 'result') ? variant.result : result;
    const currentEvidence = { capabilities: Object.hasOwn(variant, 'capabilities') ? variant.capabilities : evidence.capabilities,
      records: Object.hasOwn(variant, 'records') ? variant.records : evidence.records };
    const { ledger, client, queries } = fakeClient();
    await assert.rejects(ledger.completeInTransaction(client, item, currentResult as never, currentEvidence as never), PluginApplicationConflictError);
    assert.equal(queries.length, 0);
    const replay = fakeClient({ rows: [row(item, { result: currentResult, capability_witnesses: currentEvidence.capabilities, record_witnesses: currentEvidence.records })] });
    await assert.rejects(replay.ledger.admitInTransaction(replay.client, item), PluginApplicationConflictError);
  }
});

test('receipt budget includes metadata and UTF-8 bytes', async () => {
  const largeResult = { ...result, output: { text: 'x'.repeat(policy.maximumReceiptBytes - 150) } };
  assert.ok(Buffer.byteLength(JSON.stringify(largeResult)) < policy.maximumReceiptBytes);
  const { ledger, client, queries } = fakeClient();
  await assert.rejects(ledger.completeInTransaction(client, command(), largeResult, evidence), PluginApplicationConflictError);
  assert.equal(queries.length, 0);
});

test('empty evidence, tombstones and absent Record witnesses remain valid', async () => {
  for (const current of [{ capabilities: [], records: [] }, { ...evidence, records: [{ ...record, deleted: true }] },
    { ...evidence, records: [{ ...record, revision: null, deleted: true }] }]) {
    const { ledger, client } = fakeClient(); await ledger.completeInTransaction(client, command(), result, current);
  }
});

test('missing, previously completed, expired or DB-size-rejected completion cannot settle', async () => {
  for (const rowCount of [0, 2, null]) {
    const { ledger, client } = fakeClient({ rowCount });
    await assert.rejects(ledger.completeInTransaction(client, command(), result, evidence), PluginApplicationConflictError);
  }
});
