import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from 'pg';
import { openPostgreSQLTestDatabase } from './postgresql-test-database.mts';

test('retaining an owned disposable database releases every fixture connection without dropping its state', {
  skip: process.env.PLATFORM_FIXTURE_CLEANUP_TEST !== '1',
}, async () => {
  const fixture = await openPostgreSQLTestDatabase();
  const name = new URL(fixture.runtimeConnectionString).pathname.slice(1);
  assert.match(name, /^platform_acceptance_[a-f0-9]{32}$/u);
  const maintenanceURL = new URL(process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL!);
  assert.notEqual(maintenanceURL.pathname, `/${name}`);
  maintenanceURL.pathname = '/postgres';
  const observer = new Client({ connectionString: maintenanceURL.toString(), connectionTimeoutMillis: 5_000, statement_timeout: 30_000 });
  let retained = false, connected = false;
  try {
    await observer.connect(); connected = true;
    await fixture.close({ drop: false }); retained = true;
    assert.equal((await observer.query('SELECT COUNT(*)::INTEGER AS count FROM pg_database WHERE datname=$1', [name])).rows[0].count, 1);
    // PostgreSQL backend teardown can lag the completed socket close.
    for (let attempt = 0; ; attempt++) {
      const count = (await observer.query('SELECT COUNT(*)::INTEGER AS count FROM pg_stat_activity WHERE datname=$1', [name])).rows[0].count;
      if (count === 0) break;
      assert.ok(attempt < 49, 'The retained fixture leaked a database connection');
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  } finally {
    try {
      if (!retained) await fixture.close();
      else if (connected) {
        // This test alone created the regex-validated name; PostgreSQL refuses active clients.
        await observer.query(`DROP DATABASE "${name}"`);
      }
    } finally { await observer.end(); }
  }
});
