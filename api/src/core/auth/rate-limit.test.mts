import assert from 'node:assert/strict';
import test from 'node:test';
import { PasswordAttemptLimiter, PostgresPasswordAttemptLimiter, passwordRequestClientKey } from './rate-limit.ts';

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
      count += 1;
      return { rows: [{ window_started_at: new Date(1_000), request_count: count }] };
    } };
    return await operation(client);
  };
  const limiter = new PostgresPasswordAttemptLimiter(runner as never, 3, 1_000, 2, 5_000, { now: () => 1_000 });
  assert.deepEqual(await limiter.consume('31', '192.0.2.1', '3'), { allowed: true, retryAfterSeconds: 0 });
  assert.equal(queries.length, 2);
  assert.match(queries[0]!.sql, /runtime_rate_limit_buckets/u);
  assert.equal(queries[0]!.values[0], '31');
  assert.match(String(queries[1]!.values[1]), /^[0-9a-f]{64}$/u);
});
