import type { Pool } from 'pg';
import { databasePool } from '../../database/pool.ts';
import { notificationWorkerHealthy } from './notification-worker-health.ts';
import { parseAbsoluteSiteURL } from '../tenancy/site-url.ts';
import { runtimeFailed } from './runtime-failure.ts';
import { refreshRuntimeEnvironment } from './runtime-environment.ts';
import path from 'node:path';
import { requiredMigrationVersions } from '../../../../tools/postgres-migrations.mjs';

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
  rawPlatformURL?: string,
  workerHealthy: () => boolean = notificationWorkerHealthy,
  reportFailure: (area: string, error?: unknown) => void = reportReadinessFailure,
): Promise<boolean> {
  refreshRuntimeEnvironment();
  if (runtimeFailed()) return false;
  try {
    configuredPlatformURL(rawPlatformURL ?? process.env.PLATFORM_URL);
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
    const directory = path.basename(process.cwd());
    const versions = await requiredMigrationVersions([path.resolve(process.cwd(), directory === 'api' ? 'db/migrations' : directory === 'web' ? '../api/db/migrations' : 'api/db/migrations')]);
    const result = await pool.query<{ ready: boolean }>(`SELECT
      COUNT(*) = cardinality($1::BIGINT[]) AND
      COALESCE(bool_and(version_id = ANY($1::BIGINT[])), FALSE) AS ready
      FROM platform_applied_migration`, [versions]);
    if (result.rows[0]?.ready !== true) {
      reportFailure('schema');
      return false;
    }
    reportedReadinessFailures.delete('schema');
    reportedReadinessFailures.delete('database');
    reportedReadinessFailures.delete('platform_site');
    return true;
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
