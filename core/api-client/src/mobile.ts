import type { components } from './generated/openapi.ts';
import { ApiClient, ApiError } from './transport.ts';

export type { components, operations, paths } from './generated/openapi.ts';

type Schemas = components['schemas'];

export type MobileAuthMethods = Schemas['AuthMethods'];
export type MobileAuthSession = Schemas['AuthSession'];
export type MobileOtpRequest = Schemas['OtpRequest'];
export type MobileOtpResult = Schemas['OtpResult'];
export type MobileOtpVerification = Omit<Schemas['OtpVerify'], 'client_type'>;
export type MobilePasswordVerification = Omit<Schemas['PasswordVerify'], 'client_type'>;

export interface MobileTokenStore {
  read(): string | undefined | Promise<string | undefined>;
  write(accessToken: string): void | Promise<void>;
  clear(): void | Promise<void>;
}

export type MobileApiClientOptions = Readonly<{
  baseUrl: string;
  tokenStore: MobileTokenStore;
  sitePath?: () => string | undefined;
  requestTimeoutMs?: number;
}>;

/**
 * Framework-neutral mobile client over the generated OpenAPI contract.
 * The host application owns secure token persistence (Keychain/Keystore); this
 * package never writes access tokens to browser storage or a process-global.
 */
export class MobileApiClient {
  private readonly tokenStore: MobileTokenStore;
  private readonly transport: ApiClient;

  constructor(options: MobileApiClientOptions) {
    this.tokenStore = options.tokenStore;
    this.transport = new ApiClient({
      baseUrl: normalizedBaseUrl(options.baseUrl),
      accessToken: () => this.tokenStore.read(),
      sitePath: options.sitePath,
      credentials: 'omit',
      requestTimeoutMs: options.requestTimeoutMs,
    });
  }

  request<T>(path: string, options?: RequestInit): Promise<T> {
    return this.transport.request<T>(path, options);
  }

  authMethods(): Promise<MobileAuthMethods> {
    return this.request('/api/v1/auth/methods');
  }

  requestOtp(input: MobileOtpRequest): Promise<MobileOtpResult> {
    return this.request('/api/v1/auth/otp/request', {
      method: 'POST', body: JSON.stringify(input),
    });
  }

  async verifyOtp(input: MobileOtpVerification): Promise<MobileAuthSession> {
    const session = await this.request<MobileAuthSession>('/api/v1/auth/otp/verify', {
      method: 'POST', body: JSON.stringify({ ...input, client_type: 'mobile' }),
    });
    return this.persistAuthenticatedSession(session);
  }

  async verifyPassword(input: MobilePasswordVerification): Promise<MobileAuthSession> {
    const session = await this.request<MobileAuthSession>('/api/v1/auth/password/verify', {
      method: 'POST', body: JSON.stringify({ ...input, client_type: 'mobile' }),
    });
    return this.persistAuthenticatedSession(session);
  }

  async session(): Promise<MobileAuthSession> {
    try {
      return await this.request('/api/v1/auth/session');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) await this.tokenStore.clear();
      throw error;
    }
  }

  async logout(): Promise<void> {
    try {
      if (await this.tokenStore.read()) {
        await this.request<void>('/api/v1/auth/logout', { method: 'POST' });
      }
    } finally {
      await this.tokenStore.clear();
    }
  }

  private async persistAuthenticatedSession(session: MobileAuthSession): Promise<MobileAuthSession> {
    if (!session.authenticated || typeof session.access_token !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(session.access_token)) {
      await this.tokenStore.clear();
      throw new ApiError(502, 'invalid_mobile_session', 'The service returned an invalid mobile session. Try again.');
    }
    await this.tokenStore.write(session.access_token);
    return session;
  }
}

function normalizedBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new TypeError('The mobile API base URL must be an absolute HTTP URL.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new TypeError('The mobile API base URL must use HTTP or HTTPS.');
  }
  if (url.protocol === 'http:' && !isLoopback(url.hostname)) {
    throw new TypeError('The mobile API base URL must use HTTPS outside local development.');
  }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new TypeError('The mobile API base URL must contain only an origin.');
  }
  return url.origin;
}

function isLoopback(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}
