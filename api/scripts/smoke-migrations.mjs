import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const sourceURL = process.env.MIGRATION_DATABASE_URL;
if (!sourceURL) throw new Error('MIGRATION_DATABASE_URL is required.');
const databaseName = `alumnicommons_migration_smoke_${randomUUID().replaceAll('-', '')}`;
const maintenanceURL = new URL(sourceURL);
maintenanceURL.pathname = '/postgres';
const targetURL = new URL(sourceURL);
targetURL.pathname = `/${databaseName}`;
const maintenance = new pg.Client({ connectionString: maintenanceURL.toString(), connectionTimeoutMillis: 10_000 });

function runMigration(command) {
  const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'migrate.mjs');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, command], {
      env: { ...process.env, MIGRATION_DATABASE_URL: targetURL.toString(), DEVELOPMENT_RESET_DATABASE: databaseName },
      stdio: 'inherit',
      windowsHide: true,
    });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`Migration runner exited with status ${code}.`)));
  });
}

await maintenance.connect();
try {
  await maintenance.query(`CREATE DATABASE "${databaseName}"`);
  await runMigration('reset');
  const target = new pg.Client({ connectionString: targetURL.toString(), connectionTimeoutMillis: 10_000 });
  await target.connect();
  try {
    const result = await target.query(`
      SELECT
        (SELECT COUNT(*) FROM platform_applied_migration) AS migrations,
        (SELECT COUNT(*) FROM sites) AS sites,
        COUNT(*) FILTER (WHERE relation.relrowsecurity AND relation.relforcerowsecurity) AS forced,
        COUNT(*) AS tables
      FROM pg_class relation
      JOIN pg_namespace namespace ON namespace.oid=relation.relnamespace
      WHERE namespace.nspname='public'
        AND relation.relkind IN ('r','p')
        AND relation.relname<>'schema_migrations'`);
    const row = result.rows[0];
    if (Number(row?.migrations) < 1 || Number(row?.sites) < 1 || Number(row?.tables) !== 32 || Number(row?.forced) !== 32) throw new Error('Migration smoke did not produce the required schema, seed, and forced-RLS coverage.');
  } finally {
    await target.end();
  }
  console.log(`Migration smoke passed for ${databaseName}.`);
} finally {
  await maintenance.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()', [databaseName]);
  await maintenance.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
  await maintenance.end();
}
