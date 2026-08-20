import { Pool, type PoolClient, type PoolConfig } from 'pg';

const DEFAULT_POOL_SIZE = 8;
const CONNECTION_TIMEOUT_MS = 5_000;
const IDLE_TIMEOUT_MS = 5 * 60_000;
const STATEMENT_TIMEOUT_MS = 15_000;
const PGX_POOL_PARAMETERS = [
  'pool_max_conns',
  'pool_min_conns',
  'pool_max_conn_idle_time',
  'pool_max_conn_lifetime',
] as const;

type PoolState = typeof globalThis & {
  alumniCommonsDatabasePool?: Pool;
};

export type TransactionContext = {
  networkId?: string;
  siteId?: string;
  userId?: string;
  platformAdmin?: boolean;
  networkAdmin?: boolean;
  siteAdmin?: boolean;
  authentication?: boolean;
  sessionTokenHash?: string;
};

export function databasePool(): Pool {
  const state = globalThis as PoolState;
  if (state.alumniCommonsDatabasePool) return state.alumniCommonsDatabasePool;

  const configuration = databaseConfiguration(process.env.DATABASE_URL);
  const pool = new Pool(configuration);
  pool.on('error', (error) => {
    console.error('PostgreSQL pool reported an idle client failure.', error);
  });
  state.alumniCommonsDatabasePool = pool;
  return pool;
}

export async function withTransaction<T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await databasePool().connect();
  let transactionStarted = false;
  try {
    await client.query('BEGIN');
    transactionStarted = true;
    await setTransactionContext(client, context);
    const result = await operation(client);
    await client.query('COMMIT');
    transactionStarted = false;
    return result;
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('PostgreSQL transaction rollback failed.', rollbackError);
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function databaseReady(): Promise<boolean> {
  try {
    await databasePool().query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

export function databaseConfiguration(rawDatabaseURL: string | undefined): PoolConfig {
  if (!rawDatabaseURL) throw new Error('DATABASE_URL is required');

  let databaseURL: URL;
  try {
    databaseURL = new URL(rawDatabaseURL);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL URL');
  }
  if (!['postgres:', 'postgresql:'].includes(databaseURL.protocol)) {
    throw new Error('DATABASE_URL must use postgres:// or postgresql://');
  }

  const configuredMaximum = positiveInteger(
    databaseURL.searchParams.get('pool_max_conns'),
    DEFAULT_POOL_SIZE,
  );
  for (const parameter of PGX_POOL_PARAMETERS) databaseURL.searchParams.delete(parameter);

  return {
    connectionString: databaseURL.toString(),
    max: configuredMaximum,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
    statement_timeout: STATEMENT_TIMEOUT_MS,
  };
}

async function setTransactionContext(
  client: PoolClient,
  context: TransactionContext,
): Promise<void> {
  await client.query(`
    SELECT set_config('app.network_id', $1, true),
           set_config('app.site_id', $2, true),
           set_config('app.user_id', $3, true),
           set_config('app.is_platform_admin', $4, true),
           set_config('app.is_network_admin', $5, true),
           set_config('app.is_site_admin', $6, true),
           set_config('app.is_authentication', $7, true),
           set_config('app.session_token_hash', $8, true)
  `, [
    context.networkId ?? '',
    context.siteId ?? '',
    context.userId ?? '',
    String(context.platformAdmin ?? false),
    String(context.networkAdmin ?? false),
    String(context.siteAdmin ?? false),
    String(context.authentication ?? false),
    context.sessionTokenHash ?? '',
  ]);
}

function positiveInteger(raw: string | null, fallback: number): number {
  if (raw === null || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > 40) {
    throw new Error('DATABASE_URL pool_max_conns must be an integer between 1 and 40');
  }
  return value;
}
