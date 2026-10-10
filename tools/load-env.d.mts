export { parseEnvironmentFile as parseEnvFile } from '../api/src/core/platform/runtime-environment.ts';

export function loadEnvironment(options?: {
  cwd?: string;
  environment?: Readonly<NodeJS.ProcessEnv>;
}): NodeJS.ProcessEnv & { PLATFORM_ENV_FILE: string; PLATFORM_ENV_REFRESH_KEYS: string };
