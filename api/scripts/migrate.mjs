import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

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
  const connectionString = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
  if (!connectionString) throw new Error('MIGRATION_DATABASE_URL or DATABASE_URL is required.');
  const directories = process.env.MIGRATIONS_DIR
    ? [path.resolve(process.env.MIGRATIONS_DIR)]
    : defaultMigrationsDirectories;
  const seedPath = path.resolve(process.env.SEED_FILE || defaultSeedPath);
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000, statement_timeout: 60_000 });
  await client.connect();
  try {
    if (command === 'up') await applyMigrations(client, directories);
    else if (command === 'dev-up') await applyDevelopmentMigrations(client, directories, seedPath, process.env);
    else if (command === 'status') await migrationStatus(client, directories);
    else if (command === 'reset') {
      await resetDatabase(client, directories, seedPath, process.env.DEVELOPMENT_RESET_DATABASE);
    } else {
      console.log(await currentMigrationVersion(client));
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
