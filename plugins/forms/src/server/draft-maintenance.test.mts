import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { deleteExpiredFormDrafts } from './draft-maintenance.ts';

test('expiry cleanup skips busy owners and deletes only after the shared owner mutex in a fresh statement', async () => {
  const deleted: string[] = []; const attempts: string[] = [];
  const controller = new AbortController();
  const client = { query: async (sql: string, values: unknown[]) => {
    if (sql.includes('SELECT id::TEXT')) return { rows: [{ id: '1', network_id: '3', site_id: '31', owner_user_id: '101' }, { id: '2', network_id: '3', site_id: '31', owner_user_id: '102' }] };
    if (sql.includes('pg_try_advisory')) { attempts.push(String(values[0])); return { rows: [{ acquired: String(values[0]).endsWith(':102') }] }; }
    if (sql.includes('DELETE')) { assert.match(sql, /expires_at <= NOW\(\)/u); deleted.push(String(values[0])); return { rows: [] }; }
    throw new Error('Unexpected cleanup query');
  } } as unknown as PoolClient;
  await deleteExpiredFormDrafts(client, controller.signal);
  assert.deepEqual(attempts, ['form-draft:3:31:101', 'form-draft:3:31:102']); assert.deepEqual(deleted, ['2']);
  controller.abort(new Error('Cancelled'));
  await assert.rejects(deleteExpiredFormDrafts(client, controller.signal), /Cancelled/u);
});
