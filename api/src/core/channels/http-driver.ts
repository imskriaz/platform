import {
  NotificationSendFailedError,
  type ConfiguredChannel,
  type DriverMessage,
  type DriverResult,
  type DriverSendContext,
  type NotificationChannelDriver,
  type NotificationProviderHttp,
  notificationWireAttachments,
} from '@platform/notification-contracts';
import { NotificationEncryptionKeyUnavailableError } from './errors.ts';
import { resolve4, resolve6 } from 'node:dns/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { ChannelCredentialVault } from './credential-vault.ts';
import { boundedInteger } from './validation.ts';
import { OutboundBulkheadError, OutboundCircuitOpenError, OutboundHttpClient, OutboundTimeoutError } from '../http/outbound.ts';

const DEFAULT_TIMEOUT_MS = 4_000;
const MAXIMUM_RESPONSE_BYTES = 8_192;
const GLOBAL_IPV6 = new BlockList();
GLOBAL_IPV6.addSubnet('2000::', 3, 'ipv6');
const NON_GLOBAL_IPV6 = new BlockList();
NON_GLOBAL_IPV6.addSubnet('2001::', 23, 'ipv6');
NON_GLOBAL_IPV6.addSubnet('2001:db8::', 32, 'ipv6');
NON_GLOBAL_IPV6.addSubnet('2002::', 16, 'ipv6');
NON_GLOBAL_IPV6.addSubnet('3fff::', 20, 'ipv6');

type Fetch = typeof globalThis.fetch;
type DnsResolver = {
  resolve4(hostname: string): Promise<string[]>;
  resolve6(hostname: string): Promise<string[]>;
};

export class HttpJsonNotificationDriver implements NotificationChannelDriver {
  readonly key = 'core.http-json';
  readonly supportedTypes = ['mail', 'sms', 'whatsapp', 'push'] as const;
  readonly configurationMode = 'manual' as const;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly credentialVault: ChannelCredentialVault;
  private readonly outbound: OutboundHttpClient;

  constructor(
    fetchImplementation: Fetch | undefined = undefined,
    environment: NodeJS.ProcessEnv = process.env,
    resolver: DnsResolver = { resolve4, resolve6 },
    outboundClient?: OutboundHttpClient,
  ) {
    this.environment = environment;
    this.credentialVault = new ChannelCredentialVault(environment);
    this.outbound = outboundClient ?? new OutboundHttpClient({
      timeoutMs: 5_000,
      fetchImpl: fetchImplementation ?? ((input, init) => pinnedFetch(input, init, resolver)),
    });
  }

  ready(channel: ConfiguredChannel): boolean {
    try {
      httpChannelConfiguration(channel, this.environment, this.credentialVault);
      return true;
    } catch {
      return false;
    }
  }

  async send(
    channel: ConfiguredChannel,
    message: DriverMessage,
    context: DriverSendContext = standaloneDriverContext(),
  ): Promise<DriverResult> {
    const configuration = httpChannelConfiguration(channel, this.environment, this.credentialVault);
    const headers = new Headers({
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'Idempotency-Key': message.idempotencyKey,
      'User-Agent': 'Platform-Notification/1',
    });
    headers.set('Authorization', `Bearer ${configuration.token}`);

    let response: Pick<Response, 'ok' | 'status' | 'headers'> & { discard(): Promise<void> };
    try {
      const body = JSON.stringify({
        type: message.type, to: message.to,
        ...(message.from === undefined ? {} : { from: message.from }),
        ...(message.subject === undefined ? {} : { subject: message.subject }),
        ...(message.actionPath === undefined ? {} : { action_path: message.actionPath }),
        body: message.body,
        ...(message.attachments?.length ? { attachments: notificationWireAttachments(message, (content) => Buffer.from(content).toString('base64')) } : {}),
      });
      const signal = AbortSignal.any([context.signal, AbortSignal.timeout(configuration.timeout)]);
      response = responseAdapter(await this.outbound.request(configuration.endpoint, {
        method: 'POST', headers, body, redirect: 'error', signal,
      }));
    } catch (error) {
      if (error instanceof NotificationSendFailedError) throw error;
      const retryable = error instanceof TypeError
        || isRetryableProviderNetworkError(error)
        || error instanceof OutboundBulkheadError
        || error instanceof OutboundCircuitOpenError
        || error instanceof OutboundTimeoutError;
      throw new NotificationSendFailedError('The notification provider could not be reached.', retryable);
    }

    const messageId = providerMessageId(response.headers.get('x-message-id'));
    const contentLength = response.headers.get('content-length');
    if (contentLength && (
      !/^(?:0|[1-9][0-9]*)$/u.test(contentLength)
      || Number(contentLength) > MAXIMUM_RESPONSE_BYTES
    )) {
      await response.discard();
      throw new NotificationSendFailedError('The notification provider returned an invalid response.');
    }
    await response.discard();
    if (response.ok) return messageId === undefined ? {} : { providerMessageId: messageId };
    throw new NotificationSendFailedError(
      'The notification provider rejected the message.',
      response.status === 408 || response.status === 429 || response.status >= 500,
    );
  }
}

/** Plugins use the same origin, DNS pinning, deadline and bulkhead authority. */
export function notificationProviderHttp(environment: NodeJS.ProcessEnv = process.env): NotificationProviderHttp {
  const outbound = new OutboundHttpClient({ timeoutMs: 5_000, fetchImpl: (input, init) => pinnedFetch(input, init, { resolve4, resolve6 }) });
  return Object.freeze({ request(endpoint: string, init: RequestInit) {
    return outbound.request(notificationEndpointURL(endpoint, environment), { ...init, redirect: 'error' });
  } });
}

async function discardBody(response: Response): Promise<void> {
  try { await response.body?.cancel(); } catch {
    // Provider acceptance is authoritative once bounded response headers have
    // arrived; disposal failure must not turn an accepted send into a retry.
  }
}

async function pinnedFetch(input: RequestInfo | URL, init: RequestInit | undefined, resolver: DnsResolver): Promise<Response> {
  const endpoint = input instanceof Request ? input.url : String(input);
  const headers = new Headers(init?.headers);
  const body = typeof init?.body === 'string' ? init.body : '';
  const pinned = await pinnedPost(endpoint, headers, body, init?.signal ?? new AbortController().signal, resolver);
  await pinned.discard();
  return new Response(null, { status: pinned.status, headers: pinned.headers });
}

function responseAdapter(response: Response) {
  return { ok: response.ok, status: response.status, headers: response.headers, discard: () => discardBody(response) };
}

async function pinnedPost(
  endpoint: string,
  headers: Headers,
  body: string,
  signal: AbortSignal,
  resolver: DnsResolver,
) {
  const url = new URL(endpoint);
  const hostname = url.hostname.replace(/^\[|\]$/gu, '');
  const local = ['localhost', '127.0.0.1', '::1'].includes(hostname.toLowerCase());
  let addresses: readonly string[];
  try { addresses = local ? [hostname] : await resolveProviderAddresses(hostname, resolver); } catch (error) {
    throw new NotificationSendFailedError(
      'The notification provider address is unavailable.',
      isRetryableProviderNetworkError(error),
    );
  }
  const address = addresses[0]!;
  return new Promise<Pick<Response, 'ok' | 'status' | 'headers'> & { discard(): Promise<void> }>((resolve, reject) => {
    const requestHeaders: Record<string, string> = {};
    headers.forEach((value, key) => { requestHeaders[key] = value; });
    const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)({
      protocol: url.protocol,
      hostname: address,
      port: url.port || undefined,
      path: `${url.pathname}${url.search}`,
      method: 'POST',
      servername: url.protocol === 'https:' ? hostname : undefined,
      headers: { ...requestHeaders, Host: url.host },
      signal,
    }, (response) => {
      const responseHeaders = new Headers();
      for (const [key, value] of Object.entries(response.headers)) {
        if (Array.isArray(value)) for (const item of value) responseHeaders.append(key, item);
        else if (value !== undefined) responseHeaders.set(key, String(value));
      }
      resolve({
        ok: response.statusCode !== undefined && response.statusCode >= 200 && response.statusCode < 300,
        status: response.statusCode ?? 0,
        headers: responseHeaders,
        discard: async () => { response.destroy(); },
      });
    });
    request.once('error', reject);
    request.end(body);
  });
}

function standaloneDriverContext(): DriverSendContext {
  const timeoutMs = 75_000;
  return { signal: AbortSignal.timeout(timeoutMs), deadlineAt: Date.now() + timeoutMs };
}

export async function resolveProviderAddresses(
  hostname: string,
  resolver: DnsResolver = { resolve4, resolve6 },
  timeoutMs = 1_000,
): Promise<readonly string[]> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const resolutions = await Promise.race([
      Promise.allSettled([resolver.resolve4(hostname), resolver.resolve6(hostname)]),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(Object.assign(
          new Error('provider DNS resolution timed out'), { code: 'ETIMEDOUT' },
        )), timeoutMs);
      }),
    ]);
    const addresses = resolutions.flatMap((result) => result.status === 'fulfilled' ? result.value : []);
    if (addresses.length === 0) {
      const temporary = resolutions.find((result): result is PromiseRejectedResult => (
        result.status === 'rejected'
        && (result.reason as NodeJS.ErrnoException | undefined)?.code === 'EAI_AGAIN'
      ));
      if (temporary) throw temporary.reason;
      throw Object.assign(new Error('provider DNS resolution failed'), { code: 'ENOTFOUND' });
    }
    if (addresses.length > 16 || addresses.some((address) => !isGlobalAddress(address))) {
      throw Object.assign(new Error('provider DNS resolution is not globally routable'), {
        code: 'ERR_NOTIFICATION_ADDRESS_BLOCKED',
      });
    }
    return Object.freeze([...new Set(addresses)]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export function isGlobalAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const octets = address.split('.').map(Number);
    const [a, b, c] = octets;
    return !(a === 0 || a === 10 || a === 127 || a! >= 224
      || (a === 100 && b! >= 64 && b! <= 127)
      || (a === 169 && b === 254) || (a === 172 && b! >= 16 && b! <= 31)
      || (a === 192 && b === 168) || (a === 192 && b === 0)
      || (a === 192 && b === 0 && c === 2) || (a === 198 && (b === 18 || b === 19))
      || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113));
  }
  if (version === 6) {
    return GLOBAL_IPV6.check(address, 'ipv6') && !NON_GLOBAL_IPV6.check(address, 'ipv6');
  }
  return false;
}

export function notificationEndpointURL(
  value: string | number | boolean | undefined,
  environment: NodeJS.ProcessEnv = process.env,
): string {
  if (typeof value !== 'string' || value.length > 2_048) {
    throw new NotificationSendFailedError('The notification provider endpoint is unavailable.');
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new NotificationSendFailedError('The notification provider endpoint is invalid.');
  }
  const hostname = url.hostname.replace(/^\[|\]$/gu, '').toLowerCase();
  const localDevelopment = environment.NODE_ENV !== 'production'
    && ['localhost', '127.0.0.1', '::1'].includes(hostname);
  const allowedOrigins = providerOrigins(environment.NOTIFICATION_PROVIDER_ORIGINS);
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && localDevelopment))
    || url.username !== ''
    || url.password !== ''
    || url.hash !== ''
    || url.search !== ''
    || (!localDevelopment && (isIpLiteral(hostname) || !allowedOrigins.has(url.origin)))
  ) throw new NotificationSendFailedError('The notification provider endpoint is invalid.');
  return url.toString();
}

function isIpLiteral(hostname: string): boolean {
  return hostname.includes(':') || /^\d{1,3}(?:\.\d{1,3}){3}$/u.test(hostname);
}

function httpChannelConfiguration(
  channel: ConfiguredChannel,
  environment: NodeJS.ProcessEnv,
  credentialVault: ChannelCredentialVault,
) {
  const sealedCredential = channel.metadata.credential_ciphertext;
  if (typeof sealedCredential !== 'string') {
    throw new NotificationSendFailedError('The notification provider credential is unavailable.');
  }
  let token: string;
  try { token = credentialVault.open(channel, sealedCredential); } catch (error) {
    throw new NotificationSendFailedError(
      'The notification provider credential is unavailable.',
      error instanceof NotificationEncryptionKeyUnavailableError,
    );
  }
  return {
    endpoint: notificationEndpointURL(channel.metadata.endpoint_url, environment),
    timeout: boundedInteger(channel.metadata.timeout_ms, DEFAULT_TIMEOUT_MS, 250, 5_000),
    token,
  };
}

function providerOrigins(raw: string | undefined): ReadonlySet<string> {
  const origins = new Set<string>();
  for (const value of raw?.split(',') ?? []) {
    try {
      const url = new URL(value.trim());
      if (
        url.protocol === 'https:'
        && url.pathname === '/'
        && url.search === ''
        && url.hash === ''
        && url.username === ''
        && url.password === ''
        && !isIpLiteral(url.hostname.replace(/^\[|\]$/gu, ''))
      ) origins.add(url.origin);
    } catch {
      // Invalid entries are ignored so configuration fails closed.
    }
  }
  return origins;
}

function providerMessageId(value: string | null): string | undefined {
  if (!value) return undefined;
  const normalized = value.trim();
  return normalized.length > 0 && Buffer.byteLength(normalized, 'utf8') <= 255
    ? normalized
    : undefined;
}

export function isRetryableProviderNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return true;
  const code = (error as NodeJS.ErrnoException).code;
  return code !== undefined && [
    'EAI_AGAIN', 'ENOTFOUND', 'ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT',
    'ENETUNREACH', 'EHOSTUNREACH', 'EPIPE',
  ].includes(code);
}
