import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

import { applyMigrations } from '../../../tools/postgres-migrations.mjs';
import { loadEnvironment } from '../../../tools/load-env.mjs';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDirectory = path.join(packageRoot, 'db', 'migrations');
const migrationOptions = {
  historyTable: 'marketplace_schema_migrations',
  lockName: 'platform.marketplace.schema-migrations',
};

async function migrate() {
  const environment = loadEnvironment({ cwd: path.resolve(packageRoot, '../..') });
  const connectionString = environment.MIGRATION_DATABASE_URL || environment.DATABASE_URL;
  if (!connectionString) throw new Error('MIGRATION_DATABASE_URL or DATABASE_URL is required.');
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000, statement_timeout: 60_000,
    query_timeout: 65_000, lock_timeout: 5_000, idle_in_transaction_session_timeout: 120_000 });
  client.on('error', () => { process.exitCode = 1; });
  let failure;
  try {
    await client.connect();
    await applyMigrations(client, [migrationsDirectory], migrationOptions);
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    try { await client.end(); }
    catch (cleanupError) {
      if (failure) throw new AggregateError([failure, cleanupError], 'Marketplace migration and cleanup failed.');
      throw cleanupError;
    }
  }
}

migrate().catch(() => {
  console.error('Marketplace migration failed. Check deployment credentials, migration history, and the cutover recovery procedure.');
  process.exitCode = 1;
});
