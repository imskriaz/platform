import type { PoolClient } from 'pg';

/** Host-only transactional read lock. SQL validates the exact trusted tenant;
 * this function grants no write authority and returns no tenant data. Network
 * then Site locks live until the owning transaction settles. */
export async function lockActiveSite(client: PoolClient,
  tenant: Readonly<{ network_id: string; site_id: string }>, signal?: AbortSignal): Promise<boolean> {
  signal?.throwIfAborted();
  const result = await client.query<{ active: boolean }>(
    'SELECT lock_active_site($1::BIGINT, $2::BIGINT) AS active', [tenant.network_id, tenant.site_id]);
  signal?.throwIfAborted();
  if (result.rows.length !== 1 || typeof result.rows[0]?.active !== 'boolean') {
    throw new Error('The active Site lock returned an invalid result.');
  }
  return result.rows[0].active;
}
