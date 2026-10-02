import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { PluginTransactionRunner } from './types.ts';
import { activePluginApplicationGenerations, unavailablePluginApplications } from './application-availability.ts';

test('a bounded batch reads each requested current activation once and omits inactive owners', async () => {
  let queries = 0;
  const identities = Array.from({ length: 100 }, (_, index) => ({ key: `sample-${index}`, version: '1.0.0' }));
  const run: PluginTransactionRunner = async (context, operation) => {
    assert.deepEqual(context, {});
    return operation({ query: async (_sql: string, values: unknown[]) => {
      queries += 1;
      assert.deepEqual(values, [identities.map(({ key }) => key), identities.map(({ version }) => version)]);
      return { rows: identities.map(({ key }, index) => ({ plugin_key: key, generation: index === 99 ? null : String(index + 1) })) };
    } } as unknown as PoolClient);
  };
  const result = await activePluginApplicationGenerations(identities, run);
  assert.equal(queries, 1); assert.equal(result.size, 99); assert.equal(result.get('sample-0'), '1');
  assert.deepEqual(await unavailablePluginApplications(identities, run), new Set(['sample-99']));
  assert.equal(queries, 2);
  assert.equal((await activePluginApplicationGenerations([], run)).size, 0); assert.equal(queries, 2);
});

test('invalid batch identities fail before SQL and invalid or partial database results fail closed', async () => {
  let queries = 0;
  let rows: unknown[] = [{ plugin_key: 'sample', generation: '9' }];
  let failure = false;
  const run: PluginTransactionRunner = async (_context, operation) => operation({ query: async () => {
    queries += 1;
    if (failure) throw new Error('controlled storage failure');
    return { rows };
  } } as unknown as PoolClient);
  const identity = { key: 'sample', version: '1.0.0' };
  for (const identities of [[identity, identity], [{ ...identity, key: '../sample' }], [{ ...identity, version: 'bad' }],
    Array.from({ length: 101 }, (_, index) => ({ ...identity, key: `sample-${index}` }))]) {
    await assert.rejects(activePluginApplicationGenerations(identities, run), TypeError);
  }
  assert.equal(queries, 0);
  for (const invalidRows of [[], [{ plugin_key: 'foreign', generation: '9' }], [{ plugin_key: 'sample', generation: '0' }],
    [{ plugin_key: 'sample', generation: '9223372036854775808' }], [{ plugin_key: 'sample' }],
    [{ plugin_key: 'sample', generation: '9' }, { plugin_key: 'sample', generation: '9' }]]) {
    rows = invalidRows;
    await assert.rejects(activePluginApplicationGenerations([identity], run), /metadata is invalid/u);
  }
  failure = true; await assert.rejects(activePluginApplicationGenerations([identity], run), /controlled storage failure/u);
  failure = false; rows = [{ plugin_key: 'sample', generation: '10' }];
  assert.equal((await activePluginApplicationGenerations([identity], run)).get('sample'), '10');
});
