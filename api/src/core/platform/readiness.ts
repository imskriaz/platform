import type { Pool } from 'pg';
import { databasePool } from '../../database/pool.ts';
import { notificationWorkerHealthy } from './notification-worker-health.ts';
import { parseAbsoluteSiteURL } from '../tenancy/site-url.ts';
import { runtimeFailed } from './runtime-failure.ts';

export class InvalidPlatformConfigurationError extends Error {}

const reportedReadinessFailures = new Set<string>();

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
  reportFailure: (area: string, error?: unknown) => void = reportReadinessFailure,
): Promise<boolean> {
  if (runtimeFailed()) return false;
  let url: string;
  try {
    url = configuredPlatformURL(rawPlatformURL);
  } catch (error) {
    reportFailure('platform_url', error);
    return false;
  }
  reportedReadinessFailures.delete('platform_url');
  if (!workerHealthy()) {
    reportFailure('notification_worker');
    return false;
  }
  reportedReadinessFailures.delete('notification_worker');
  try {
    const result = await pool.query<{ valid: boolean }>(`
      SELECT EXISTS(
        SELECT 1 FROM active_site_resolution
        WHERE url=$1 AND path_prefix='/' AND is_primary
      ) AS valid`, [url]);
    const ready = result.rows[0]?.valid === true;
    reportedReadinessFailures.delete('database');
    if (ready) reportedReadinessFailures.delete('platform_site');
    else reportFailure('platform_site');
    return ready;
  } catch (error) {
    reportFailure('database', error);
    return false;
  }
}

function reportReadinessFailure(area: string, error?: unknown): void {
  if (reportedReadinessFailures.has(area)) return;
  reportedReadinessFailures.add(area);
  const message = `Platform readiness check failed for ${area}.`;
  if (error instanceof Error) console.error(message, error);
  else console.error(message);
}
