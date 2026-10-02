import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { LIVE_CONTENT_BOUNDS } from '@platform/extensions/live-events';
import { withReadOnlyTransaction } from '../../database/pool.ts';
import { LiveContentTargets } from './content-targets.ts';
import type { LiveContentScope, LiveContentSource } from './content-types.ts';

const source: LiveContentSource = { networkId: '1', siteId: '2', postId: '3' };
const own: LiveContentScope = { networkId: '1', siteId: '2' };
const inherited: LiveContentScope = { networkId: '4', siteId: '5' };
function fixture(rows: readonly LiveContentScope[] = [own, inherited], queryEffect?: (index: number) => void) {
  const queries: { sql: string; values: readonly unknown[] }[] = [];
  let transactions = 0;
  const read: typeof withReadOnlyTransaction = async (context, operation) => {
    transactions += 1; assert.deepEqual(context, { platformAdmin: true });
    return operation({ query: async (sql: string, values: readonly unknown[] = []) => {
      queries.push({ sql, values }); queryEffect?.(queries.length);
      return { rows: sql.includes('WITH candidates') ? rows : [], rowCount: rows.length };
    } } as unknown as PoolClient);
  };
  return { repository: new LiveContentTargets(2000, read), queries, transactions: () => transactions };
}

test('content targets use one bounded read-only batch and snapshot duplicate source/connection scope inputs', async () => {
  const item = fixture();
  const result = await item.repository.resolve([source, source], [own, inherited, own], new AbortController().signal);
  assert.deepEqual(result, [own, inherited]); assert.ok(Object.isFrozen(result));
  assert.equal(item.transactions(), 1); assert.equal(item.queries.length, 2);
  assert.deepEqual(item.queries[0]!.values, ['2000ms']);
  assert.deepEqual(item.queries[1]!.values, [['1', '4'], ['2', '5'], ['1'], ['2'], ['3']]);
  assert.match(item.queries[1]!.sql, /SELECT DISTINCT network_id FROM candidates/u);
  assert.match(item.queries[1]!.sql, /network_ancestor_chain\(target.network_id\)/u);
  assert.match(item.queries[1]!.sql, /distribution.post_id = source.post_id/u);
  assert.doesNotMatch(item.queries[1]!.sql, /INSERT|UPDATE|DELETE|SELECT \*/u);
  const siteChange = fixture([own]);
  await siteChange.repository.resolve([{ ...source, postId: null }], [own], new AbortController().signal);
  assert.deepEqual(siteChange.queries[1]!.values[4], [null]);
});

test('empty, malformed, over-capacity and pre-cancelled live batches do no database work', async () => {
  const item = fixture(); const signal = new AbortController().signal;
  assert.deepEqual(await item.repository.resolve([], [own], signal), []);
  assert.deepEqual(await item.repository.resolve([source], [], signal), []);
  for (const invalid of [{ ...source, networkId: '0' }, { ...source, postId: '0' }, { ...source, siteId: null },
    { ...source, postId: undefined }, { ...source, tenant: 'spoofed' }]) {
    await assert.rejects(item.repository.resolve([invalid as unknown as LiveContentSource], [own], signal), TypeError);
  }
  await assert.rejects(item.repository.resolve(Array.from({ length: LIVE_CONTENT_BOUNDS.sources + 1 }, () => source), [own], signal), TypeError);
  await assert.rejects(item.repository.resolve([source], Array.from({ length: LIVE_CONTENT_BOUNDS.scopes + 1 }, () => own), signal), TypeError);
  const cancelled = new AbortController(); cancelled.abort(new Error('cancelled'));
  await assert.rejects(item.repository.resolve([source], [own], cancelled.signal), /cancelled/u);
  assert.equal(item.transactions(), 0);
  for (const timeout of [0, -1, Number.NaN, 1.5, LIVE_CONTENT_BOUNDS.timeoutMs + 1]) assert.throws(() => new LiveContentTargets(timeout), TypeError);
});

test('storage/lock failures, mid-flight cancellation and invalid target results fail closed and permit a fresh bounded retry', async () => {
  const controller = new AbortController();
  const cancelled = fixture([own], (index) => { if (index === 2) controller.abort(new Error('cancelled')); });
  await assert.rejects(cancelled.repository.resolve([source], [own], controller.signal), /cancelled/u);
  for (const rows of [[{ networkId: '9', siteId: '10' }], [{ networkId: '1', siteId: '0' }], [own, own]]) {
    const item = fixture(rows);
    await assert.rejects(item.repository.resolve([source], [own], new AbortController().signal));
  }
  let failing = true;
  const retry = fixture([own], () => { if (failing) throw new Error('storage or lock timeout'); });
  await assert.rejects(retry.repository.resolve([source], [own], new AbortController().signal), /storage or lock timeout/u);
  failing = false;
  assert.deepEqual(await retry.repository.resolve([source], [own], new AbortController().signal), [own]);
  assert.equal(retry.transactions(), 2);
});
