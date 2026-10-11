import { drizzle } from 'drizzle-orm/node-postgres';
import type { PoolClient, QueryResultRow } from 'pg';

/** Bind builders to the already authorized transaction; never open another pool. */
export function transactionOrm(client: PoolClient) {
  return drizzle(client, { logger: false });
}

/** Keep native pg errors, parsers and row objects at the existing repository port. */
export function executeOrm<Row extends QueryResultRow = QueryResultRow>(
  client: PoolClient,
  query: { toSQL(): { sql: string; params: unknown[] } },
) {
  const { sql, params } = query.toSQL();
  return client.query<Row>(sql, params);
}
