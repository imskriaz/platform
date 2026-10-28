import assert from 'node:assert/strict';
import test from 'node:test';
import { readPlatformIdentity } from './identity.ts';

test('reads the selected Platform Site identity without duplicating URL state', async () => {
  const statements: string[] = [];
  const client = { query: async (sql: string, values?: unknown[]) => {
    statements.push(sql);
    if (sql.startsWith('SELECT site_id')) return { rows: [{ site_id: '31', network_id: '3', url: 'https://saved.example', revision: 'r1' }] };
    return { rows: [], values, rowCount: 0 };
  } };
  assert.deepEqual(await readPlatformIdentity(client as never), { site_id: '31', network_id: '3', url: 'https://saved.example', revision: 'r1' });
  assert.equal(statements.length, 1);
});
