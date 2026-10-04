import { configuredPlatformURL } from '@platform/api';

/** Explicit deployment host supplements Vite's localhost/IP defaults. */
export function developmentAllowedHosts(platformUrl = process.env.PLATFORM_URL): string[] {
  return [new URL(configuredPlatformURL(platformUrl)).hostname];
}
