import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { PostgreSQLFormsRepository } from './repository.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';

test('draft summaries count in SQL and never fetch resume secrets or answer values', async () => {
  const calls: string[] = [];
  const time = new Date('2026-10-06T00:00:00Z');
  const client = { query: async (sql: string, values: unknown[]) => {
    calls.push(sql);
    if (sql.includes('SELECT form.id::TEXT')) return { rows: [{ id: '7' }] };
    assert.deepEqual(values.slice(0, 4), ['3', '31', '7', '%\\_\\%%']);
    assert.match(sql, /expires_at > clock_timestamp\(\)/u);
    assert.doesNotMatch(sql, /draft_key_hash/u);
    return { rows: sql.includes('COUNT(*)') ? [{ total: '1' }] : [{ id: '9', owner_user_id: '101', draft_revision: 'A'.repeat(43), answer_count: '2', expires_at: time, updated_at: time }] };
  } } as unknown as PoolClient;
  const repo = new PostgreSQLFormsRepository({} as never, async (_context, operation) => operation(client));
  const result = await repo.listDrafts({ network_id: '3', site_id: '31' } as TenantContext, { transactionContext: { networkId: '3', siteId: '31', siteAdmin: true } }, '7', { limit: 20, offset: 0, search: '_%' });
  assert.equal(result.page.total, 1);
  assert.equal(result.items[0]?.answer_count, 2);
  assert.deepEqual(Object.keys(result.items[0]!).sort(), ['answer_count', 'expires_at', 'id', 'owner_user_id', 'revision', 'updated_at']);
  assert.match(calls[2]!, /jsonb_array_length\(draft_answers\)/u);
});
