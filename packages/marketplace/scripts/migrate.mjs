import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDirectory = path.join(packageRoot, 'db', 'migrations');

async function migrations() {
  const names = (await readdir(migrationsDirectory))
    .filter((name) => /^\d+_.*\.sql$/u.test(name))
    .sort((left, right) => version(left) - version(right));
  return Promise.all(names.map(async (name) => {
    const source = await readFile(path.join(migrationsDirectory, name), 'utf8');
    const sql = upSQL(source);
    return { name, version: version(name), sql, checksum: createHash('sha256').update(sql).digest('hex') };
  }));
}

function version(name) {
  const value = Number(/^(\d+)_/u.exec(name)?.[1]);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`Invalid Marketplace migration name ${name}.`);
  return value;
}

function upSQL(source) {
  const marker = '-- +migrate Up';
  const start = source.indexOf(marker);
  if (start < 0) throw new Error('Marketplace migration is missing its Up section.');
  const body = source.slice(start + marker.length).split('-- +migrate Down', 1)[0]?.trim();
  if (!body) throw new Error('Marketplace migration Up section is empty.');
  return body;
}

async function migrate() {
  const connectionString = process.env.MIGRATION_DATABASE_URL;
  if (!connectionString) throw new Error('MIGRATION_DATABASE_URL is required; runtime DATABASE_URL is not accepted.');
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000, statement_timeout: 60_000 });
  await client.connect();
  try {
    await client.query(`SELECT pg_advisory_lock(hashtextextended('alumnicommons.schema-migrations',0))`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version BIGINT PRIMARY KEY,
        name TEXT NOT NULL,
        checksum CHAR(64) NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
    await client.query('REVOKE ALL ON schema_migrations FROM PUBLIC');
    for (const migration of await migrations()) {
      const existing = await client.query('SELECT name, checksum FROM schema_migrations WHERE version = $1', [migration.version]);
      const applied = existing.rows[0];
      if (applied) {
        if (applied.name !== migration.name || applied.checksum !== migration.checksum) {
          throw new Error(`Applied migration ${migration.version} no longer matches its authoritative file.`);
        }
        continue;
      }
      await client.query('BEGIN');
      try {
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO schema_migrations(version, name, checksum) VALUES ($1, $2, $3)',
          [migration.version, migration.name, migration.checksum],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
      console.log(`Applied ${migration.name}.`);
    }
  } finally {
    await client.query(`SELECT pg_advisory_unlock(hashtextextended('alumnicommons.schema-migrations',0))`).catch(() => undefined);
    await client.end();
  }
}

migrate().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
