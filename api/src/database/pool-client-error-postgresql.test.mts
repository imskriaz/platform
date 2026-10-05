import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { closeDatabasePool, withReadOnlyTransaction } from './pool.ts';

test('PostgreSQL checked-out idle timeout rejects safely and a fresh transaction recovers', {
  skip: process.env.DATABASE_URL ? false : 'PostgreSQL is required for checked-out connection failure acceptance.',
  timeout: 15_000,
}, async () => {
  try {
    await assert.rejects(withReadOnlyTransaction({ authentication: true }, async (client) => {
      await client.query("SET LOCAL idle_in_transaction_session_timeout = '100ms'");
      await delay(300);
      return 'uncommitted';
    }), (error: unknown) => error instanceof Error && /idle-in-transaction timeout|Connection terminated|not queryable/iu.test(error.message));
    assert.equal(await withReadOnlyTransaction({ authentication: true }, async (client) => {
      const result = await client.query<{ ready: number }>('SELECT 1 AS ready');
      return result.rows[0]?.ready;
    }), 1);
  } finally {
    await closeDatabasePool();
  }
});
