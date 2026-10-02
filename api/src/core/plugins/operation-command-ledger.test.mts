import assert from 'node:assert/strict';
import test from 'node:test';
import { PluginOperationCommandLedger, pluginOperationCommand, pluginOperationRequestHash } from './operation-command-ledger.ts';
import type { PluginManifest } from './types.ts';
import type { AdminRequestContext } from '../admin-control/types.ts';

const manifest = { key: 'text-tools', version: '1.0.0' } as PluginManifest;
const context = { tenant: { network_id: '3', site_id: '31' }, actor: { userId: '42', platformAdmin: false }, transactionContext: {} } as AdminRequestContext;
const command = () => pluginOperationCommand(manifest, context, 'text-tools.analyze', '9', '018f0f2c-7b1a-7abc-8def-0123456789ab', pluginOperationRequestHash({ revision: 'a'.repeat(64), value: { text: 'hello' } }));

function fakeLedger(rows: unknown[] = [], count = '0') {
  const queries: string[] = [];
  const client = { query: async (sql: string) => {
    queries.push(sql);
    if (/SELECT request_hash/u.test(sql)) return { rows, rowCount: rows.length };
    if (/SELECT COUNT/u.test(sql)) return { rows: [{ count }], rowCount: 1 };
    if (/UPDATE plugin_operation_command/u.test(sql)) return { rows: [], rowCount: 1 };
    return { rows: [], rowCount: 1 };
  } } as never;
  const run = async (_scope: unknown, operation: (client: never) => Promise<unknown>) => operation(client);
  return { ledger: new PluginOperationCommandLedger(run as never), queries };
}

test('operation identity hashes canonical revision and input without exposing the input', () => {
  const first = pluginOperationRequestHash({ revision: 'a'.repeat(64), value: { text: 'hello', flag: true } });
  const reordered = pluginOperationRequestHash({ revision: 'a'.repeat(64), value: { flag: true, text: 'hello' } });
  assert.match(first, /^[a-f0-9]{64}$/u);
  assert.equal(first, reordered);
});

test('ledger admits one pending command and records a completed receipt', async () => {
  const { ledger, queries } = fakeLedger();
  const item = command();
  assert.equal(await ledger.admit(context, item), undefined);
  await ledger.complete(context, item, { version: '1.0.0', output: { words: 1 } });
  assert.equal(queries.filter((sql) => /plugin_operation_command/u.test(sql)).length, 5);
});

test('completed command replays the stored receipt without another process invocation', async () => {
  const receipt = { version: '1.0.0', output: { words: 1 } };
  const { ledger } = fakeLedger([{ request_hash: command().requestHash, owner_version: '1.0.0', activation_generation: '9', status: 'completed', result: receipt, expired: false }]);
  assert.deepEqual(await ledger.admit(context, command()), receipt);
});

test('unresolved and expired commands never admit another invocation', async () => {
  for (const row of [{ status: 'pending', result: null, expired: false }, { status: 'completed', result: { version: '1.0.0', output: {} }, expired: true }]) {
    const { ledger, queries } = fakeLedger([{ request_hash: command().requestHash, owner_version: '1.0.0', activation_generation: '9', ...row }]);
    let validated = false;
    await assert.rejects(ledger.admit(context, command(), undefined, async () => { validated = true; }));
    assert.equal(validated, false);
    assert.equal(queries.some(sql => /INSERT/u.test(sql)), false);
  }
});

test('full or malformed capacity and failed validation leave no pending receipt', async () => {
  for (const count of ['256', '9007199254740993', '-1', 'invalid']) {
    const { ledger, queries } = fakeLedger([], count);
    await assert.rejects(ledger.admit(context, command()));
    assert.equal(queries.some(sql => /INSERT/u.test(sql)), false);
  }
  const { ledger, queries } = fakeLedger();
  await assert.rejects(ledger.admit(context, command(), undefined, async () => { throw new Error('Stale settings'); }));
  assert.equal(queries.some(sql => /INSERT/u.test(sql)), false);
});

test('aborted admission and oversized receipts fail before storage', async () => {
  const { ledger, queries } = fakeLedger();
  await assert.rejects(ledger.admit(context, command(), AbortSignal.abort()));
  await assert.rejects(ledger.complete(context, command(), { version: '1.0.0', output: { text: 'x'.repeat(65_536) } }));
  assert.equal(queries.length, 0);
});

test('same command with a changed request hash fails closed', async () => {
  const item = command();
  const { ledger } = fakeLedger([{ request_hash: 'b'.repeat(64), owner_version: '1.0.0', activation_generation: '9', status: 'completed', result: null }]);
  await assert.rejects(() => ledger.admit(context, item), Error);
});
