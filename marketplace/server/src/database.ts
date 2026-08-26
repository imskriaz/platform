import pg from 'pg';
import type {
  MarketplaceDatabaseClient,
  MarketplaceTransactionContext,
  MarketplaceTransactionRunner,
} from './types.ts';

const { Pool } = pg;
let pool: pg.Pool | undefined;

export function marketDatabasePool(): pg.Pool {
  if (pool) return pool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required.');
  pool = new Pool({
    connectionString,
    max: 4,
    min: 0,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 300_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    statement_timeout: 15_000,
    lock_timeout: 2_000,
    idle_in_transaction_session_timeout: 5_000,
    application_name: 'alumnicommons-marketplace',
  });
  pool.on('error', (error) => console.error('Marketplace database pool failure.', error));
  return pool;
}

export const withMarketTransaction: MarketplaceTransactionRunner = async (context, operation) => {
  const client = await marketDatabasePool().connect();
  let active = false;
  try {
    await client.query('BEGIN');
    active = true;
    await setContext(client, context);
    const result = await operation(client as unknown as MarketplaceDatabaseClient);
    await client.query('COMMIT');
    active = false;
    return result;
  } catch (error) {
    if (active) await client.query('ROLLBACK').catch((rollbackError) => console.error('Marketplace rollback failed.', rollbackError));
    throw error;
  } finally {
    client.release();
  }
};

async function setContext(client: pg.PoolClient, context: MarketplaceTransactionContext): Promise<void> {
  await client.query(`
    SELECT set_config('app.network_id', $1, true),
           set_config('app.site_id', $2, true),
           set_config('app.user_id', $3, true),
           set_config('app.is_platform_admin', $4, true),
           set_config('app.is_network_admin', $5, true),
           set_config('app.is_authentication', $6, true),
           set_config('app.session_token_hash', $7, true)
  `, [
    context.networkId ?? '', context.siteId ?? '', context.userId ?? '',
    String(context.platformAdmin ?? false), String(context.networkAdmin ?? false),
    String(context.authentication ?? false),
    context.sessionTokenHash ?? '',
  ]);
}
