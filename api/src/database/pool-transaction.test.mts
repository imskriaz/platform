import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import type { Pool } from 'pg';
import { assertTransactionContext, databasePool, withTransaction, withReadOnlyTransaction } from './pool.ts';

type PoolState = typeof globalThis & { platformDatabasePool?: Pool };

test('transaction context rejects malformed and orphaned tenant identifiers before pool access', () => {
  assert.throws(() => assertTransactionContext({ networkId: '0' }), /networkId/u);
  assert.throws(() => assertTransactionContext({ siteId: '9' }), /siteId requires networkId/u);
  assert.throws(() => assertTransactionContext({ networkId: '7', userId: 'abc' }), /userId/u);
  assert.doesNotThrow(() => assertTransactionContext({ networkId: '7', siteId: '9', userId: '11' }));
});

test('transaction authority flags reject PostgreSQL boolean coercion', () => {
  for (const name of ['platformAdmin', 'networkAdmin', 'siteAdmin', 'authentication',
    'notificationDelivery', 'notificationWorker', 'taskProducer', 'taskWorker', 'taskScheduler']) {
    for (const value of ['true', 'on', 1, null, { toString: () => 'true' }]) {
      assert.throws(() => assertTransactionContext({ [name]: value }), new RegExp(name, 'u'));
    }
    for (const value of [true, false, undefined]) {
      assert.doesNotThrow(() => assertTransactionContext({ [name]: value }));
    }
  }
});

async function fixture(execute: (events: string[], releases: boolean[]) => Promise<void>, hooks: Readonly<{
  connected?: () => void; query?: (statement: string, client: EventEmitter, values?: readonly unknown[]) => void | Promise<void>;
  acquired?: (client: EventEmitter) => void; released?: (client: EventEmitter) => void;
}> = {}): Promise<void> {
  const state = globalThis as PoolState;
  const previous = state.platformDatabasePool;
  const events: string[] = [];
  const releases: boolean[] = [];
  state.platformDatabasePool = { connect: async () => {
    events.push('CONNECT'); hooks.connected?.();
    const client = new EventEmitter();
    Object.assign(client, { query: async (sql: string, values?: readonly unknown[]) => {
      const statement = sql.trim().startsWith('SELECT set_config') ? 'CONTEXT' : sql;
      events.push(statement); await hooks.query?.(statement, client, values); return { rows: [] };
    }, release: (discard?: boolean) => { releases.push(discard === true); hooks.released?.(client); } });
    hooks.acquired?.(client);
    return client;
  } } as unknown as Pool;
  try { await execute(events, releases); }
  finally { if (previous === undefined) delete state.platformDatabasePool; else state.platformDatabasePool = previous; }
}

test('checkout preserves the admitted tenant, authority and cancellation guard', async () => {
  const controller = new AbortController();
  const context = { networkId: '7', siteId: '9', userId: '11', platformAdmin: false, signal: controller.signal };
  let settings: readonly unknown[] | undefined;
  await fixture(async (events, releases) => {
    await assert.rejects(withTransaction(context, async () => {
      controller.abort(new Error('admitted request cancelled'));
    }), /admitted request cancelled/u);
    assert.deepEqual(settings?.slice(0, 4), ['7', '9', '11', 'false']);
    assert.equal(events.includes('COMMIT'), false);
    assert.equal(events.at(-1), 'ROLLBACK');
    assert.deepEqual(releases, [false]);
  }, {
    connected: () => Object.assign(context, { networkId: '13', siteId: '15', userId: '17', platformAdmin: true,
      signal: new AbortController().signal }),
    query: (statement, _client, values) => { if (statement === 'CONTEXT') settings = values; },
  });
});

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

test('owning snapshots select repeatable read before scoped SQL and reject invalid isolation before acquisition', async () => {
  await fixture(async (events, releases) => {
    assert.equal(await withReadOnlyTransaction({ networkId: '7', siteId: '9', isolation: 'repeatable-read' }, async () => 'snapshot'), 'snapshot');
    assert.deepEqual(events, ['CONNECT', 'BEGIN ISOLATION LEVEL REPEATABLE READ', 'SET TRANSACTION READ ONLY', 'CONTEXT', 'COMMIT']);
    assert.deepEqual(releases, [false]);
  });
  await fixture(async (events, releases) => {
    await assert.rejects(withTransaction({ isolation: 'repeatable-read; COMMIT' } as unknown as Parameters<typeof withTransaction>[0], async () => 'unsafe'), /isolation/u);
    assert.deepEqual(events, []); assert.deepEqual(releases, []);
  });
  await fixture(async (events, releases) => {
    await assert.rejects(withTransaction({ isolation: 'repeatable-read' }, async () => { throw new Error('snapshot unavailable'); }), /snapshot unavailable/u);
    assert.deepEqual(events, ['CONNECT', 'BEGIN ISOLATION LEVEL REPEATABLE READ', 'CONTEXT', 'ROLLBACK']);
    assert.deepEqual(releases, [false]);
  });
});

test('checked-out connection failure keeps callback ownership until settlement and permits a fresh transaction', async () => {
  let acquired: EventEmitter | undefined;
  const error = new Error('protected_connection_failure');
  let settle!: () => void;
  const settled = new Promise<void>((resolve) => { settle = resolve; });
  let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  let releasedClient: EventEmitter | undefined;
  await fixture(async (events, releases) => {
    const operation = withTransaction({}, async () => { entered(); await settled; return 'uncommitted'; });
    await started;
    acquired!.emit('error', error);
    acquired!.emit('error', new Error('later_connection_failure'));
    assert.deepEqual(releases, []);
    const rejection = assert.rejects(operation, (failure) => failure === error);
    settle(); await rejection;
    assert.equal(events.includes('COMMIT'), false);
    assert.equal(events.at(-1), 'ROLLBACK'); assert.deepEqual(releases, [true]);
    assert.equal(acquired!.listenerCount('error'), 0);
    assert.equal(await withTransaction({}, async () => 'fresh'), 'fresh');
    assert.deepEqual(releases, [true, false]);
    assert.equal(releasedClient!.listenerCount('error'), 0);
  }, { acquired: (client) => { acquired = client; }, released: (client) => { releasedClient = client; assert.equal(client.listenerCount('error'), 1); } });
});

test('connection errors fence setup and report COMMIT uncertainty without pretending to roll it back', async () => {
  for (const phase of ['BEGIN', 'SET TRANSACTION READ ONLY', 'CONTEXT', 'COMMIT']) {
    const error = new Error(`connection failed during ${phase}`);
    let invoked = false;
    await fixture(async (events, releases) => {
      await assert.rejects(withReadOnlyTransaction({}, async () => { invoked = true; return 'result'; }), (failure) => failure === error);
      assert.equal(invoked, phase === 'COMMIT');
      assert.equal(events.includes('ROLLBACK'), phase !== 'COMMIT');
      assert.deepEqual(releases, [true]);
    }, { query: (statement, client) => { if (statement === phase) client.emit('error', error); } });
  }
});

test('cancellation plus connection failure preserves cancellation and listener handoff during release', async () => {
  const controller = new AbortController(); const cancelled = new Error('cancelled');
  let client: EventEmitter | undefined;
  const idleListener = () => {};
  await fixture(async (_events, releases) => {
    await assert.rejects(withTransaction({ signal: controller.signal }, async () => { controller.abort(cancelled); client!.emit('error', new Error('connection lost')); }), (error) => error === cancelled);
    assert.deepEqual(releases, [true]); assert.equal(client!.listenerCount('error'), 1);
    assert.doesNotThrow(() => client!.emit('error', new Error('idle failure')));
    client!.removeListener('error', idleListener);
  }, { acquired: (value) => { client = value; }, released: (value) => { value.on('error', idleListener); value.emit('error', new Error('release failure')); } });
});

test('acquisition failure never admits a transaction and rollback/release errors preserve its original failure', async () => {
  const error = new Error('original failure');
  await fixture(async (events, releases) => {
    await assert.rejects(withTransaction({}, async () => 'not admitted'), (failure) => failure === error);
    assert.deepEqual(events, ['CONNECT']); assert.deepEqual(releases, []);
  }, { connected: () => { throw error; } });
  const previousError = console.error; const diagnostics: unknown[][] = [];
  console.error = (...values: unknown[]) => { diagnostics.push(values); };
  let client: EventEmitter | undefined;
  try {
    await fixture(async (events, releases) => {
      await assert.rejects(withTransaction({}, async () => { throw error; }), (failure) => failure === error);
      assert.equal(events.at(-1), 'ROLLBACK'); assert.deepEqual(releases, [true]);
      assert.equal(client!.listenerCount('error'), 0);
      assert.equal(diagnostics.length, 2);
      assert.equal(diagnostics.flat().some((value) => value instanceof Error), false);
    }, { acquired: (value) => { client = value; }, query: (statement, value) => { if (statement === 'ROLLBACK') { value.emit('error', new Error('rollback connection failure')); throw new Error('rollback query failed'); } }, released: () => { throw new Error('release handler failed'); } });
  } finally { console.error = previousError; }
  await fixture(async (_events, releases) => {
    await assert.rejects(withTransaction({}, async () => 'committed'), /release handler failed/u);
    assert.deepEqual(releases, [false]);
  }, { released: () => { throw new Error('release handler failed'); } });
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
