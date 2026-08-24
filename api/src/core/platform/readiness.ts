import type { Pool } from 'pg';
import { databasePool } from '../../database/pool.ts';
import { notificationWorkerHealthy } from './notification-worker-health.ts';
import { parseAbsoluteSiteURL } from '../tenancy/site-url.ts';

export class InvalidPlatformConfigurationError extends Error {}

export function configuredPlatformURL(raw = process.env.PLATFORM_URL): string {
  if (!raw) throw new InvalidPlatformConfigurationError('PLATFORM_URL is required.');
  try {
    const parsed = parseAbsoluteSiteURL(raw);
    if (parsed.url !== raw || parsed.pathPrefix !== '/') throw new InvalidPlatformConfigurationError('PLATFORM_URL must be a canonical root Site URL.');
    return parsed.url;
  } catch (error) {
    if (error instanceof InvalidPlatformConfigurationError) throw error;
    throw new InvalidPlatformConfigurationError('PLATFORM_URL must be a canonical root Site URL.', { cause: error });
  }
}

export async function applicationReady(
  pool: Pick<Pool, 'query'> = databasePool(),
  rawPlatformURL = process.env.PLATFORM_URL,
  workerHealthy: () => boolean = notificationWorkerHealthy,
): Promise<boolean> {
  let url: string;
  try {
    url = configuredPlatformURL(rawPlatformURL);
  } catch {
    return false;
  }
  if (!workerHealthy()) return false;
  try {
    const result = await pool.query<{ valid: boolean }>(`
      SELECT EXISTS(
        SELECT 1 FROM active_site_resolution
        WHERE url=$1 AND path_prefix='/' AND is_primary
      ) AS valid`, [url]);
    return result.rows[0]?.valid === true;
  } catch {
    return false;
  }
}
