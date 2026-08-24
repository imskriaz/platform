import { pathToFileURL } from 'node:url';
import pg from 'pg';

const mebibyte = 1024 ** 2;

export const constrainedDatabaseEnvelope = Object.freeze({
  max_connections: 40,
  shared_buffers: 64 * mebibyte,
  work_mem: 2 * mebibyte,
  maintenance_work_mem: 32 * mebibyte,
  autovacuum_work_mem: 32 * mebibyte,
  wal_buffers: 4 * mebibyte,
  max_worker_processes: 4,
  max_parallel_workers: 2,
  max_parallel_workers_per_gather: 1,
});

const settingNames = Object.freeze([
  ...Object.keys(constrainedDatabaseEnvelope),
  'jit',
]);

export function inspectDatabaseEnvelope(rows) {
  const settings = new Map(rows.map((row) => [row.name, row]));
  const violations = [];
  for (const [name, maximum] of Object.entries(constrainedDatabaseEnvelope)) {
    const row = settings.get(name);
    if (!row) {
      violations.push(`${name} is unavailable; verify the PostgreSQL server version and permissions.`);
      continue;
    }
    let value = settingValue(row);
    if (name === 'autovacuum_work_mem' && row.setting === '-1') {
      const maintenance = settings.get('maintenance_work_mem');
      if (!maintenance) {
        violations.push('autovacuum_work_mem inherits an unavailable maintenance_work_mem value.');
        continue;
      }
      value = settingValue(maintenance);
    }
    if (value > maximum) {
      violations.push(`${name} is ${displayValue(value, row.unit)}; constrained maximum is ${displayValue(maximum, row.unit)}.`);
    }
  }

  const jit = settings.get('jit');
  if (!jit) violations.push('jit is unavailable; verify the PostgreSQL server version and permissions.');
  else if (jit.setting !== 'off') violations.push(`jit is ${jit.setting}; constrained deployments require jit=off.`);

  return { passed: violations.length === 0, violations };
}

export function settingValue(row) {
  const setting = Number(row.setting);
  if (!Number.isFinite(setting)) throw new Error(`PostgreSQL setting ${row.name} is not numeric.`);
  const multiplier = unitMultiplier(row.unit);
  return setting * multiplier;
}

function unitMultiplier(unit) {
  if (!unit) return 1;
  const match = /^(\d+)?(B|kB|MB|GB)$/u.exec(unit);
  if (!match) throw new Error(`PostgreSQL returned unsupported setting unit ${unit}.`);
  const quantity = Number(match[1] ?? 1);
  const scale = { B: 1, kB: 1024, MB: mebibyte, GB: 1024 * mebibyte }[match[2]];
  return quantity * scale;
}

function displayValue(value, unit) {
  if (unit && value >= mebibyte) return `${formatNumber(value / mebibyte)} MiB`;
  return formatNumber(value);
}

function formatNumber(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

async function checkDatabaseEnvelope(environment = process.env) {
  if (!environment.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const client = new pg.Client({
    connectionString: environment.DATABASE_URL,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
    application_name: 'alumnicommons-envelope-check',
  });
  await client.connect();
  try {
    const result = await client.query(
      'SELECT name, setting, unit FROM pg_settings WHERE name = ANY($1::TEXT[]) ORDER BY name',
      [settingNames],
    );
    return inspectDatabaseEnvelope(result.rows);
  } finally {
    await client.end();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const warnOnly = process.argv.slice(2).includes('--warn');
  try {
    const report = await checkDatabaseEnvelope();
    if (report.passed) {
      console.log('PostgreSQL settings fit the constrained runtime envelope.');
    } else {
      const heading = warnOnly ? 'PostgreSQL envelope warning' : 'PostgreSQL envelope check failed';
      console.error(`${heading}:\n${report.violations.map((violation) => `- ${violation}`).join('\n')}\nUse the managed Compose configuration or apply equivalent PostgreSQL settings, then restart PostgreSQL.`);
      if (!warnOnly) process.exitCode = 1;
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error(`PostgreSQL envelope check unavailable: ${detail}`);
    if (!warnOnly) process.exitCode = 1;
  }
}
