import assert from 'node:assert/strict';
import test from 'node:test';
import { PasswordAttemptLimiter, PostgresPasswordAttemptLimiter, passwordRequestClientKey } from './rate-limit.ts';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';

test('bounds password attempts by both Site and request client without storing unbounded history', () => {
  let now = 1_000;
  const limiter = new PasswordAttemptLimiter(3, 1_000, 2, 5_000, { now: () => now });

  assert.equal(limiter.consume('31', '192.0.2.1').allowed, true);
  assert.equal(limiter.consume('31', '192.0.2.1').allowed, true);
  assert.deepEqual(limiter.consume('31', '192.0.2.1'), { allowed: false, retryAfterSeconds: 5 });
  assert.equal(limiter.consume('31', '192.0.2.2').allowed, false);

  now += 1_001;
  assert.equal(limiter.consume('31', '192.0.2.2').allowed, true);
  assert.equal(limiter.consume('32', '192.0.2.1').allowed, true);
});

test('uses only bounded syntactically valid forwarding addresses as the client partition', () => {
  assert.equal(passwordRequestClientKey(new Request('https://example.test', {
    headers: { 'x-forwarded-for': '192.0.2.10, 10.0.0.1' },
  })), '192.0.2.10');
  assert.equal(passwordRequestClientKey(new Request('https://example.test', {
    headers: { 'x-forwarded-for': 'attacker-controlled', 'x-real-ip': '2001:db8::1' },
  })), '2001:db8::1');
  assert.equal(passwordRequestClientKey(new Request('https://example.test')), 'unattributed');
});

test('shares atomic site and client admission through PostgreSQL bucket updates', async () => {
  const queries: { sql: string; values: readonly unknown[] }[] = [];
  const runner = async (_context: unknown, operation: (client: { query: (sql: string, values: readonly unknown[]) => Promise<{ rows: unknown[] }> }) => Promise<unknown>) => {
    let count = 0;
    const client = { query: async (sql: string, values: readonly unknown[]) => {
      queries.push({ sql, values });
      if (sql.includes('WITH candidates')) return { rows: [] };
      if (sql.includes('AS available')) return { rows: [{ available: true }] };
      count += 1;
      return { rows: [{ window_started_at: new Date(1_000), request_count: count }] };
    } };
    return await operation(client);
  };
  const limiter = new PostgresPasswordAttemptLimiter(runner as never, 3, 1_000, 2, 5_000, { now: () => 1_000 });
  assert.deepEqual(await limiter.consume('31', '192.0.2.1', '3'), { allowed: true, retryAfterSeconds: 0 });
  assert.equal(queries.length, 4);
  assert.match(queries[0]!.sql, /runtime_rate_limit_buckets/u);
  assert.equal(queries[0]!.values[0], '31');
  assert.match(String(queries.at(-1)!.values[1]), /^[0-9a-f]{64}$/u);
});

// This is a deterministic row simulator, not PostgreSQL concurrency/RLS proof.
// Assert the SQL's atomic transition as well as exercising the returned rows.
function simulatedPostgresBuckets() {
  const rows = new Map<string, { window_started_at: Date; request_count: number }>();
  const contexts: TransactionContext[] = [];
  const queries: { sql: string; values: readonly unknown[] }[] = [];
  const runTransaction = async <T,>(context: TransactionContext, operation: (client: PoolClient) => Promise<T>): Promise<T> => {
    contexts.push(context);
    const client = { query: async (sql: string, values: readonly unknown[]) => {
      queries.push({ sql, values });
      if (sql.includes('WITH candidates')) {
        const [siteId, siteBucket, cutoff, maximum, batch, clientBucket] = values as [string, string, string, number, number, string];
        const candidates = [...rows.entries()].filter(([key]) => key.startsWith(`${siteId}:`))
          .sort(([left], [right]) => left.localeCompare(right)).slice(0, maximum);
        const expired = candidates.filter(([key, row]) => key !== `${siteId}:${siteBucket}` && key !== `${siteId}:${clientBucket}`
          && row.window_started_at.getTime() <= new Date(cutoff).getTime()).slice(0, batch);
        for (const [key] of expired) rows.delete(key);
        return { rows: [] };
      }
      if (sql.includes('AS available')) {
        const [siteId, bucketKey, maximum] = values as [string, string, number];
        return { rows: [{ available: rows.has(`${siteId}:${bucketKey}`)
          || [...rows.keys()].filter(key => key.startsWith(`${siteId}:`)).length < maximum }] };
      }
      assert.match(sql, /ON CONFLICT \(site_id, bucket_key\) DO UPDATE/u);
      assert.match(sql, /WHEN runtime_rate_limit_buckets\.request_count <= \$5::INTEGER\s+THEN runtime_rate_limit_buckets\.request_count \+ 1/u);
      assert.match(sql, /ELSE runtime_rate_limit_buckets\.request_count/u);
      assert.match(sql, /RETURNING window_started_at, request_count/u);
      const [siteId, bucketKey, timestamp, windowMs, limit] = values as [string, string, string, number, number];
      const key = `${siteId}:${bucketKey}`;
      const now = new Date(timestamp);
      const previous = rows.get(key);
      const row = !previous || previous.window_started_at.getTime() <= now.getTime() - windowMs
        ? { window_started_at: now, request_count: 1 }
        : { ...previous, request_count: Math.min(previous.request_count + 1, limit + 1) };
      rows.set(key, row);
      return { rows: [row] };
    } } as unknown as PoolClient;
    return operation(client);
  };
  return { runTransaction, rows, contexts, queries };
}

test('PostgreSQL site admission rejects limit+1 and sustained attempts until exact window expiry', async () => {
  let now = 1_000;
  const database = simulatedPostgresBuckets();
  const limiter = new PostgresPasswordAttemptLimiter(database.runTransaction, 3, 2_500, 20, 5_000, { now: () => now });
  for (let index = 0; index < 3; index += 1) {
    assert.deepEqual(await limiter.consume('31', '192.0.2.1', '3'), { allowed: true, retryAfterSeconds: 0 });
  }
  for (let index = 0; index < 10; index += 1) {
    assert.deepEqual(await limiter.consume('31', '192.0.2.2', '3'), { allowed: false, retryAfterSeconds: 3 });
  }
  assert.equal(database.queries.filter(query => query.sql.includes('INSERT INTO')).length, 16, 'site denial must not consume the client bucket');
  assert.equal(Math.max(...Array.from(database.rows.values(), (row) => row.request_count)), 4);
  assert.ok(database.contexts.every((context) => context.networkId === '3' && context.siteId === '31' && context.authentication === true));
  now = 3_499;
  assert.deepEqual(await limiter.consume('31', '192.0.2.2', '3'), { allowed: false, retryAfterSeconds: 1 });
  now = 3_500;
  assert.deepEqual(await limiter.consume('31', '192.0.2.2', '3'), { allowed: true, retryAfterSeconds: 0 });
});

test('PostgreSQL client admission stays denied across site resets and partitions clients and sites', async () => {
  let now = 1_000;
  const database = simulatedPostgresBuckets();
  const limiter = new PostgresPasswordAttemptLimiter(database.runTransaction, 100, 1_000, 2, 5_000, { now: () => now });
  assert.equal((await limiter.consume('31', '192.0.2.1', '3')).allowed, true);
  assert.equal((await limiter.consume('31', '192.0.2.1', '3')).allowed, true);
  for (let index = 0; index < 10; index += 1) {
    assert.deepEqual(await limiter.consume('31', '192.0.2.1', '3'), { allowed: false, retryAfterSeconds: 5 });
  }
  assert.equal((await limiter.consume('31', '192.0.2.2', '3')).allowed, true);
  assert.equal((await limiter.consume('32', '192.0.2.1', '3')).allowed, true);
  now = 2_000;
  assert.deepEqual(await limiter.consume('31', '192.0.2.1', '3'), { allowed: false, retryAfterSeconds: 4 });
  now = 5_999;
  assert.deepEqual(await limiter.consume('31', '192.0.2.1', '3'), { allowed: false, retryAfterSeconds: 1 });
  now = 6_000;
  assert.equal((await limiter.consume('31', '192.0.2.1', '3')).allowed, true);
});

test('shared simulated PostgreSQL rows bound simultaneous attempts across limiter instances', async () => {
  const database = simulatedPostgresBuckets();
  const clock = { now: () => 1_000 };
  const limiters = [
    new PostgresPasswordAttemptLimiter(database.runTransaction, 7, 5_000, 100, 5_000, clock),
    new PostgresPasswordAttemptLimiter(database.runTransaction, 7, 5_000, 100, 5_000, clock),
  ];
  const admissions = await Promise.all(Array.from({ length: 30 }, (_, index) => limiters[index % 2]!.consume('31', `client-${index}`, '3')));
  assert.equal(admissions.filter((admission) => admission.allowed).length, 7);
  assert.ok(admissions.filter((admission) => !admission.allowed).every((admission) => admission.retryAfterSeconds === 5));
});

test('shared simulated PostgreSQL rows bound simultaneous attempts for the same client', async () => {
  const database = simulatedPostgresBuckets();
  const clock = { now: () => 1_000 };
  const limiters = [
    new PostgresPasswordAttemptLimiter(database.runTransaction, 100, 5_000, 4, 5_000, clock),
    new PostgresPasswordAttemptLimiter(database.runTransaction, 100, 5_000, 4, 5_000, clock),
  ];
  const admissions = await Promise.all(Array.from({ length: 30 }, (_, index) => limiters[index % 2]!.consume('31', '192.0.2.1', '3')));
  assert.equal(admissions.filter((admission) => admission.allowed).length, 4);
  assert.ok(admissions.filter((admission) => !admission.allowed).every((admission) => admission.retryAfterSeconds === 5));
  assert.deepEqual(Array.from(database.rows.values(), (row) => row.request_count).sort((left, right) => left - right), [5, 30]);
});

test('PostgreSQL admission fails closed without valid tenant context and propagates dependency failure', async () => {
  let calls = 0;
  const runTransaction = async <T,>(_context: TransactionContext, _operation: (client: PoolClient) => Promise<T>): Promise<T> => {
    calls += 1;
    throw new Error('database unavailable');
  };
  const limiter = new PostgresPasswordAttemptLimiter(runTransaction);
  const invalid = ['', '0', '01', '-1', '+1', '1.0', '1e1', ' 1', '1 ', 'invalid',
    '9223372036854775808', '1'.repeat(20), '1'.repeat(100_000)];
  const contexts: [string, string | undefined][] = [['31', undefined],
    ...invalid.flatMap((id): [string, string][] => [[id, '3'], ['31', id]])];
  for (const [siteId, networkId] of contexts) {
    assert.deepEqual(await limiter.consume(siteId!, 'client', networkId), { allowed: false, retryAfterSeconds: 60 });
  }
  assert.equal(calls, 0);
  await assert.rejects(limiter.consume('31', 'client', '3'), /database unavailable/u);
  assert.equal(calls, 1);
});

test('PostgreSQL admission preserves adjacent large IDs and the canonical bigint upper bound', async () => {
  const database = simulatedPostgresBuckets();
  const limiter = new PostgresPasswordAttemptLimiter(database.runTransaction, 1, 5_000, 1, 5_000, { now: () => 1_000 });
  const identities = ['1', '9007199254740991', '9007199254740992', '9007199254740993', '9223372036854775807'];
  for (const siteId of identities) {
    const networkId = siteId;
    assert.deepEqual(await limiter.consume(siteId, 'same-client', networkId), { allowed: true, retryAfterSeconds: 0 });
    assert.deepEqual(database.contexts.at(-1), { networkId, siteId, authentication: true });
    assert.ok(database.queries.slice(-2).every(query => query.values[0] === siteId));
    assert.deepEqual(await limiter.consume(siteId, 'same-client', networkId), { allowed: false, retryAfterSeconds: 5 });
  }
  assert.equal(database.rows.size, identities.length * 2, 'Adjacent large Sites must retain independent buckets.');
});

test('PostgreSQL limits reserve a rejection count within the schema capacity', () => {
  const database = simulatedPostgresBuckets();
  assert.doesNotThrow(() => new PostgresPasswordAttemptLimiter(database.runTransaction, 99_999, 1_000, 99_999, 5_000));
  assert.throws(() => new PostgresPasswordAttemptLimiter(database.runTransaction, 100_000), /bucket capacity/u);
  assert.throws(() => new PostgresPasswordAttemptLimiter(database.runTransaction, 3, 1_000, 100_000), /bucket capacity/u);
  assert.doesNotThrow(() => new PostgresPasswordAttemptLimiter(database.runTransaction, 120, 300_000, 20, 300_000));
  assert.throws(() => new PostgresPasswordAttemptLimiter(database.runTransaction, 120, 300_001), /retention bound/u);
  assert.throws(() => new PostgresPasswordAttemptLimiter(database.runTransaction, 120, 60_000, 20, 300_001), /retention bound/u);
});

test('PostgreSQL client capacity denial and a missing capacity result fail closed before client writes', async () => {
  for (const rows of [[{ available: false }], []]) {
    let inserts = 0;
    const runner = async <T,>(_context: TransactionContext, operation: (client: PoolClient) => Promise<T>): Promise<T> => operation({
      query: async (sql: string) => {
        if (sql.includes('AS available')) return { rows };
        if (sql.includes('WITH candidates')) return { rows: [] };
        inserts++;
        return { rows: [{ window_started_at: new Date(1_000), request_count: 1 }] };
      },
    } as unknown as PoolClient);
    const limiter = new PostgresPasswordAttemptLimiter(runner, undefined, undefined, undefined, undefined, { now: () => 1_000 });
    assert.deepEqual(await limiter.consume('31', 'client', '3'), { allowed: false, retryAfterSeconds: 300 });
    assert.equal(inserts, 1);
  }
});
