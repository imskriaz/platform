import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { applyMigrations } from '../../../tools/postgres-migrations.mjs';

// Mixed DDL/runtime acceptance gets its own database; no live role grants or
// production constraints are changed to accommodate a fixture.
export async function openPostgreSQLTestDatabase() {
  const ownerURL = new URL(process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL!);
  const runtimeURL = new URL(process.env.DATABASE_URL!);
  const name = `platform_acceptance_${randomUUID().replaceAll('-', '')}`;
  const maintenanceURL = new URL(ownerURL); maintenanceURL.pathname = '/postgres';
  ownerURL.pathname = runtimeURL.pathname = `/${name}`;
  const options = { connectionTimeoutMillis: 5_000, statement_timeout: 15_000 };
  // CREATE/DROP DATABASE waits for a server checkpoint, unlike runtime queries.
  const maintenance = new Client({ ...options, statement_timeout: 30_000, connectionString: maintenanceURL.toString() });
  const owner = new Client({ ...options, connectionString: ownerURL.toString() });
  const runtime = new Client({ ...options, connectionString: runtimeURL.toString() });
  let created = false;
  const close = async ({ drop = true } = {}) => {
    const connections = await Promise.allSettled([runtime.end(), owner.end()]);
    try {
      if (created && drop) {
        if (!/^platform_acceptance_[a-f0-9]{32}$/u.test(name)) throw new Error('Invalid disposable database name');
        // Socket shutdown can precede PostgreSQL backend exit. Drain only this
        // disposable database; the owner must not terminate another login.
        for (let attempt = 0; ; attempt++) {
          const active = await maintenance.query('SELECT COUNT(*)::INTEGER AS count FROM pg_stat_activity WHERE datname = $1', [name]);
          if (active.rows[0].count === 0) break;
          if (attempt === 49) throw new Error('Disposable database connections did not close');
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        await maintenance.query(`DROP DATABASE "${name}"`);
        created = false;
      }
    } finally { await maintenance.end(); }
    const failure = connections.find(result => result.status === 'rejected');
    if (failure?.status === 'rejected') throw failure.reason;
  };
  try {
    await maintenance.connect();
    await maintenance.query(`CREATE DATABASE "${name}"`); created = true;
    await owner.connect();
    await applyMigrations(owner, [fileURLToPath(new URL('../../db/migrations', import.meta.url))]);
    await runtime.connect();
    return { owner, runtime, runtimeConnectionString: runtimeURL.toString(), close,
      async ownerFixture(operation: (client: Client) => Promise<void>) {
        // Committed setup remains isolated in this owned disposable database.
        await runtime.query('COMMIT');
        await owner.query('BEGIN');
        try { await operation(owner); await owner.query('COMMIT'); }
        catch (error) { await owner.query('ROLLBACK'); throw error; }
        await runtime.query('BEGIN');
        await runtime.query('SET LOCAL ROLE app_runtime');
      },
    };
  } catch (error) {
    await close();
    throw error;
  }
}
