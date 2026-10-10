import pg from 'pg';
import { createMarketplaceDiagnostics, recordMarketplaceDiagnostic, type MarketplaceDiagnostics } from './diagnostics.ts';
import { DEFAULT_MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY, marketplaceSubmitterMemberTypeKey } from './eligibility.ts';
import type {
  MarketplaceDatabaseClient,
  MarketplaceTransactionContext,
  MarketplaceTransactionRunner,
} from './types.ts';

const { Pool } = pg;

export interface MarketDatabase {
  pool(): pg.Pool;
  readonly transaction: MarketplaceTransactionRunner;
  close(): Promise<void>;
}

/** Each publisher owns one lazy pool. Closing the owner is terminal, even on failure. */
export function createMarketDatabase(
  environment: Readonly<NodeJS.ProcessEnv> = process.env,
  diagnostics: MarketplaceDiagnostics = createMarketplaceDiagnostics(),
): MarketDatabase {
  const connectionString = environment.DATABASE_URL;
  const memberTypeKey = marketplaceSubmitterMemberTypeKey(environment.MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY ?? DEFAULT_MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY);
  let pool: pg.Pool | undefined;
  let closed = false;
  let disposal: Promise<void> | undefined;

  function databasePool(): pg.Pool {
    if (closed) throw new Error('Marketplace database owner is closed.');
    if (pool) return pool;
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
      query_timeout: 10_000,
      lock_timeout: 2_000,
      idle_in_transaction_session_timeout: 5_000,
      application_name: 'platform-marketplace',
    });
    pool.on('error', () => recordMarketplaceDiagnostic(diagnostics, 'pool_failed'));
    return pool;
  }

  function close(): Promise<void> {
    if (disposal) return disposal;
    closed = true;
    const closing = pool;
    pool = undefined;
    disposal = Promise.resolve().then(() => closing?.end());
    return disposal;
  }

  const transaction: MarketplaceTransactionRunner = async (context, operation) => {
    const client = await databasePool().connect();
    let active = false;
    let discard = false;
    let failed = false;
    let connectionFailure: Error | undefined;
    const onError = (error: Error) => {
      connectionFailure ??= error;
      discard = true;
      recordMarketplaceDiagnostic(diagnostics, 'connection_failed');
    };
    client.on('error', onError);
    const query: MarketplaceDatabaseClient['query'] = async <Row,>(sql: string, values?: readonly unknown[]) => {
      if (connectionFailure) throw connectionFailure;
      try { return await client.query<Row & pg.QueryResultRow>(sql, values === undefined ? undefined : [...values]); }
      catch (error) {
        if (error instanceof Error && error.message === 'Query read timeout') {
          connectionFailure ??= error;
          discard = true;
          recordMarketplaceDiagnostic(diagnostics, 'query_timeout');
        }
        throw error;
      }
    };
    try {
      await query('BEGIN');
      active = true;
      await setContext({ query }, context, memberTypeKey);
      let operationActive = true;
      const operationQuery: MarketplaceDatabaseClient['query'] = async <Row,>(sql: string, values?: readonly unknown[]) => {
        if (!operationActive) throw new Error('Marketplace transaction is no longer active.');
        return query<Row>(sql, values);
      };
      let result;
      try { result = await operation({ query: operationQuery }); }
      finally { operationActive = false; }
      if (connectionFailure) throw connectionFailure;
      await query('COMMIT');
      active = false;
      if (connectionFailure) throw connectionFailure;
      return result;
    } catch (error) {
      failed = true;
      // A failed BEGIN may have reached PostgreSQL before its reply was lost.
      // A timed-out/failed connection must not receive another queued query.
      if (!active || connectionFailure) discard = true;
      else {
        try { await query('ROLLBACK'); }
        catch { discard = true; recordMarketplaceDiagnostic(diagnostics, 'rollback_failed'); }
      }
      throw error;
    } finally {
      try { client.release(discard ? new Error('Marketplace connection retired.') : undefined); }
      catch (error) {
        recordMarketplaceDiagnostic(diagnostics, 'cleanup_failed');
        if (!failed) throw error;
      }
      finally { client.removeListener('error', onError); }
    }
  };
  return { pool: databasePool, transaction, close };
}

// Package consumers have an independent default owner; publisher factories never use it.
let defaultDatabase: MarketDatabase | undefined;
function defaultOwner(): MarketDatabase { return defaultDatabase ??= createMarketDatabase(); }
export function marketDatabasePool(): pg.Pool { return defaultOwner().pool(); }
export function closeMarketDatabasePool(): Promise<void> { return defaultOwner().close(); }
export const withMarketTransaction: MarketplaceTransactionRunner = (context, operation) => defaultOwner().transaction(context, operation);

async function setContext(client: MarketplaceDatabaseClient, context: MarketplaceTransactionContext, memberTypeKey: string): Promise<void> {
  await client.query(`
    SELECT set_config('app.network_id', $1, true),
           set_config('app.site_id', $2, true),
           set_config('app.user_id', $3, true),
           set_config('app.is_platform_admin', $4, true),
           set_config('app.is_network_admin', $5, true),
           set_config('app.is_authentication', $6, true),
           set_config('app.session_token_hash', $7, true),
           set_config('app.marketplace_submitter_member_type_key', $8, true)
  `, [
    context.networkId ?? '', context.siteId ?? '', context.userId ?? '',
    String(context.platformAdmin ?? false), String(context.networkAdmin ?? false),
    String(context.authentication ?? false),
    context.sessionTokenHash ?? '',
    memberTypeKey,
  ]);
}
