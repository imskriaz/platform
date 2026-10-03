export const CONNECTION_TASK_TYPE = 'channels.connect';
export const CONNECTION_TASK_QUEUE = 'connections';
export type ConnectionTaskConfiguration = Readonly<{ concurrency: number; lifetimeMs: number; artifactWaitMs: number; pollMs: number; cancellationWaitMs: number }>;

export function connectionTaskConfiguration(environment: NodeJS.ProcessEnv = process.env): ConnectionTaskConfiguration {
  const number = (key: string, fallback: number, minimum: number, maximum: number) => {
    const value = environment[key] === undefined ? fallback : Number(environment[key]);
    if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw new TypeError(`${key} is invalid.`);
    return value;
  };
  const poolSize = environment.DATABASE_URL === undefined ? DEFAULT_POOL_SIZE : databaseConfiguration(environment.DATABASE_URL).max!;
  if (poolSize < 2) throw new TypeError('Managed connection tasks require at least two pool connections.');
  return Object.freeze({ concurrency: Math.min(poolSize - 1, number('CONNECTION_TASK_CONCURRENCY', 2, 1, 8)),
    lifetimeMs: number('CONNECTION_TASK_LIFETIME_MS', 120_000, 1_000, 120_000),
    artifactWaitMs: number('CONNECTION_ARTIFACT_WAIT_MS', 10_000, 100, 15_000),
    pollMs: number('CONNECTION_TASK_POLL_MS', 250, 100, 1_000),
    cancellationWaitMs: number('CONNECTION_CANCEL_WAIT_MS', 6_000, 100, 15_000) });
}
import { databaseConfiguration, DEFAULT_POOL_SIZE } from '../../database/pool.ts';
