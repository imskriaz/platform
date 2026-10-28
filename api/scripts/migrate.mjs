import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { loadEnvironment } from '../../tools/load-env.mjs';

import {
  applyDevelopmentMigrations,
  applyMigrations,
  currentMigrationVersion,
  developmentMigrationRecovery,
  migrationChecksum,
  MigrationHistoryError,
  migrationSQL,
  migrationStatus,
  migrationVersion,
  resetDatabase,
} from '../../tools/postgres-migrations.mjs';

export {
  applyDevelopmentMigrations,
  applyMigrations,
  developmentMigrationRecovery,
  migrationChecksum,
  MigrationHistoryError,
  migrationSQL,
  migrationVersion,
  resetDatabase,
};

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const defaultMigrationsDirectories = [path.resolve(scriptDirectory, '../db/migrations')];
const defaultSeedPath = path.resolve(scriptDirectory, '../db/seeds/seed.sql');

async function main() {
  const command = process.argv[2];
  if (!['up', 'dev-up', 'status', 'version', 'reset'].includes(command)) {
    throw new Error('Usage: node api/scripts/migrate.mjs <up|dev-up|status|version|reset>.');
  }
  // Schema changes run with the dedicated migration role. The runtime role is
  // intentionally denied DDL on `public`, so never use DATABASE_URL when the
  // separate migration credential is configured.
  const environment = loadEnvironment({ cwd: path.resolve(scriptDirectory, '../..') });
  const connectionString = environment.MIGRATION_DATABASE_URL || environment.DATABASE_URL;
  if (!connectionString) throw new Error('MIGRATION_DATABASE_URL or DATABASE_URL is required.');
  const directories = environment.MIGRATIONS_DIR
    ? [path.resolve(environment.MIGRATIONS_DIR)]
    : defaultMigrationsDirectories;
  const seedPath = path.resolve(environment.SEED_FILE || defaultSeedPath);
  const timeout = (name, fallback) => {
    const value = Number(environment[name] ?? fallback);
    if (!Number.isInteger(value) || value < 1 || value > 86_400_000) throw new Error(`${name} must be an integer between 1 and 86400000.`);
    return value;
  };
  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: timeout('MIGRATION_CONNECTION_TIMEOUT_MS', 10_000),
    statement_timeout: timeout('MIGRATION_STATEMENT_TIMEOUT_MS', 60_000),
    lock_timeout: timeout('MIGRATION_LOCK_TIMEOUT_MS', 5_000),
    idle_in_transaction_session_timeout: timeout('MIGRATION_IDLE_TRANSACTION_TIMEOUT_MS', 120_000),
  });
  await client.connect();
  try {
    if (command === 'up') await applyMigrations(client, directories);
    else if (command === 'dev-up') await applyDevelopmentMigrations(client, directories, seedPath, environment);
    else if (command === 'status') await migrationStatus(client, directories);
    else if (command === 'reset') {
      await resetDatabase(client, directories, seedPath, environment.DEVELOPMENT_RESET_DATABASE);
    } else {
      console.log(await currentMigrationVersion(client));
    }
    if (['up','dev-up','reset'].includes(command) && !environment.MIGRATIONS_DIR) {
      await client.query('BEGIN');
      try {
        await client.query("SELECT set_config('app.is_platform_admin','true',true)");
        if (environment.PLATFORM_URL) {
          await client.query(`INSERT INTO setting(network_id,site_id,setting_key,value_kind,value_integer)
            SELECT NULL,NULL,'core.platform_site_id','integer',s.id FROM sites s JOIN networks n ON n.id=s.network_id
            WHERE s.url=$1 AND s.is_primary AND s.status IN ('public','private') AND n.status='active'
            ON CONFLICT (network_id,site_id,setting_key) DO NOTHING`, [environment.PLATFORM_URL]);
        }
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; }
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
