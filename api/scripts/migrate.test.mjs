import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { migrationSQL, migrationVersion, resetDatabase } from './migrate.mjs';

test('extracts one numbered forward migration without its destructive section', () => {
  assert.equal(migrationVersion('00001_schema.sql'), 1);
  assert.equal(migrationVersion('notes.sql'), undefined);
  assert.equal(migrationSQL('-- +migrate Up\nSELECT 1;\n-- +migrate Down\nDROP TABLE example;'), 'SELECT 1;');
});

test('rejects missing or empty forward migration sections', () => {
  assert.throws(() => migrationSQL('SELECT 1;'));
  assert.throws(() => migrationSQL('-- +migrate Up\n-- +migrate Down'));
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
