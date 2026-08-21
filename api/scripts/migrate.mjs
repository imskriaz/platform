import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const defaultMigrationsDirectory = path.resolve(scriptDirectory, '../db/migrations');
const defaultSeedPath = path.resolve(scriptDirectory, '../db/seeds/seed.sql');
const protectedDatabases = new Set(['postgres', 'template0', 'template1']);

export function migrationVersion(fileName) {
  const match = /^(\d+)_.*\.sql$/u.exec(fileName);
  if (!match) return undefined;
  const version = Number(match[1]);
  if (!Number.isSafeInteger(version) || version < 1) throw new Error(`Invalid migration version in ${fileName}.`);
  return version;
}

export function migrationSQL(source) {
  const upMarker = '-- +migrate Up';
  const downMarker = '-- +migrate Down';
  const start = source.indexOf(upMarker);
  if (start < 0) throw new Error('Migration is missing its Up section.');
  const bodyStart = start + upMarker.length;
  const end = source.indexOf(downMarker, bodyStart);
  const sql = source.slice(bodyStart, end < 0 ? undefined : end).trim();
  if (!sql) throw new Error('Migration Up section is empty.');
  return sql;
}

async function migrationFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const migrations = entries
    .filter((entry) => entry.isFile())
    .map((entry) => ({ name: entry.name, version: migrationVersion(entry.name) }))
    .filter((entry) => entry.version !== undefined)
    .sort((left, right) => left.version - right.version);
  const versions = new Set();
  for (const migration of migrations) {
    if (versions.has(migration.version)) throw new Error(`Duplicate migration version ${migration.version}.`);
    versions.add(migration.version);
  }
  return migrations;
}

async function ensureHistory(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version BIGINT PRIMARY KEY,
      name TEXT NOT NULL,
      checksum CHAR(64) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
  await client.query('REVOKE ALL ON schema_migrations FROM PUBLIC');
}

async function applyMigrations(client, directory) {
  await client.query(`SELECT pg_advisory_lock(hashtextextended('alumnicommons.schema-migrations',0))`);
  try {
    await ensureHistory(client);
    const applied = await client.query('SELECT version::TEXT AS version,name,checksum FROM schema_migrations ORDER BY version');
    const byVersion = new Map(applied.rows.map((row) => [Number(row.version), row]));
    for (const migration of await migrationFiles(directory)) {
      const source = await readFile(path.join(directory, migration.name), 'utf8');
      const sql = migrationSQL(source);
      const checksum = createHash('sha256').update(sql).digest('hex');
      const existing = byVersion.get(migration.version);
      if (existing) {
        if (existing.name !== migration.name || existing.checksum !== checksum) throw new Error(`Applied migration ${migration.version} no longer matches its authoritative file.`);
        continue;
      }
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations(version,name,checksum) VALUES($1,$2,$3)', [migration.version, migration.name, checksum]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      console.log(`Applied ${migration.name}.`);
    }
  } finally {
    await client.query(`SELECT pg_advisory_unlock(hashtextextended('alumnicommons.schema-migrations',0))`);
  }
}

async function status(client, directory) {
  await ensureHistory(client);
  const applied = new Map((await client.query('SELECT version::TEXT AS version,applied_at::TEXT AS applied_at FROM schema_migrations')).rows.map((row) => [Number(row.version), row.applied_at]));
  for (const migration of await migrationFiles(directory)) console.log(`${migration.name}: ${applied.get(migration.version) ?? 'pending'}`);
}

async function reset(client, directory, seedPath) {
  const expected = process.env.DEVELOPMENT_RESET_DATABASE;
  if (!expected) throw new Error('DEVELOPMENT_RESET_DATABASE must name the exact database to reset.');
  const current = (await client.query('SELECT current_database() AS name')).rows[0]?.name;
  if (current !== expected || protectedDatabases.has(current)) throw new Error(`Refusing to reset database ${String(current)}.`);
  await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await applyMigrations(client, directory);
  await client.query(await readFile(seedPath, 'utf8'));
  console.log(`Reset and seeded development database ${current}.`);
}

async function main() {
  const command = process.argv[2];
  if (!['up', 'status', 'version', 'reset'].includes(command)) throw new Error('Usage: node api/scripts/migrate.mjs <up|status|version|reset>.');
  const connectionString = process.env.MIGRATION_DATABASE_URL;
  if (!connectionString) throw new Error('MIGRATION_DATABASE_URL is required; runtime DATABASE_URL is not accepted.');
  const directory = path.resolve(process.env.MIGRATIONS_DIR || defaultMigrationsDirectory);
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000, statement_timeout: 60_000 });
  await client.connect();
  try {
    if (command === 'up') await applyMigrations(client, directory);
    else if (command === 'status') await status(client, directory);
    else if (command === 'reset') await reset(client, directory, path.resolve(process.env.SEED_FILE || defaultSeedPath));
    else {
      await ensureHistory(client);
      console.log((await client.query('SELECT COALESCE(MAX(version),0)::TEXT AS version FROM schema_migrations')).rows[0]?.version ?? '0');
    }
  } finally {
    await client.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
