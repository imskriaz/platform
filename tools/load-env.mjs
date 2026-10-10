import path from 'node:path';
import { parseEnvironmentFile, readEnvironmentFile, routingEnvironmentKeys } from '../api/src/core/platform/runtime-environment.ts';

export const parseEnvFile = parseEnvironmentFile;

/** Exported values win. Refresh ownership is launcher-produced, never file-supplied. */
export function loadEnvironment({ cwd = process.cwd(), environment = process.env } = {}) {
  const envPath = path.resolve(environment.PLATFORM_ENV_FILE ?? path.join(cwd, '.env'));
  const fileValues = readEnvironmentFile(envPath, { optional: true })?.values ?? {};
  const merged = { ...fileValues, ...environment };
  delete merged.PLATFORM_ENV_REFRESH_KEYS;
  merged.PLATFORM_ENV_FILE = envPath;
  merged.PLATFORM_ENV_REFRESH_KEYS = routingEnvironmentKeys.filter((key) => Object.hasOwn(fileValues, key) && !Object.hasOwn(environment, key)).join(',');
  return merged;
}
