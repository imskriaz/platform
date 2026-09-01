import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient, QueryResult } from 'pg';
import {
  PostgreSQLMemberDirectoryRepository,
  memberPageFromRows,
  memberSearchPrefix,
} from './directory-repository.ts';

test('maps directory rows to the generated member page contract', () => {
  assert.deepEqual(memberPageFromRows([{
    id: '5',
    network_id: '2',
    display_name: 'Amina Rahman',
    member_slug: 'amina',
  }], '1', { limit: 100, offset: 0, search: '' }), {
    items: [{
      id: '5',
      network_id: '2',
      display_name: 'Amina Rahman',
      member_slug: 'amina',
    }],
    page: { limit: 100, offset: 0, total: 1 },
  });
});

test('rejects missing and unsafe member-directory totals', () => {
  assert.throws(() => memberPageFromRows([], undefined, { limit: 100, offset: 0, search: '' }));
  assert.throws(() => memberPageFromRows([], '9007199254740992', { limit: 100, offset: 0, search: '' }));
});

test('reads one privacy-safe effective membership set with escaped prefix search', async () => {
  const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
  await new PostgreSQLMemberDirectoryRepository().list({
    query: async (sql: string, values: readonly unknown[]) => {
      calls.push({ sql, values });
      return { rows: [{ id: null, total: '0' }] } as unknown as QueryResult;
    },
  } as unknown as PoolClient, { network_id: '8' } as never, { limit: 20, offset: 0, search: 'A_%' });

  assert.equal(calls.length, 1);
  assert.match(calls[0]?.sql ?? '', /effective_network_memberships\(\$1::BIGINT\)/u);
  assert.match(calls[0]?.sql ?? '', /membership\.membership_status = 'active'/u);
  assert.match(calls[0]?.sql ?? '', /account\.status = 'active'/u);
  assert.match(calls[0]?.sql ?? '', /ORDER BY display_name, id/u);
  assert.deepEqual(calls[0]?.values, ['8', 20, 0, 'a\\_\\%']);
  assert.equal(memberSearchPrefix('A\\_%'), 'a\\\\\\_\\%');
});
