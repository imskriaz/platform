import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import pg from 'pg';
import { createMarketDatabase } from './database.ts';
import { createMarketplaceDiagnostics, type MarketplaceDiagnosticRecord } from './diagnostics.ts';
import { createMarketTenantResolver } from './server.ts';
import type { MarketplaceDatabaseClient } from './types.ts';

const environment = { DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused' };

test('independent lazy database owners never close each other and capture their own configuration', async () => {
  const first = createMarketDatabase(environment);
  const second = createMarketDatabase(environment);
  const firstPool = first.pool();
  const secondPool = second.pool();
  assert.notEqual(firstPool, secondPool);
  await first.close();
  assert.throws(() => first.pool(), /closed/u);
  assert.equal(second.pool(), secondPool);
  await second.close();
});

test('closing a never-opened owner is terminal without creating any pool', async () => {
  const owner = createMarketDatabase({});
  const closed = owner.close();
  assert.equal(owner.close(), closed);
  await closed;
  assert.throws(() => owner.pool(), /closed/u);
  await assert.rejects(owner.transaction({}, async () => 'unreachable'), /closed/u);
});

test('failed disposal cannot reopen the pool and every close observes the same rejection', async (context) => {
  const owner = createMarketDatabase(environment);
  const pool = owner.pool();
  const error = new Error('pool.end failed');
  let calls = 0;
  context.mock.method(pool, 'end', async () => { calls += 1; throw error; });
  const closed = owner.close();
  assert.equal(owner.close(), closed);
  await assert.rejects(closed, (failure) => failure === error);
  await assert.rejects(owner.close(), (failure) => failure === error);
  assert.equal(calls, 1);
  assert.throws(() => owner.pool(), /closed/u);
});

test('transaction retains local tenant authority, rollback, and client release with owner admission', async (context) => {
  const owner = createMarketDatabase(environment);
  const pool = owner.pool();
  const queries: { sql: string; values?: readonly unknown[] }[] = [];
  let released = 0;
  const client = Object.assign(new EventEmitter(), { query: async (sql: string, values?: readonly unknown[]) => { queries.push({ sql, values }); return { rows: [] }; }, release: () => { released += 1; } });
  context.mock.method(pool, 'connect', async () => client);
  try {
    assert.equal(await owner.transaction({ networkId: '3', siteId: '7', userId: '9', authentication: true }, async () => 'committed'), 'committed');
    assert.equal(queries[0]?.sql, 'BEGIN');
    assert.match(queries[1]!.sql, /set_config\('app.network_id', \$1, true\)/u);
    assert.deepEqual(queries[1]!.values, ['3', '7', '9', 'false', 'false', 'true', '', 'developer']);
    assert.equal(queries[2]?.sql, 'COMMIT');
    await assert.rejects(owner.transaction({}, async () => { throw new Error('mutation failed'); }), /mutation failed/u);
    assert.equal(queries.at(-1)?.sql, 'ROLLBACK');
    assert.equal(released, 2);
  } finally {
    await owner.close();
  }
});

test('owner captures the validated eligibility key and refuses invalid configuration before a pool exists', async (context) => {
  assert.throws(() => createMarketDatabase({ MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY: 'INVALID KEY' }), /MEMBER_TYPE_KEY/u);
  const configured = { ...environment, MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY: 'publisher' };
  const owner = createMarketDatabase(configured);
  configured.MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY = 'changed';
  const queries: { sql: string; values?: readonly unknown[] }[] = [];
  const client = Object.assign(new EventEmitter(), { query: async (sql: string, values?: readonly unknown[]) => { queries.push({ sql, values }); return { rows: [] }; }, release: () => {} });
  context.mock.method(owner.pool(), 'connect', async () => client);
  try {
    await owner.transaction({}, async () => undefined);
    assert.match(queries[1]!.sql, /set_config\('app.marketplace_submitter_member_type_key', \$8, true\)/u);
    assert.equal(queries[1]!.values?.[7], 'publisher');
  } finally { await owner.close(); }
});

test('transaction failure matrix preserves the first failure, safely releases once and permits a fresh transaction', async (context) => {
  for (const phase of ['BEGIN', 'context', 'operation', 'COMMIT', 'ROLLBACK'] as const) {
    const owner = createMarketDatabase(environment, () => { throw new Error('unavailable diagnostic sink'); });
    const failure = new Error(`first ${phase} failure`);
    const queries: string[] = [];
    const releases: (Error | undefined)[] = [];
    let first = true;
    const client = Object.assign(new EventEmitter(), {
      query: async (sql: string) => {
        queries.push(sql);
        if (first && phase === 'ROLLBACK' && sql === 'ROLLBACK') throw new Error('secondary rollback failure');
        if (first && (sql === phase || (phase === 'context' && sql.includes('set_config')))) throw failure;
        return { rows: [] };
      },
      release: (error?: Error) => { releases.push(error); },
    });
    context.mock.method(owner.pool(), 'connect', async () => client);
    try {
      await assert.rejects(owner.transaction({}, async () => {
        if (phase === 'operation' || phase === 'ROLLBACK') throw failure;
        return 'unreachable';
      }), (error: unknown) => error === failure);
      assert.equal(releases.length, 1, phase);
      assert.equal(releases[0] instanceof Error, phase === 'BEGIN' || phase === 'ROLLBACK', phase);
      assert.equal(queries.includes('ROLLBACK'), phase !== 'BEGIN', phase);
      assert.equal(client.listenerCount('error'), 0);
      first = false;
      assert.equal(await owner.transaction({}, async () => 'recovered'), 'recovered');
      assert.equal(releases.length, 2);
      assert.equal(releases[1], undefined);
    } finally { await owner.close(); }
  }
});

test('failed connection acquisition admits no operation, and release failure cannot replace the operation failure', async (context) => {
  const owner = createMarketDatabase(environment, () => { throw new Error('sink unavailable'); });
  const connectFailure = new Error('connect failed');
  context.mock.method(owner.pool(), 'connect', async () => { throw connectFailure; });
  try {
    await assert.rejects(owner.transaction({}, async () => assert.fail('operation admitted without a client')), (error: unknown) => error === connectFailure);
    const original = new Error('operation failed');
    const releaseFailure = new Error('release failed');
    let released = 0;
    const client = Object.assign(new EventEmitter(), {
      query: async () => ({ rows: [] }),
      release: () => { released += 1; throw releaseFailure; },
    });
    context.mock.method(owner.pool(), 'connect', async () => client);
    await assert.rejects(owner.transaction({}, async () => { throw original; }), (error: unknown) => error === original);
    assert.equal(released, 1);
    assert.equal(client.listenerCount('error'), 0);
    await assert.rejects(owner.transaction({}, async () => 'committed'), (error: unknown) => error === releaseFailure);
    assert.equal(released, 2);
  } finally { await owner.close(); }
});

test('checked-out connection failure cannot be swallowed into success and blocks subsequent queries', async (context) => {
  const owner = createMarketDatabase(environment, createMarketplaceDiagnostics(() => Promise.reject(new Error('sink unavailable'))));
  const connectionFailure = new Error('private connection failure');
  const queries: string[] = [];
  const releases: (Error | undefined)[] = [];
  const client = Object.assign(new EventEmitter(), {
    query: async (sql: string) => { queries.push(sql); return { rows: [] }; },
    release: (error?: Error) => { releases.push(error); },
  });
  context.mock.method(owner.pool(), 'connect', async () => client);
  try {
    await assert.rejects(owner.transaction({}, async (port) => {
      client.emit('error', connectionFailure);
      await assert.rejects(port.query('SELECT forbidden_late_write'), (error: unknown) => error === connectionFailure);
      return 'must not commit';
    }), (error: unknown) => error === connectionFailure);
    assert.equal(queries.length, 2);
    assert.ok(releases[0] instanceof Error);
    assert.equal(releases.length, 1);
    assert.equal(client.listenerCount('error'), 0);
    await new Promise<void>((resolve) => setImmediate(resolve));
  } finally { await owner.close(); }
});

test('read timeout retires the transaction client even when the operation swallows its query failure', async (context) => {
  const owner = createMarketDatabase(environment);
  const timeout = new Error('Query read timeout');
  const queries: string[] = [];
  const releases: (Error | undefined)[] = [];
  const client = Object.assign(new EventEmitter(), {
    query: async (sql: string) => {
      queries.push(sql);
      if (sql === 'SELECT blocked') throw timeout;
      return { rows: [] };
    },
    release: (error?: Error) => { releases.push(error); },
  });
  context.mock.method(owner.pool(), 'connect', async () => client);
  try {
    await assert.rejects(owner.transaction({}, async (port) => {
      await assert.rejects(port.query('SELECT blocked'), (error: unknown) => error === timeout);
      return 'must not commit';
    }), (error: unknown) => error === timeout);
    assert.ok(!queries.includes('COMMIT') && !queries.includes('ROLLBACK'));
    assert.ok(releases[0] instanceof Error);
    assert.equal(releases.length, 1);
  } finally { await owner.close(); }
});

test('native pg read timeout bounds a stalled tenant lookup, retires its client and permits revalidation', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const owner = createMarketDatabase(environment);
  const pool = owner.pool();
  const queryTimeout = pool.options.query_timeout;
  assert.equal(queryTimeout, 10_000);
  assert.ok(queryTimeout! < Number(pool.options.statement_timeout));
  const stalled = Object.assign(new pg.Client({ query_timeout: queryTimeout }), {
    release: (error?: Error) => { retired = error; void stalled.end(); },
  });
  let retired: Error | undefined;
  let connects = 0;
  const tenant = { network_id: '2', site_id: '3' };
  const recovered = Object.assign(new EventEmitter(), {
    query: (_sql: string, _values: unknown, callback: (error: Error | null, result: { rows: typeof tenant[] }) => void) => callback(null, { rows: [tenant] }),
    release: () => {},
  });
  context.mock.method(pool, 'connect', (callback: (error: Error | undefined, client: unknown) => void) => {
    connects += 1;
    callback(undefined, connects === 1 ? stalled : recovered);
  });
  const resolveTenant = createMarketTenantResolver(async () => (await pool.query<typeof tenant>('SELECT tenant')).rows[0]!);
  try {
    const first = resolveTenant();
    assert.equal(resolveTenant(), first);
    const rejected = assert.rejects(first, /Query read timeout/u);
    await Promise.resolve();
    context.mock.timers.tick(queryTimeout!);
    await rejected;
    assert.ok(retired instanceof Error);
    assert.equal(connects, 1);
    assert.deepEqual(await resolveTenant(), tenant);
    assert.equal(connects, 2);
    assert.equal(owner.pool(), pool);
  } finally { await owner.close(); }
});

test('idle pool errors report fixed records without private connection data and tolerate a failed sink', async () => {
  const records: MarketplaceDiagnosticRecord[] = [];
  const owner = createMarketDatabase(environment, createMarketplaceDiagnostics((record) => { records.push(record); }));
  try {
    owner.pool().emit('error', new Error('postgres://secret:password@host/private_account'));
    assert.deepEqual(records, [{ service: 'platform-marketplace', event: 'pool_failed', level: 'error' }]);
    assert.ok(!JSON.stringify(records).includes('password'));
  } finally { await owner.close(); }
  const failedSink = createMarketDatabase(environment, () => { throw new Error('secret sink failure'); });
  try { assert.doesNotThrow(() => failedSink.pool().emit('error', new Error('private pool failure'))); }
  finally { await failedSink.close(); }
});

test('escaped transaction ports expire before commit or rollback and cannot query a reused foreign client', async (context) => {
  const owner = createMarketDatabase(environment);
  let beginCommit!: () => void;
  const committing = new Promise<void>((resolve) => { beginCommit = resolve; });
  let finishCommit!: () => void;
  const commit = new Promise<void>((resolve) => { finishCommit = resolve; });
  const queries: { sql: string; values?: readonly unknown[] }[] = [];
  let releases = 0;
  let holdCommit = true;
  const client = Object.assign(new EventEmitter(), {
    query: async (sql: string, values?: readonly unknown[]) => {
      queries.push({ sql, values });
      if (sql === 'COMMIT' && holdCommit) { beginCommit(); await commit; }
      return { rows: [] };
    },
    release: () => { releases += 1; },
  });
  context.mock.method(owner.pool(), 'connect', async () => client);
  let committedPort: MarketplaceDatabaseClient | undefined;
  let failedPort: MarketplaceDatabaseClient | undefined;
  try {
    const first = owner.transaction({ userId: '7' }, async (port) => { committedPort = port; return 'completed'; });
    await committing;
    assert.ok(committedPort);
    const pendingQueryCount = queries.length;
    await assert.rejects(committedPort.query('SELECT stale_during_commit'), /no longer active/u);
    assert.equal(queries.length, pendingQueryCount);
    assert.equal(releases, 0);
    holdCommit = false;
    finishCommit();
    assert.equal(await first, 'completed');
    assert.equal(releases, 1);
    const original = new Error('callback failed');
    await assert.rejects(owner.transaction({ userId: '9' }, async (port) => { failedPort = port; throw original; }), (error: unknown) => error === original);
    assert.ok(failedPort);
    assert.equal(queries.at(-1)?.sql, 'ROLLBACK');
    const staleQueryCount = queries.length;
    await assert.rejects(committedPort.query('SELECT stale_after_commit'), /no longer active/u);
    await assert.rejects(failedPort.query('SELECT stale_after_rollback'), /no longer active/u);
    assert.equal(queries.length, staleQueryCount);
    await owner.transaction({ userId: '11' }, async (foreignPort) => {
      const foreignQueryCount = queries.length;
      await assert.rejects(committedPort!.query('SELECT stale_foreign_commit'), /no longer active/u);
      await assert.rejects(failedPort!.query('SELECT stale_foreign_rollback'), /no longer active/u);
      assert.equal(queries.length, foreignQueryCount);
      await foreignPort.query('SELECT current_foreign_actor');
    });
    assert.equal(releases, 3);
    assert.equal(client.listenerCount('error'), 0);
    assert.deepEqual(queries.filter((query) => query.sql.includes('set_config')).map((query) => query.values?.[2]), ['7', '9', '11']);
  } finally { finishCommit(); await owner.close(); }
});
