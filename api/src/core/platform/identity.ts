import type { PoolClient } from 'pg';

export type PlatformIdentity = { site_id: string; network_id: string; url: string; revision: string };

export async function readPlatformIdentity(client: Pick<PoolClient, 'query'>): Promise<PlatformIdentity | null> {
  const result = await client.query<PlatformIdentity>('SELECT site_id,network_id,url,revision FROM platform_site_configuration LIMIT 1');
  const row = result.rows[0];
  return row && typeof row.site_id === 'string' && typeof row.network_id === 'string'
    && typeof row.url === 'string' && typeof row.revision === 'string' ? row : null;
}
