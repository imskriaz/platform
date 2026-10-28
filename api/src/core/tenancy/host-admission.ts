import type { Pool } from 'pg';
import { databasePool } from '../../database/pool.ts';
import { parseAbsoluteSiteURL } from './site-url.ts';

/** Host admission shares the active primary/alias/redirect authority without loading Site data. */
export async function activeSiteHost(hostname: string, pool: Pick<Pool, 'query'> = databasePool()): Promise<boolean> {
  const site = parseAbsoluteSiteURL(`https://${hostname}`);
  if (site.hostname !== hostname || site.authority !== hostname || site.pathPrefix !== '/') throw new Error('Invalid Site hostname.');
  const origins = [`http://${hostname}`, `https://${hostname}`];
  const query = {
    text: `SELECT EXISTS (SELECT 1 FROM active_site_resolution
      WHERE origin = ANY($1::TEXT[])
        OR LEFT(origin, LENGTH($2::TEXT)) = $2::TEXT
        OR LEFT(origin, LENGTH($3::TEXT)) = $3::TEXT) AS allowed`,
    values: [origins, `${origins[0]}:`, `${origins[1]}:`], query_timeout: 5000,
  };
  const result = await pool.query<{ allowed: boolean }>(query);
  if (typeof result.rows[0]?.allowed !== 'boolean') throw new Error('Site host verification is unavailable.');
  return result.rows[0].allowed;
}
