import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

import { applyMigrations } from '../../../tools/postgres-migrations.mjs';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDirectory = path.join(packageRoot, 'db', 'migrations');
const migrationOptions = {
  historyTable: 'marketplace_schema_migrations',
  lockName: 'alumnicommons.marketplace.schema-migrations',
};

async function migrate() {
  const connectionString = process.env.MIGRATION_DATABASE_URL;
  if (!connectionString) throw new Error('MIGRATION_DATABASE_URL is required; runtime DATABASE_URL is not accepted.');
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000, statement_timeout: 60_000 });
  await client.connect();
  try {
    await applyMigrations(client, [migrationsDirectory], migrationOptions);
  } finally {
    await client.end();
  }
}

migrate().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
