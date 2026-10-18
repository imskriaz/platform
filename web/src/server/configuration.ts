import { BlockList, isIP } from 'node:net';
import { LIVE_CONTENT_DEFAULTS, LIVE_CONTENT_BOUNDS } from '@platform/extensions/live-events';
import { diagnosticConfiguration, type DiagnosticConfiguration } from '@platform/api/diagnostics';
import { requestLifetimeConfiguration } from '@platform/api/request-configuration';

export type WebConfiguration = Readonly<{
  host: string; port: number; requestTimeoutMs: number; shutdownTimeoutMs: number;
  maxRequests: number; maxApiOperations: number; maxBodyBytes: number; maxBufferedBodyBytes: number; maxHtmlBytes: number; maxContextBytes: number;
  trustedProxies: readonly string[];
  diagnostics: DiagnosticConfiguration;
}>;

function integer(environment: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number): number {
  const raw = environment[name];
  if (raw === undefined) return fallback;
  if (!/^\d+$/u.test(raw)) throw new Error(`${name} must be an integer.`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`${name} is out of range.`);
  return value;
}

export function webConfiguration(environment: NodeJS.ProcessEnv = process.env): WebConfiguration {
  const trustedProxies = (environment.TRUSTED_PROXY_HOSTS ?? '127.0.0.1,::1')
    .split(',').map((value) => value.trim()).filter(Boolean)
    .flatMap((value) => value === 'localhost' ? ['127.0.0.1', '::1'] : [value === '[::1]' ? '::1' : value]);
  if (trustedProxies.length > 32 || trustedProxies.some((value) => {
    const [address, prefix, extra] = value.split('/');
    const family = isIP(address!);
    return !family || extra !== undefined || (prefix !== undefined
      && (!/^\d+$/u.test(prefix) || Number(prefix) > (family === 4 ? 32 : 128)));
  })) {
    throw new Error('TRUSTED_PROXY_HOSTS is invalid.');
  }
  return Object.freeze({
    host: environment.WEB_HOST ?? '127.0.0.1',
    port: integer(environment, 'WEB_PORT', 3000, 1, 65535),
    requestTimeoutMs: requestLifetimeConfiguration(environment).timeoutMs,
    shutdownTimeoutMs: integer(environment, 'WEB_SHUTDOWN_TIMEOUT_MS', 30_000, 1000, 120_000),
    maxRequests: integer(environment, 'WEB_MAX_REQUESTS', 256, 1, 4096),
    maxApiOperations: integer(environment, 'WEB_MAX_API_OPERATIONS', 256, 1, 4096),
    maxBodyBytes: integer(environment, 'WEB_MAX_BODY_BYTES', 34 * 1024 * 1024, 1024, 34 * 1024 * 1024),
    maxBufferedBodyBytes: integer(environment, 'WEB_MAX_BUFFERED_BODY_BYTES', 128 * 1024 * 1024, 68 * 1024 * 1024, 512 * 1024 * 1024),
    maxHtmlBytes: integer(environment, 'WEB_MAX_HTML_BYTES', 4 * 1024 * 1024, 65536, 16 * 1024 * 1024),
    maxContextBytes: integer(environment, 'WEB_MAX_CONTEXT_BYTES', 64 * 1024, 1024, 256 * 1024),
    trustedProxies: Object.freeze(trustedProxies),
    diagnostics: diagnosticConfiguration(environment),
  });
}

export const LIVE_RESOURCE_DEFAULTS = Object.freeze({ connections: 256, payloadBytes: 1024,
  authTimeoutMs: 5000, handshakeTimeoutMs: 5000, revalidateMs: 30_000, authConcurrency: 4,
  contentSources: LIVE_CONTENT_DEFAULTS.sources, contentTimeoutMs: LIVE_CONTENT_DEFAULTS.timeoutMs,
  pingTimeoutMs: 10_000, pingIntervalMs: 25_000 });
export type LiveConfiguration = Readonly<Record<keyof typeof LIVE_RESOURCE_DEFAULTS, number>>;

export function liveConfiguration(environment: NodeJS.ProcessEnv = process.env): LiveConfiguration {
  return Object.freeze({
    connections: integer(environment, 'LIVE_MAX_CONNECTIONS', LIVE_RESOURCE_DEFAULTS.connections, 1, LIVE_CONTENT_BOUNDS.scopes),
    payloadBytes: integer(environment, 'LIVE_MAX_PAYLOAD_BYTES', LIVE_RESOURCE_DEFAULTS.payloadBytes, 256, 16384),
    authTimeoutMs: integer(environment, 'LIVE_AUTH_TIMEOUT_MS', LIVE_RESOURCE_DEFAULTS.authTimeoutMs, 1000, 10000),
    handshakeTimeoutMs: integer(environment, 'LIVE_HANDSHAKE_TIMEOUT_MS', LIVE_RESOURCE_DEFAULTS.handshakeTimeoutMs, 1000, 10000),
    revalidateMs: integer(environment, 'LIVE_REVALIDATE_MS', LIVE_RESOURCE_DEFAULTS.revalidateMs, 1000, 30000),
    authConcurrency: integer(environment, 'LIVE_AUTH_CONCURRENCY', LIVE_RESOURCE_DEFAULTS.authConcurrency, 1, 16),
    contentSources: integer(environment, 'LIVE_CONTENT_SOURCES', LIVE_RESOURCE_DEFAULTS.contentSources, 1, LIVE_CONTENT_BOUNDS.sources),
    contentTimeoutMs: integer(environment, 'LIVE_CONTENT_TIMEOUT_MS', LIVE_RESOURCE_DEFAULTS.contentTimeoutMs, 1000, LIVE_CONTENT_BOUNDS.timeoutMs),
    pingTimeoutMs: integer(environment, 'LIVE_PING_TIMEOUT_MS', LIVE_RESOURCE_DEFAULTS.pingTimeoutMs, 1000, 30000),
    pingIntervalMs: integer(environment, 'LIVE_PING_INTERVAL_MS', LIVE_RESOURCE_DEFAULTS.pingIntervalMs, 5000, 60000),
  });
}

/** HTTP and websocket upgrades use the same socket-peer trust authority. */
export function trustedProxyMatcher(addresses: readonly string[]): (address: string) => boolean {
  const list = new BlockList();
  for (const candidate of addresses) {
    const [address, prefix] = candidate.split('/');
    const family = isIP(address!) === 4 ? 'ipv4' : 'ipv6';
    if (prefix === undefined) list.addAddress(address!, family);
    else list.addSubnet(address!, Number(prefix), family);
  }
  return (raw) => {
    const address = raw.replace(/^::ffff:/u, '');
    const family = isIP(address);
    return family !== 0 && list.check(address, family === 4 ? 'ipv4' : 'ipv6');
  };
}
