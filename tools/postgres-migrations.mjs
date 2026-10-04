import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const protectedDatabases = new Set(['postgres', 'template0', 'template1']);
const identifierPattern = /^[a-z][a-z0-9_]*$/u;

export class MigrationHistoryError extends Error {
  constructor(version, detail) {
    super(`Migration history drift at version ${version}: ${detail} Applied migrations are immutable; add a new numbered migration instead of editing history. Disposable local databases may opt into explicit development reset recovery.`);
    this.name = 'MigrationHistoryError';
    this.version = version;
  }
}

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

export function migrationChecksum(sql) {
  return createHash('sha256').update(sql).digest('hex');
}

function engineConfiguration(options = {}) {
  const historyTable = options.historyTable || 'schema_migrations';
  const lockName = options.lockName || 'platform.schema-migrations';
  if (!identifierPattern.test(historyTable)) throw new Error(`Invalid migration history table ${historyTable}.`);
  if (typeof lockName !== 'string' || lockName.length < 1 || lockName.length > 200) {
    throw new Error('Migration lock name must contain 1–200 characters.');
  }
  return { historyTable, lockName };
}

async function migrationFiles(directories) {
  const entries = (await Promise.all(directories.map(async (directory) =>
    (await readdir(directory, { withFileTypes: true })).map((entry) => ({ entry, directory })))))
    .flat();
  const migrations = entries
    .filter(({ entry }) => entry.isFile())
    .map(({ entry, directory }) => ({ name: entry.name, version: migrationVersion(entry.name), directory }))
    .filter((entry) => entry.version !== undefined)
    .sort((left, right) => left.version - right.version);
  const versions = new Set();
  for (const migration of migrations) {
    if (versions.has(migration.version)) throw new Error(`Duplicate migration version ${migration.version}.`);
    versions.add(migration.version);
  }
  return migrations;
}

async function loadMigrations(directories) {
  return Promise.all((await migrationFiles(directories)).map(async (migration) => {
    const sql = migrationSQL(await readFile(path.join(migration.directory, migration.name), 'utf8'));
    return { ...migration, sql, checksum: migrationChecksum(sql) };
  }));
}

/** Read-only schema requirement; shares migration filename validation with deployment. */
export async function requiredMigrationVersions(directories) {
  const migrations = await migrationFiles(directories);
  if (!migrations.length || migrations.length > 10000) throw new Error('Migration inventory is missing or exceeds its limit.');
  return migrations.map(({ version }) => String(version));
}

async function ensureHistory(client, configuration) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${configuration.historyTable} (
      version BIGINT PRIMARY KEY,
      name TEXT NOT NULL,
      checksum CHAR(64) NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
  await client.query(`REVOKE ALL ON ${configuration.historyTable} FROM PUBLIC`);
}

async function withMigrationLock(client, configuration, operation) {
  await client.query('SELECT pg_advisory_lock(hashtextextended($1,0))', [configuration.lockName]);
  try {
    return await operation();
  } finally {
    await client.query('SELECT pg_advisory_unlock(hashtextextended($1,0))', [configuration.lockName]);
  }
}

async function migrationPlan(client, directories, configuration) {
  const migrations = await loadMigrations(directories);
  const applied = (await client.query(
    `SELECT version::TEXT AS version,name,checksum,applied_at::TEXT AS applied_at FROM ${configuration.historyTable} ORDER BY version`,
  )).rows.map((row) => ({ ...row, version: Number(row.version) }));
  const migrationsByVersion = new Map(migrations.map((migration) => [migration.version, migration]));
  const appliedByVersion = new Map(applied.map((migration) => [migration.version, migration]));

  for (const existing of applied) {
    const migration = migrationsByVersion.get(existing.version);
    if (!migration) throw new MigrationHistoryError(existing.version, `applied file ${existing.name} is missing.`);
    if (existing.name !== migration.name) {
      throw new MigrationHistoryError(existing.version, `applied name ${existing.name} does not match ${migration.name}.`);
    }
    if (existing.checksum !== migration.checksum) {
      throw new MigrationHistoryError(existing.version, `${migration.name} has changed since it was applied.`);
    }
  }

  let foundPending = false;
  for (const migration of migrations) {
    if (!appliedByVersion.has(migration.version)) {
      foundPending = true;
      continue;
    }
    if (foundPending) {
      throw new MigrationHistoryError(migration.version, `${migration.name} was applied after an earlier migration was left pending.`);
    }
  }

  return {
    migrations,
    appliedByVersion,
    pending: migrations.filter((migration) => !appliedByVersion.has(migration.version)),
  };
}

async function applyMigrationsUnderLock(client, directories, configuration, manageTransactions = true) {
  await ensureHistory(client, configuration);
  const plan = await migrationPlan(client, directories, configuration);
  for (const migration of plan.pending) {
    if (manageTransactions) await client.query('BEGIN');
    try {
      await client.query(migration.sql);
      await client.query(
        `INSERT INTO ${configuration.historyTable}(version,name,checksum) VALUES($1,$2,$3)`,
        [migration.version, migration.name, migration.checksum],
      );
      if (manageTransactions) await client.query('COMMIT');
    } catch (error) {
      if (manageTransactions) await client.query('ROLLBACK');
      throw error;
    }
    console.log(`Applied ${migration.name}.`);
  }
}

export async function applyMigrations(client, directories, options) {
  const configuration = engineConfiguration(options);
  await withMigrationLock(client, configuration, async () => {
    await applyMigrationsUnderLock(client, directories, configuration);
  });
}

export async function migrationStatus(client, directories, options) {
  const configuration = engineConfiguration(options);
  await withMigrationLock(client, configuration, async () => {
    await ensureHistory(client, configuration);
    const plan = await migrationPlan(client, directories, configuration);
    for (const migration of plan.migrations) {
      console.log(`${migration.name}: ${plan.appliedByVersion.get(migration.version)?.applied_at ?? 'pending'}`);
    }
  });
}

export async function currentMigrationVersion(client, options) {
  const configuration = engineConfiguration(options);
  await ensureHistory(client, configuration);
  return (await client.query(
    `SELECT COALESCE(MAX(version),0)::TEXT AS version FROM ${configuration.historyTable}`,
  )).rows[0]?.version ?? '0';
}

async function developmentDatabaseName(client, expected) {
  if (!expected) throw new Error('DEVELOPMENT_RESET_DATABASE must name the exact database to reset.');
  const current = (await client.query('SELECT current_database() AS name')).rows[0]?.name;
  if (current !== expected || protectedDatabases.has(current)) throw new Error(`Refusing to reset database ${String(current)}.`);
  return current;
}

async function resetDatabaseUnderLock(client, directories, seedPath, current, configuration) {
  await client.query('BEGIN');
  try {
    await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await applyMigrationsUnderLock(client, directories, configuration, false);
    await client.query(await readFile(seedPath, 'utf8'));
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
  console.log(`Reset and seeded development database ${current}.`);
}

export async function resetDatabase(client, directories, seedPath, expected, options) {
  const configuration = engineConfiguration(options);
  const current = await developmentDatabaseName(client, expected);
  await withMigrationLock(client, configuration, async () => {
    await resetDatabaseUnderLock(client, directories, seedPath, current, configuration);
  });
}

export function developmentMigrationRecovery(environment) {
  const recovery = environment.DEVELOPMENT_MIGRATION_RECOVERY || 'fail';
  if (!['fail', 'reset'].includes(recovery)) throw new Error('DEVELOPMENT_MIGRATION_RECOVERY must be fail or reset.');
  if (recovery === 'reset' && environment.NODE_ENV !== 'development') {
    throw new Error('Automatic migration recovery is allowed only when NODE_ENV=development.');
  }
  if (recovery === 'reset') {
    if (!environment.DATABASE_URL) throw new Error('DATABASE_URL is required for automatic migration recovery.');
    const databaseURL = new URL(environment.DATABASE_URL);
    const host = databaseURL.hostname.replace(/^\[|\]$/gu, '').toLowerCase();
    if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
      throw new Error('Automatic migration recovery is limited to a loopback PostgreSQL server.');
    }
  }
  return recovery;
}

export async function applyDevelopmentMigrations(client, directories, seedPath, environment, options) {
  const configuration = engineConfiguration(options);
  const recovery = developmentMigrationRecovery(environment);
  await withMigrationLock(client, configuration, async () => {
    try {
      await applyMigrationsUnderLock(client, directories, configuration);
    } catch (error) {
      if (!(error instanceof MigrationHistoryError) || recovery !== 'reset') throw error;
      const current = await developmentDatabaseName(client, environment.DEVELOPMENT_RESET_DATABASE);
      console.warn(`${error.message} Rebuilding explicitly authorized disposable development database ${current}.`);
      await resetDatabaseUnderLock(client, directories, seedPath, current, configuration);
    }
  });
}
