import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  applyDevelopmentMigrations,
  applyMigrations,
  developmentMigrationRecovery,
  migrationSQL,
  migrationVersion,
  resetDatabase,
} from './migrate.mjs';

test('extracts one numbered forward migration without its destructive section', () => {
  assert.equal(migrationVersion('00001_schema.sql'), 1);
  assert.equal(migrationVersion('notes.sql'), undefined);
  assert.equal(migrationSQL('-- +migrate Up\nSELECT 1;\n-- +migrate Down\nDROP TABLE example;'), 'SELECT 1;');
});

test('rejects missing or empty forward migration sections', () => {
  assert.throws(() => migrationSQL('SELECT 1;'));
  assert.throws(() => migrationSQL('-- +migrate Up\n-- +migrate Down'));
});

test('validates the complete applied history before running pending SQL', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'alumnicommons-plan-'));
  const migrations = path.join(root, 'migrations');
  mkdirSync(migrations);
  writeFileSync(path.join(migrations, '00001_schema.sql'), '-- +migrate Up\nCREATE TABLE first_table(id INT);');
  writeFileSync(path.join(migrations, '00002_changed.sql'), '-- +migrate Up\nCREATE TABLE second_table(id INT);');
  writeFileSync(path.join(migrations, '00003_pending.sql'), '-- +migrate Up\nCREATE TABLE pending_table(id INT);');
  const firstChecksum = createHash('sha256').update('CREATE TABLE first_table(id INT);').digest('hex');
  const queries = [];
  const client = {
    async query(sql) {
      const statement = String(sql).trim();
      queries.push(statement);
      if (statement.startsWith('SELECT version::TEXT')) {
        return {
          rows: [
            { version: '1', name: '00001_schema.sql', checksum: firstChecksum, applied_at: 'now' },
            { version: '2', name: '00002_changed.sql', checksum: '0'.repeat(64), applied_at: 'now' },
          ],
        };
      }
      return { rows: [] };
    },
  };
  try {
    await assert.rejects(
      applyMigrations(client, [migrations]),
      /Migration history drift at version 2.*has changed/u,
    );
    assert.ok(!queries.includes('BEGIN'));
    assert.ok(!queries.includes('CREATE TABLE pending_table(id INT);'));
    assert.ok(queries.at(-1).includes('pg_advisory_unlock'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('rejects applied migrations whose authoritative file was deleted', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'alumnicommons-missing-'));
  const migrations = path.join(root, 'migrations');
  mkdirSync(migrations);
  writeFileSync(path.join(migrations, '00001_schema.sql'), '-- +migrate Up\nSELECT 1;');
  const client = {
    async query(sql) {
      if (String(sql).trim().startsWith('SELECT version::TEXT')) {
        return { rows: [{ version: '2', name: '00002_deleted.sql', checksum: '0'.repeat(64), applied_at: 'now' }] };
      }
      return { rows: [] };
    },
  };
  try {
    await assert.rejects(
      applyMigrations(client, [migrations]),
      /version 2.*00002_deleted\.sql is missing/u,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('development drift recovery rebuilds only an explicitly authorized disposable database', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'alumnicommons-recovery-'));
  const migrations = path.join(root, 'migrations');
  const seed = path.join(root, 'seed.sql');
  mkdirSync(migrations);
  writeFileSync(path.join(migrations, '00001_schema.sql'), '-- +migrate Up\nCREATE TABLE recovered(id INT);');
  writeFileSync(seed, 'INSERT RECOVERY SEED;');
  const queries = [];
  let reset = false;
  const client = {
    async query(sql) {
      const statement = String(sql).trim();
      queries.push(statement);
      if (statement === 'SELECT current_database() AS name') return { rows: [{ name: 'test_database' }] };
      if (statement.startsWith('SELECT version::TEXT')) {
        return reset
          ? { rows: [] }
          : { rows: [{ version: '1', name: '00001_schema.sql', checksum: '0'.repeat(64), applied_at: 'now' }] };
      }
      if (statement.startsWith('DROP SCHEMA')) reset = true;
      return { rows: [] };
    },
  };
  try {
    await applyDevelopmentMigrations(client, [migrations], seed, {
      DEVELOPMENT_MIGRATION_RECOVERY: 'reset',
      DEVELOPMENT_RESET_DATABASE: 'test_database',
      MIGRATION_DATABASE_URL: 'postgres://migrator@localhost/test_database',
      NODE_ENV: 'development',
    });
    assert.ok(queries.some((query) => query.startsWith('DROP SCHEMA public')));
    assert.ok(queries.includes('CREATE TABLE recovered(id INT);'));
    assert.ok(queries.includes('INSERT RECOVERY SEED;'));
    assert.equal(queries.filter((query) => query.includes('pg_advisory_lock')).length, 1);
    assert.equal(queries.filter((query) => query.includes('pg_advisory_unlock')).length, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('automatic reset recovery cannot be enabled outside development', () => {
  assert.equal(developmentMigrationRecovery({}), 'fail');
  assert.throws(
    () => developmentMigrationRecovery({ DEVELOPMENT_MIGRATION_RECOVERY: 'reset', NODE_ENV: 'production' }),
    /only when NODE_ENV=development/u,
  );
  assert.throws(
    () => developmentMigrationRecovery({ DEVELOPMENT_MIGRATION_RECOVERY: 'accept', NODE_ENV: 'development' }),
    /must be fail or reset/u,
  );
  assert.throws(
    () => developmentMigrationRecovery({
      DEVELOPMENT_MIGRATION_RECOVERY: 'reset',
      MIGRATION_DATABASE_URL: 'postgres://migrator@database.example/test_database',
      NODE_ENV: 'development',
    }),
    /limited to a loopback PostgreSQL server/u,
  );
});

test('development reset holds the migration lock and rolls back seed failure', async () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'alumnicommons-reset-'));
  const migrations = path.join(root, 'migrations');
  const seed = path.join(root, 'seed.sql');
  mkdirSync(migrations);
  writeFileSync(path.join(migrations, '00001_schema.sql'), '-- +migrate Up\nCREATE TABLE example(id INT);');
  writeFileSync(seed, 'FAIL SEED;');
  const queries = [];
  const client = {
    async query(sql) {
      const statement = String(sql).trim();
      queries.push(statement);
      if (statement === 'SELECT current_database() AS name') return { rows: [{ name: 'test_database' }] };
      if (statement.startsWith('SELECT version::TEXT')) return { rows: [] };
      if (statement === 'FAIL SEED;') throw new Error('seed failed');
      return { rows: [] };
    },
  };
  try {
    await assert.rejects(
      resetDatabase(client, [migrations], seed, 'test_database'),
      /seed failed/u,
    );
    const lock = queries.findIndex((query) => query.includes('pg_advisory_lock'));
    const drop = queries.findIndex((query) => query.startsWith('DROP SCHEMA'));
    assert.ok(lock >= 0 && drop > lock);
    assert.ok(queries.includes('ROLLBACK'));
    assert.ok(queries.at(-1).includes('pg_advisory_unlock'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
