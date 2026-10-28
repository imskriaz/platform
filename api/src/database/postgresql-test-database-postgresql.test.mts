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
      else if (connected && process.env.POSTGRESQL_TEST_CLEANUP_JOURNAL === undefined) {
        // This test alone created the regex-validated name; PostgreSQL refuses active clients.
        await observer.query(`DROP DATABASE "${name}"`);
      }
    } finally { await observer.end(); }
  }
});

test('verification template clones have fresh identities and isolated mutable data', {
  skip: process.env.PLATFORM_FIXTURE_CLEANUP_TEST !== '1',
}, async () => {
  const original = process.env.POSTGRESQL_TEST_TEMPLATE;
  const template = await openPostgreSQLTestDatabase();
  const templateName = new URL(template.runtimeConnectionString).pathname.slice(1);
  assert.match(templateName, /^platform_acceptance_[a-f0-9]{32}$/u);
  const maintenanceURL = new URL(process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL!);
  maintenanceURL.pathname = '/postgres';
  const maintenance = new Client({ connectionString: maintenanceURL.toString(), connectionTimeoutMillis: 5_000, statement_timeout: 30_000 });
  let first: Awaited<ReturnType<typeof openPostgreSQLTestDatabase>> | undefined;
  let second: Awaited<ReturnType<typeof openPostgreSQLTestDatabase>> | undefined;
  let retained = false;
  try {
    await template.owner.query('CREATE TABLE fixture_clone_marker(value TEXT NOT NULL)');
    await template.close({ drop: false }); retained = true;
    process.env.POSTGRESQL_TEST_TEMPLATE = templateName;
    first = await openPostgreSQLTestDatabase();
    second = await openPostgreSQLTestDatabase();
    const names = [templateName, new URL(first.runtimeConnectionString).pathname.slice(1), new URL(second.runtimeConnectionString).pathname.slice(1)];
    assert.equal(new Set(names).size, 3); names.forEach(name => assert.match(name, /^platform_acceptance_[a-f0-9]{32}$/u));
    await first.owner.query('INSERT INTO fixture_clone_marker(value) VALUES($1)', ['only-first']);
    assert.equal((await first.owner.query('SELECT COUNT(*)::INTEGER AS count FROM fixture_clone_marker')).rows[0].count, 1);
    assert.equal((await second.owner.query('SELECT COUNT(*)::INTEGER AS count FROM fixture_clone_marker')).rows[0].count, 0);
    const sourceURL = new URL(maintenanceURL); sourceURL.pathname = `/${templateName}`;
    const source = new Client({ connectionString: sourceURL.toString(), connectionTimeoutMillis: 5_000 });
    try {
      await source.connect();
      assert.equal((await source.query('SELECT COUNT(*)::INTEGER AS count FROM fixture_clone_marker')).rows[0].count, 0);
    } finally { await source.end(); }
  } finally {
    if (original === undefined) delete process.env.POSTGRESQL_TEST_TEMPLATE;
    else process.env.POSTGRESQL_TEST_TEMPLATE = original;
    try {
      const failures: unknown[] = [];
      for (const clone of [first, second]) {
        try { await clone?.close(); } catch (error) { failures.push(error); }
      }
      if (!retained) await template.close();
      else {
        await maintenance.connect();
        for (let attempt = 0; ; attempt++) {
          const count = (await maintenance.query('SELECT COUNT(*)::INTEGER AS count FROM pg_stat_activity WHERE datname=$1', [templateName])).rows[0].count;
          if (count === 0) break;
          assert.ok(attempt < 49, 'The template fixture leaked a database connection');
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        if (process.env.POSTGRESQL_TEST_CLEANUP_JOURNAL === undefined) await maintenance.query(`DROP DATABASE "${templateName}"`);
      }
      if (failures.length) throw new AggregateError(failures, 'Disposable clone cleanup failed');
    } finally { await maintenance.end(); }
  }
});
