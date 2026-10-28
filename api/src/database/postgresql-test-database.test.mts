import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from 'pg';
import { openPostgreSQLTestDatabase, readPostgreSQLTestCleanupJournal } from './postgresql-test-database.mts';
import { migrationChecksum, migrationSQL, migrationVersion } from '../../../tools/postgres-migrations.mjs';

test('cancelled template creation cleans only its attempted disposable database', async (context) => {
  const original = { DATABASE_URL: process.env.DATABASE_URL, MIGRATION_DATABASE_URL: process.env.MIGRATION_DATABASE_URL,
    POSTGRESQL_TEST_TEMPLATE: process.env.POSTGRESQL_TEST_TEMPLATE, POSTGRESQL_TEST_CLEANUP_JOURNAL: process.env.POSTGRESQL_TEST_CLEANUP_JOURNAL };
  delete process.env.POSTGRESQL_TEST_CLEANUP_JOURNAL;
  process.env.DATABASE_URL = process.env.MIGRATION_DATABASE_URL = 'postgresql://fixture:fixture@localhost/fixture';
  process.env.POSTGRESQL_TEST_TEMPLATE = `platform_acceptance_${'a'.repeat(32)}`;
  const cancelled = new Error('CREATE cancelled');
  const statements: string[] = [];
  context.mock.method(Client.prototype, 'connect', async () => {});
  context.mock.method(Client.prototype, 'end', async () => {});
  context.mock.method(Client.prototype, 'query', async (sql: string) => {
    statements.push(sql);
    if (sql.startsWith('CREATE DATABASE')) throw cancelled;
    if (sql.startsWith('SELECT COUNT')) return { rows: [{ count: 0 }] };
    if (sql.startsWith('DROP DATABASE IF EXISTS')) return { rows: [] };
    throw new Error('Unexpected fixture SQL');
  });
  try {
    await assert.rejects(openPostgreSQLTestDatabase(), (error: unknown) => error === cancelled);
    const name = /^CREATE DATABASE "(platform_acceptance_[a-f0-9]{32})"/u.exec(statements[0]!)?.[1];
    assert.ok(name);
    assert.match(statements[0]!, / TEMPLATE "platform_acceptance_a{32}"$/u);
    assert.equal(statements.at(-1), `DROP DATABASE IF EXISTS "${name}"`);
  } finally {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('setup failures retain the original cause when disposable cleanup also fails', async (context) => {
  const original = { DATABASE_URL: process.env.DATABASE_URL, MIGRATION_DATABASE_URL: process.env.MIGRATION_DATABASE_URL, POSTGRESQL_TEST_TEMPLATE: process.env.POSTGRESQL_TEST_TEMPLATE, POSTGRESQL_TEST_CLEANUP_JOURNAL: process.env.POSTGRESQL_TEST_CLEANUP_JOURNAL };
  delete process.env.POSTGRESQL_TEST_CLEANUP_JOURNAL;
  process.env.DATABASE_URL = process.env.MIGRATION_DATABASE_URL = 'postgresql://fixture:fixture@localhost/fixture';
  delete process.env.POSTGRESQL_TEST_TEMPLATE;
  const setup = new Error('Owner connection failed'); const cleanup = new Error('Drop failed'); let connected = 0;
  context.mock.method(Client.prototype, 'connect', async () => { if (++connected === 2) throw setup; });
  context.mock.method(Client.prototype, 'end', async () => {});
  context.mock.method(Client.prototype, 'query', async (sql: string) => {
    if (sql.startsWith('CREATE DATABASE')) return { rows: [] };
    if (sql.startsWith('SELECT COUNT')) return { rows: [{ count: 0 }] };
    if (sql.startsWith('DROP DATABASE')) throw cleanup;
    throw new Error('Unexpected fixture SQL');
  });
  try {
    await assert.rejects(openPostgreSQLTestDatabase(), (error: unknown) => {
      assert.ok(error instanceof AggregateError); assert.deepEqual(error.errors, [setup, cleanup]);
      assert.match(error.message, /^Disposable database platform_acceptance_[a-f0-9]{32} setup and cleanup failed$/u);
      return true;
    });
  } finally {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('invalid verification templates fail before opening clients or issuing SQL', async (context) => {
  const original = process.env.POSTGRESQL_TEST_TEMPLATE;
  const connect = context.mock.method(Client.prototype, 'connect', () => { throw new Error('must not connect'); });
  const query = context.mock.method(Client.prototype, 'query', () => { throw new Error('must not query'); });
  try {
    for (const template of ['', 'postgres', 'template1', 'platform_acceptance_short', `platform_acceptance_${'A'.repeat(32)}`, `platform_acceptance_${'a'.repeat(32)}"; DROP DATABASE postgres;--`]) {
      process.env.POSTGRESQL_TEST_TEMPLATE = template;
      await assert.rejects(openPostgreSQLTestDatabase(), /Invalid disposable database template/u);
    }
    assert.equal(connect.mock.callCount(), 0); assert.equal(query.mock.callCount(), 0);
  } finally {
    if (original === undefined) delete process.env.POSTGRESQL_TEST_TEMPLATE;
    else process.env.POSTGRESQL_TEST_TEMPLATE = original;
  }
});

test('cleanup journals reject unowned paths and unsafe database identities before connection or SQL', async context => {
  const original = { POSTGRESQL_TEST_TEMPLATE: process.env.POSTGRESQL_TEST_TEMPLATE, POSTGRESQL_TEST_CLEANUP_JOURNAL: process.env.POSTGRESQL_TEST_CLEANUP_JOURNAL };
  delete process.env.POSTGRESQL_TEST_TEMPLATE;
  const directory = await mkdtemp(path.join(os.tmpdir(), 'platform-forms-acceptance-'));
  const journal = path.join(directory, 'postgresql-databases.jsonl');
  await writeFile(journal, '');
  const connect = context.mock.method(Client.prototype, 'connect', () => { throw new Error('must not connect'); });
  const query = context.mock.method(Client.prototype, 'query', () => { throw new Error('must not query'); });
  try {
    for (const value of ['', 'postgresql-databases.jsonl', path.join(os.tmpdir(), 'postgresql-databases.jsonl'), path.join(directory, 'other.jsonl'), path.join(directory, 'nested', 'postgresql-databases.jsonl')]) {
      process.env.POSTGRESQL_TEST_CLEANUP_JOURNAL = value;
      await assert.rejects(openPostgreSQLTestDatabase());
    }
    assert.equal(connect.mock.callCount(), 0); assert.equal(query.mock.callCount(), 0);
    await writeFile(journal, `${JSON.stringify('postgres')}\n`);
    await assert.rejects(readPostgreSQLTestCleanupJournal(journal), /Invalid disposable database cleanup ownership/u);
    await writeFile(journal, JSON.stringify(`platform_acceptance_${'a'.repeat(32)}`));
    await assert.rejects(readPostgreSQLTestCleanupJournal(journal), /Incomplete disposable database cleanup journal/u);
  } finally {
    for (const [key, value] of Object.entries(original)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(os.tmpdir())); await rm(directory, { recursive: true, force: true });
  }
});

test('trusted journal records only the fresh owned name before CREATE and close drains without DROP', async context => {
  const original = { DATABASE_URL: process.env.DATABASE_URL, MIGRATION_DATABASE_URL: process.env.MIGRATION_DATABASE_URL,
    POSTGRESQL_TEST_TEMPLATE: process.env.POSTGRESQL_TEST_TEMPLATE, POSTGRESQL_TEST_CLEANUP_JOURNAL: process.env.POSTGRESQL_TEST_CLEANUP_JOURNAL };
  const directory = await mkdtemp(path.join(os.tmpdir(), 'platform-forms-acceptance-'));
  const journal = path.join(directory, 'postgresql-databases.jsonl'); await writeFile(journal, '', { mode: 0o600 });
  process.env.POSTGRESQL_TEST_CLEANUP_JOURNAL = journal;
  process.env.DATABASE_URL = process.env.MIGRATION_DATABASE_URL = 'postgresql://fixture:fixture@localhost/fixture';
  process.env.POSTGRESQL_TEST_TEMPLATE = `platform_acceptance_${'a'.repeat(32)}`;
  const cancelled = new Error('CREATE cancelled after ownership recorded'); const statements: string[] = [];
  context.mock.method(Client.prototype, 'connect', async () => {});
  const end = context.mock.method(Client.prototype, 'end', async () => {});
  context.mock.method(Client.prototype, 'query', async (sql: string) => {
    statements.push(sql);
    if (sql.startsWith('CREATE DATABASE')) {
      const name = /^CREATE DATABASE "(platform_acceptance_[a-f0-9]{32})"/u.exec(sql)?.[1]; assert.ok(name);
      assert.notEqual(name, process.env.POSTGRESQL_TEST_TEMPLATE);
      assert.deepEqual(await readPostgreSQLTestCleanupJournal(journal), [name]); throw cancelled;
    }
    if (sql.startsWith('SELECT COUNT')) return { rows: [{ count: 0 }] };
    throw new Error('Journaled fixture must not DROP its retained database.');
  });
  try {
    await assert.rejects(openPostgreSQLTestDatabase(), error => error === cancelled);
    assert.equal(statements.filter(sql => sql.startsWith('CREATE DATABASE')).length, 1);
    assert.equal(statements.filter(sql => sql.startsWith('SELECT COUNT')).length, 1);
    assert.equal(statements.some(sql => sql.startsWith('DROP')), false); assert.equal(end.mock.callCount(), 3);
    assert.match(await readFile(journal, 'utf8'), /^"platform_acceptance_[a-f0-9]{32}"\n$/u);
  } finally {
    for (const [key, value] of Object.entries(original)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(os.tmpdir())); await rm(directory, { recursive: true, force: true });
  }
});

test('successful close preserves explicit retain and defers DROP only under the trusted journal', async context => {
  const original = { DATABASE_URL: process.env.DATABASE_URL, MIGRATION_DATABASE_URL: process.env.MIGRATION_DATABASE_URL,
    POSTGRESQL_TEST_TEMPLATE: process.env.POSTGRESQL_TEST_TEMPLATE, POSTGRESQL_TEST_CLEANUP_JOURNAL: process.env.POSTGRESQL_TEST_CLEANUP_JOURNAL };
  const directory = await mkdtemp(path.join(os.tmpdir(), 'platform-forms-acceptance-'));
  const journal = path.join(directory, 'postgresql-databases.jsonl'); await writeFile(journal, '');
  const migrations = new URL('../../db/migrations/', import.meta.url);
  const history = await Promise.all((await readdir(migrations)).filter(name => migrationVersion(name) !== undefined).map(async name => ({
    version: String(migrationVersion(name)), name, checksum: migrationChecksum(migrationSQL(await readFile(new URL(name, migrations), 'utf8'))), applied_at: new Date().toISOString(),
  })));
  const statements: string[] = [];
  context.mock.method(Client.prototype, 'connect', async () => {}); context.mock.method(Client.prototype, 'end', async () => {});
  context.mock.method(Client.prototype, 'query', async (sql: string) => {
    statements.push(sql);
    if (sql.startsWith('SELECT version::TEXT')) return { rows: history };
    if (sql.startsWith('SELECT COUNT')) return { rows: [{ count: 0 }] };
    return { rows: [] };
  });
  process.env.DATABASE_URL = process.env.MIGRATION_DATABASE_URL = 'postgresql://fixture:fixture@localhost/fixture'; delete process.env.POSTGRESQL_TEST_TEMPLATE;
  try {
    for (const [journaled, drop] of [[false, true], [false, false], [true, true], [true, false]] as const) {
      if (journaled) process.env.POSTGRESQL_TEST_CLEANUP_JOURNAL = journal; else delete process.env.POSTGRESQL_TEST_CLEANUP_JOURNAL;
      statements.length = 0; const fixture = await openPostgreSQLTestDatabase(); await fixture.close({ drop });
      assert.equal(statements.filter(sql => sql.startsWith('DROP DATABASE')).length, !journaled && drop ? 1 : 0);
      assert.equal(statements.filter(sql => sql.startsWith('SELECT COUNT')).length, 1);
    }
    assert.equal((await readPostgreSQLTestCleanupJournal(journal)).length, 2);
  } finally {
    for (const [key, value] of Object.entries(original)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(os.tmpdir())); await rm(directory, { recursive: true, force: true });
  }
});
