import { Pool, type PoolClient, type PoolConfig } from 'pg';

export const DEFAULT_POOL_SIZE = 8;
const CONNECTION_TIMEOUT_MS = 5_000;
const IDLE_TIMEOUT_MS = 5 * 60_000;
const STATEMENT_TIMEOUT_MS = 15_000;
const LOCK_TIMEOUT_MS = 2_000;
const IDLE_TRANSACTION_TIMEOUT_MS = 5_000;
const PGX_POOL_PARAMETERS = [
  'pool_max_conns',
  'pool_min_conns',
  'pool_max_conn_idle_time',
  'pool_max_conn_lifetime',
] as const;

type PoolState = typeof globalThis & {
  platformDatabasePool?: Pool;
};

export type TransactionContext = {
  networkId?: string;
  siteId?: string;
  userId?: string;
  platformAdmin?: boolean;
  networkAdmin?: boolean;
  siteAdmin?: boolean;
  authentication?: boolean;
  notificationDelivery?: boolean;
  notificationWorker?: boolean;
  taskProducer?: boolean;
  taskWorker?: boolean;
  /** Host-only scheduler admission marker; never accepted from extension input. */
  taskScheduler?: boolean;
  sessionTokenHash?: string;
  /** Trusted host operation lifetime; these fields are never SQL/identity data. */
  signal?: AbortSignal;
  assertActive?: () => void;
  /** Trusted owning read snapshot; selected before any scoped SQL executes. */
  isolation?: 'repeatable-read';
};

export function databasePool(): Pool {
  const state = globalThis as PoolState;
  if (state.platformDatabasePool) return state.platformDatabasePool;

  const configuration = databaseConfiguration(process.env.DATABASE_URL);
  const pool = new Pool(configuration);
  pool.on('error', () => {
    console.error('PostgreSQL pool reported an idle client failure.');
  });
  state.platformDatabasePool = pool;
  return pool;
}

/** Cleanup must not create a new pool after an early startup failure. */
export async function closeDatabasePool(): Promise<void> {
  await (globalThis as PoolState).platformDatabasePool?.end();
}

export async function withTransaction<T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return runTransaction(context, false, operation);
}

export async function withReadOnlyTransaction<T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return runTransaction(context, true, operation);
}

/**
 * Validate the trusted scope before acquiring a connection.  Request and
 * plugin code can construct TransactionContext values, but it must never be
 * able to smuggle malformed or orphaned tenant identifiers into RLS settings.
 */
export function assertTransactionContext(context: TransactionContext): void {
  if (context.isolation !== undefined && context.isolation !== 'repeatable-read') {
    throw new TypeError('Transaction isolation is invalid');
  }
  for (const name of ['platformAdmin', 'networkAdmin', 'siteAdmin', 'authentication',
    'notificationDelivery', 'notificationWorker', 'taskProducer', 'taskWorker', 'taskScheduler'] as const) {
    if (context[name] !== undefined && typeof context[name] !== 'boolean') {
      throw new TypeError(`${name} must be a boolean`);
    }
  }
  for (const [name, value] of [
    ['networkId', context.networkId],
    ['siteId', context.siteId],
    ['userId', context.userId],
  ] as const) {
    if (value !== undefined && (typeof value !== 'string'
      || !/^[1-9][0-9]{0,18}$/u.test(value) || BigInt(value) > 9_223_372_036_854_775_807n)) {
      throw new TypeError(`${name} must be a positive integer identifier`);
    }
  }
  if (context.siteId !== undefined && context.networkId === undefined) {
    throw new TypeError('siteId requires networkId');
  }
}

async function runTransaction<T>(
  context: TransactionContext,
  readOnly: boolean,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  // Pool waits must not let a caller replace the admitted identity or lifetime.
  context = { ...context };
  assertTransactionContext(context);
  assertTransactionActive(context);
  const client = await databasePool().connect();
  let transactionStarted = false;
  let discard = false;
  let operationFailed = false;
  let connectionFailure: Error | undefined;
  const onClientError = (error: Error) => {
    connectionFailure ??= error;
    discard = true;
  };
  const assertActive = () => {
    assertTransactionActive(context);
    if (connectionFailure) throw connectionFailure;
  };
  client.on('error', onClientError);
  try {
    assertActive();
    transactionStarted = true;
    await client.query(context.isolation === 'repeatable-read' ? 'BEGIN ISOLATION LEVEL REPEATABLE READ' : 'BEGIN');
    assertActive();
    if (readOnly) await client.query('SET TRANSACTION READ ONLY');
    assertActive();
    await setTransactionContext(client, context);
    assertActive();
    const result = await operation(client);
    assertActive();
    await client.query('COMMIT');
    transactionStarted = false;
    assertActive();
    return result;
  } catch (error) {
    operationFailed = true;
    if (transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch {
        discard = true;
        console.error('PostgreSQL transaction rollback failed.');
      }
    }
    throw error;
  } finally {
    // Release reinstalls the pool's idle error listener before ours is removed.
    try { client.release(discard); }
    catch (error) {
      if (!operationFailed) throw error;
      console.error('PostgreSQL transaction release failed.');
    }
    finally { client.removeListener('error', onClientError); }
  }
}

function assertTransactionActive(context: TransactionContext): void {
  context.assertActive?.();
  context.signal?.throwIfAborted();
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
  const configuredMinimum = nonNegativeInteger(
    databaseURL.searchParams.get('pool_min_conns'),
    0,
    configuredMaximum,
    'pool_min_conns',
  );
  const configuredIdleTimeout = durationMilliseconds(
    databaseURL.searchParams.get('pool_max_conn_idle_time'),
    IDLE_TIMEOUT_MS,
    'pool_max_conn_idle_time',
  );
  const configuredLifetime = durationMilliseconds(
    databaseURL.searchParams.get('pool_max_conn_lifetime'),
    30 * 60_000,
    'pool_max_conn_lifetime',
  );
  for (const parameter of PGX_POOL_PARAMETERS) databaseURL.searchParams.delete(parameter);

  return {
    connectionString: databaseURL.toString(),
    max: configuredMaximum,
    min: configuredMinimum,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    application_name: 'platform-api',
    idleTimeoutMillis: configuredIdleTimeout,
    maxLifetimeSeconds: Math.ceil(configuredLifetime / 1_000),
    statement_timeout: STATEMENT_TIMEOUT_MS,
    lock_timeout: LOCK_TIMEOUT_MS,
    idle_in_transaction_session_timeout: IDLE_TRANSACTION_TIMEOUT_MS,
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
           set_config('app.notification_delivery', $8, true),
           set_config('app.notification_worker', $9, true),
           set_config('app.task_producer', $10, true),
           set_config('app.task_worker', $11, true),
           set_config('app.session_token_hash', $12, true)
  `, [
    context.networkId ?? '',
    context.siteId ?? '',
    context.userId ?? '',
    String(context.platformAdmin ?? false),
    String(context.networkAdmin ?? false),
    String(context.siteAdmin ?? false),
    String(context.authentication ?? false),
    String(context.notificationDelivery ?? false),
    String(context.notificationWorker ?? false),
    String(context.taskProducer ?? false),
    String(context.taskWorker ?? false),
    context.sessionTokenHash ?? '',
  ]);
}

function positiveInteger(raw: string | null, fallback: number): number {
  if (raw === null || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1 || value > 32) {
    throw new Error('DATABASE_URL pool_max_conns must be an integer between 1 and 32');
  }
  return value;
}

function nonNegativeInteger(
  raw: string | null,
  fallback: number,
  maximum: number,
  name: string,
): number {
  if (raw === null || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0 || value > maximum) {
    throw new Error(`DATABASE_URL ${name} must be an integer between 0 and ${maximum}`);
  }
  return value;
}

function durationMilliseconds(raw: string | null, fallback: number, name: string): number {
  if (raw === null || raw === '') return fallback;
  const match = /^(\d+)(ms|s|m|h)$/u.exec(raw);
  if (!match) throw new Error(`DATABASE_URL ${name} must use ms, s, m, or h`);
  const amount = Number(match[1]);
  const multiplier = { ms: 1, s: 1_000, m: 60_000, h: 3_600_000 }[match[2] as 'ms' | 's' | 'm' | 'h'];
  const value = amount * multiplier;
  if (!Number.isSafeInteger(value) || value < 1_000 || value > 24 * 60 * 60_000) {
    throw new Error(`DATABASE_URL ${name} must be between 1s and 24h`);
  }
  return value;
}
