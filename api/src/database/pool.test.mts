import assert from 'node:assert/strict';
import test from 'node:test';
import { databaseConfiguration } from './pool.ts';

test('converts the existing pgx pool URL into a bounded Node PostgreSQL pool', () => {
  const configuration = databaseConfiguration(
    'postgres://app:secret@localhost:5432/platform?sslmode=disable&pool_max_conns=6&pool_min_conns=0&pool_max_conn_idle_time=5m&pool_max_conn_lifetime=30m',
  );

  assert.equal(configuration.max, 6);
  assert.equal(configuration.min, 0);
  assert.equal(configuration.idleTimeoutMillis, 5 * 60_000);
  assert.equal(configuration.maxLifetimeSeconds, 30 * 60);
  assert.equal(configuration.lock_timeout, 2_000);
  assert.equal(configuration.idle_in_transaction_session_timeout, 5_000);
  assert.equal(configuration.keepAlive, true);
  assert.equal(configuration.application_name, 'alumnicommons-api');
  const connectionURL = new URL(String(configuration.connectionString));
  assert.equal(connectionURL.searchParams.get('sslmode'), 'disable');
  assert.equal(connectionURL.searchParams.has('pool_max_conns'), false);
  assert.equal(connectionURL.searchParams.has('pool_min_conns'), false);
  assert.equal(connectionURL.searchParams.has('pool_max_conn_idle_time'), false);
  assert.equal(connectionURL.searchParams.has('pool_max_conn_lifetime'), false);
});

test('rejects missing, invalid, and unbounded database configuration', () => {
  assert.throws(() => databaseConfiguration(undefined), /DATABASE_URL is required/u);
  assert.throws(() => databaseConfiguration('https://example.test/database'), /must use postgres/u);
  assert.throws(
    () => databaseConfiguration('postgres://localhost/platform?pool_max_conns=100'),
    /between 1 and 32/u,
  );
  assert.throws(
    () => databaseConfiguration('postgres://localhost/platform?pool_max_conns=4&pool_min_conns=5'),
    /pool_min_conns/u,
  );
  assert.throws(
    () => databaseConfiguration('postgres://localhost/platform?pool_max_conn_lifetime=forever'),
    /must use ms, s, m, or h/u,
  );
});
