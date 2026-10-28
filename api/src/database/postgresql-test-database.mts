import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { appendFile, lstat, readFile, realpath } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from 'pg';
import { applyMigrations } from '../../../tools/postgres-migrations.mjs';

// Mixed DDL/runtime acceptance gets its own database; no live role grants or
// production constraints are changed to accommodate a fixture.
export async function openPostgreSQLTestDatabase() {
  // Verification may reuse a fully migrated, connection-free fixture. Only the
  // trusted harness names it; every test still owns a fresh random database.
  const template = process.env.POSTGRESQL_TEST_TEMPLATE;
  if (template !== undefined && !/^platform_acceptance_[a-f0-9]{32}$/u.test(template)) throw new Error('Invalid disposable database template');
  const rawJournal = process.env.POSTGRESQL_TEST_CLEANUP_JOURNAL;
  const journal = rawJournal === undefined ? undefined : await cleanupJournalPath(rawJournal);
  const ownerURL = new URL(process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL!);
  const runtimeURL = new URL(process.env.DATABASE_URL!);
  const name = `platform_acceptance_${randomUUID().replaceAll('-', '')}`;
  // The trusted runner owns final DROP acceptance outside functional deadlines.
  // Journal before CREATE so cancelled/partially created catalog entries remain owned.
  if (journal) await appendFile(journal, `${JSON.stringify(name)}\n`, 'utf8');
  const maintenanceURL = new URL(ownerURL); maintenanceURL.pathname = '/postgres';
  ownerURL.pathname = runtimeURL.pathname = `/${name}`;
  const options = { connectionTimeoutMillis: 5_000, statement_timeout: 15_000 };
  // Database creation/copy can outlast ordinary runtime queries.
  const maintenance = new Client({ ...options, statement_timeout: 30_000, connectionString: maintenanceURL.toString() });
  const owner = new Client({ ...options, connectionString: ownerURL.toString() });
  const runtime = new Client({ ...options, connectionString: runtimeURL.toString() });
  let created = false;
  const close = async ({ drop = true } = {}) => {
    const connections = await Promise.allSettled([runtime.end(), owner.end()]);
    try {
      if (created) {
        if (!/^platform_acceptance_[a-f0-9]{32}$/u.test(name)) throw new Error('Invalid disposable database name');
        // Socket shutdown can precede PostgreSQL backend exit. Drain only this
        // disposable database; the owner must not terminate another login.
        for (let attempt = 0; ; attempt++) {
          const active = await maintenance.query('SELECT COUNT(*)::INTEGER AS count FROM pg_stat_activity WHERE datname = $1', [name]);
          if (active.rows[0].count === 0) break;
          if (attempt === 49) throw new Error('Disposable database connections did not close');
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        if (drop && journal === undefined) {
          await maintenance.query(`DROP DATABASE IF EXISTS "${name}"`);
          created = false;
        }
      }
    } finally { await maintenance.end(); }
    const failure = connections.find(result => result.status === 'rejected');
    if (failure?.status === 'rejected') throw failure.reason;
  };
  try {
    await maintenance.connect();
    // A cancelled CREATE can leave an invalid catalog entry that still needs cleanup.
    created = true;
    await maintenance.query(`CREATE DATABASE "${name}"${template === undefined ? '' : ` TEMPLATE "${template}"`}`);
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
    try { await close(); }
    catch (cleanupError) { throw new AggregateError([error, cleanupError], `Disposable database ${name} setup and cleanup failed`); }
    throw error;
  }
}

async function cleanupJournalPath(value: string): Promise<string> {
  if (!path.isAbsolute(value) || path.basename(value) !== 'postgresql-databases.jsonl') throw new Error('Invalid disposable database cleanup journal');
  const directory = path.dirname(value);
  if (!/^platform-forms-acceptance-[A-Za-z0-9]+$/u.test(path.basename(directory))) throw new Error('Invalid disposable database cleanup journal');
  const [temporary, resolved, entry] = await Promise.all([realpath(os.tmpdir()), realpath(directory), lstat(value)]);
  if (path.dirname(resolved) !== temporary || path.basename(resolved) !== path.basename(directory) || entry.isSymbolicLink() || !entry.isFile() || entry.size > 1024 * 1024) throw new Error('Invalid disposable database cleanup journal');
  return path.join(resolved, 'postgresql-databases.jsonl');
}

/** Only the trusted disposable runner reads this bounded ownership record. */
export async function readPostgreSQLTestCleanupJournal(value: string): Promise<string[]> {
  const source = await readFile(await cleanupJournalPath(value), 'utf8');
  if (!source) return [];
  if (!source.endsWith('\n')) throw new Error('Incomplete disposable database cleanup journal');
  const names = source.slice(0, -1).split('\n').map(line => JSON.parse(line) as unknown);
  if (names.some(name => typeof name !== 'string' || !/^platform_acceptance_[a-f0-9]{32}$/u.test(name))) throw new Error('Invalid disposable database cleanup ownership');
  return [...new Set(names as string[])];
}
