import assert from 'node:assert/strict';
import test from 'node:test';
import type { Pool } from 'pg';
import { assertTransactionContext, databasePool, withTransaction, withReadOnlyTransaction } from './pool.ts';

type PoolState = typeof globalThis & { platformDatabasePool?: Pool };

test('transaction context rejects malformed and orphaned tenant identifiers before pool access', () => {
  assert.throws(() => assertTransactionContext({ networkId: '0' }), /networkId/u);
  assert.throws(() => assertTransactionContext({ siteId: '9' }), /siteId requires networkId/u);
  assert.throws(() => assertTransactionContext({ networkId: '7', userId: 'abc' }), /userId/u);
  assert.doesNotThrow(() => assertTransactionContext({ networkId: '7', siteId: '9', userId: '11' }));
});

async function fixture(execute: (events: string[], releases: boolean[]) => Promise<void>, hooks: Readonly<{
  connected?: () => void; query?: (statement: string) => void | Promise<void>;
}> = {}): Promise<void> {
  const state = globalThis as PoolState;
  const previous = state.platformDatabasePool;
  const events: string[] = [];
  const releases: boolean[] = [];
  state.platformDatabasePool = { connect: async () => {
    events.push('CONNECT'); hooks.connected?.();
    return { query: async (sql: string) => {
      const statement = sql.trim().startsWith('SELECT set_config') ? 'CONTEXT' : sql;
      events.push(statement); await hooks.query?.(statement); return { rows: [] };
    }, release: (discard?: boolean) => { releases.push(discard === true); } };
  } } as unknown as Pool;
  try { await execute(events, releases); }
  finally { if (previous === undefined) delete state.platformDatabasePool; else state.platformDatabasePool = previous; }
}

test('transaction commit and read-only behavior keep existing context and release a clean connection', async () => {
  await fixture(async (events, releases) => {
    assert.equal(await withTransaction({ userId: '1' }, async () => 'saved'), 'saved');
    assert.deepEqual(events, ['CONNECT', 'BEGIN', 'CONTEXT', 'COMMIT']);
    assert.deepEqual(releases, [false]);
  });
  await fixture(async (events, releases) => {
    assert.equal(await withReadOnlyTransaction({}, async () => 'read'), 'read');
    assert.deepEqual(events, ['CONNECT', 'BEGIN', 'SET TRANSACTION READ ONLY', 'CONTEXT', 'COMMIT']);
    assert.deepEqual(releases, [false]);
  });
});

test('pre-aborted transactions do not acquire a connection; cancellation during acquisition does not issue BEGIN', async () => {
  const controller = new AbortController(); controller.abort(new Error('cancelled'));
  await fixture(async (events, releases) => {
    await assert.rejects(withTransaction({ signal: controller.signal }, async () => true), /cancelled/u);
    assert.deepEqual(events, []); assert.deepEqual(releases, []);
  });
  const pending = new AbortController();
  await fixture(async (events, releases) => {
    await assert.rejects(withTransaction({ signal: pending.signal }, async () => true), /cancelled/u);
    assert.deepEqual(events, ['CONNECT']); assert.deepEqual(releases, [false]);
  }, { connected: () => pending.abort(new Error('cancelled')) });
});

test('cancellation after initialization rolls back before starting the next transaction phase', async () => {
  for (const cancelledAt of ['BEGIN', 'SET TRANSACTION READ ONLY', 'CONTEXT']) {
    const controller = new AbortController();
    let invoked = false;
    await fixture(async (events, releases) => {
      await assert.rejects(withReadOnlyTransaction({ signal: controller.signal }, async () => { invoked = true; return true; }), /cancelled/u);
      assert.equal(invoked, false); assert.equal(events.at(-1), 'ROLLBACK');
      assert.equal(events.includes('COMMIT'), false); assert.deepEqual(releases, [false]);
      if (cancelledAt !== 'CONTEXT') assert.equal(events.includes('CONTEXT'), false);
    }, { query: (statement) => { if (statement === cancelledAt) controller.abort(new Error('cancelled')); } });
  }
});

test('the trusted monotonic guard prevents COMMIT after an expired callback and permits a fresh retry', async () => {
  let expired = false;
  const assertActive = () => { if (expired) throw new Error('deadline expired'); };
  await fixture(async (events, releases) => {
    await assert.rejects(withTransaction({ assertActive }, async () => { expired = true; return 'uncommitted'; }), /deadline expired/u);
    assert.equal(events.at(-1), 'ROLLBACK'); assert.equal(events.includes('COMMIT'), false);
    expired = false;
    assert.equal(await withTransaction({ assertActive }, async () => 'recovered'), 'recovered');
    assert.deepEqual(releases, [false, false]);
  });
});

test('expiry during COMMIT returns an uncertain error and never pretends a committed result rolled back', async () => {
  const controller = new AbortController();
  let durable = false;
  await fixture(async (events, releases) => {
    await assert.rejects(withTransaction({ signal: controller.signal }, async () => 'saved'), /commit response expired/u);
    assert.equal(durable, true);
    assert.equal(events.includes('ROLLBACK'), false);
    assert.deepEqual(releases, [false]);
  }, { query: (statement) => { if (statement === 'COMMIT') { durable = true; controller.abort(new Error('commit response expired')); } } });
});

test('a failed BEGIN is uncertain until cleanup and a failed rollback discards the connection without raw diagnostics', async () => {
  await fixture(async (events, releases) => {
    await assert.rejects(withTransaction({}, async () => true), /begin failed/u);
    assert.equal(events.at(-1), 'ROLLBACK'); assert.deepEqual(releases, [false]);
  }, { query: (statement) => { if (statement === 'BEGIN') throw new Error('begin failed'); } });
  const previousError = console.error;
  const diagnostics: unknown[][] = [];
  console.error = (...values: unknown[]) => { diagnostics.push(values); };
  try {
    await fixture(async (_events, releases) => {
      await assert.rejects(withTransaction({}, async () => { throw new Error('owner write failed'); }), /owner write failed/u);
      assert.deepEqual(releases, [true]);
      assert.equal(diagnostics.length, 1);
      assert.equal(JSON.stringify(diagnostics).includes('protected_fixture_secret'), false);
      assert.equal(diagnostics.flat().some((value) => value instanceof Error), false);
    }, { query: (statement) => { if (statement === 'ROLLBACK') throw new Error('protected_fixture_secret'); } });
  } finally { console.error = previousError; }
});

test('idle pool errors emit a fixed diagnostic without credentials, details or raw Error objects', async () => {
  const state = globalThis as PoolState;
  const previousPool = state.platformDatabasePool;
  const previousURL = process.env.DATABASE_URL;
  const previousError = console.error;
  const diagnostics: unknown[][] = [];
  let pool: Pool | undefined;
  delete state.platformDatabasePool;
  process.env.DATABASE_URL = 'postgres://fixture@127.0.0.1:1/fixture';
  console.error = (...values: unknown[]) => { diagnostics.push(values); };
  try {
    pool = databasePool();
    pool.emit('error', new Error('protected_fixture_secret'));
    assert.equal(diagnostics.length, 1);
    assert.equal(JSON.stringify(diagnostics).includes('protected_fixture_secret'), false);
    assert.equal(diagnostics.flat().some((value) => value instanceof Error), false);
  } finally {
    await pool?.end();
    if (previousPool === undefined) delete state.platformDatabasePool; else state.platformDatabasePool = previousPool;
    if (previousURL === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previousURL;
    console.error = previousError;
  }
});
