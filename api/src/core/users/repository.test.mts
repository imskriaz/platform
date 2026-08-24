import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient, QueryResult } from 'pg';
import { UserDirectoryRepository, userPageFromRows } from './repository.ts';

test('maps directory rows to the generated user page contract', () => {
  assert.deepEqual(userPageFromRows([{
    id: '5',
    network_id: '2',
    display_name: 'Amina Rahman',
    member_slug: 'amina',
    status: 'active',
  }], '1', { limit: 100, offset: 0 }), {
    items: [{
      id: '5',
      network_id: '2',
      display_name: 'Amina Rahman',
      member_slug: 'amina',
      role: 'user',
      status: 'active',
    }],
    page: { limit: 100, offset: 0, total: 1 },
  });
});

test('rejects missing and unsafe directory totals', () => {
  assert.throws(() => userPageFromRows([], undefined, { limit: 100, offset: 0 }));
  assert.throws(() => userPageFromRows([], '9007199254740992', { limit: 100, offset: 0 }));
});

test('directory reads one deduplicated effective membership set', async () => {
  const calls: string[] = [];
  await new UserDirectoryRepository().list({
    query: async (sql: string) => {
      calls.push(sql);
      return { rows: [{ id: null, total: '0' }] } as unknown as QueryResult;
    },
  } as unknown as PoolClient, { network_id: '8' } as never, { limit: 20, offset: 0 });

  assert.ok(calls.every((sql) => sql.includes('effective_network_memberships($1::BIGINT)')));
  assert.ok(calls.every((sql) => sql.includes("account.status = 'active'")));
  assert.equal(calls.length, 1);
  assert.match(calls[0] ?? '', /\$1::TEXT AS network_id/u);
  assert.match(calls[0] ?? '', /WITH visible AS MATERIALIZED/u);
});
