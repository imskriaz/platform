import { randomBytes } from 'node:crypto';
import type {
  AuthSession,
  BrowserAuthAuthorizeInput,
  BrowserAuthExchangeInput,
  BrowserAuthStartInput,
  OtpResult,
  OtpVerifyInput,
} from '@alumnicommons/api-client';
import { withTransaction } from '../../database/pool.ts';
import { tenantResolver, type TenantContext } from '../tenancy/resolver.ts';
import {
  authorizeBrowserFlow,
  exchangeBrowserFlow,
  startBrowserFlow,
  type BrowserAuthorization,
  type BrowserExchange,
  type BrowserFlowDependencies,
  type BrowserStart,
  type ResolveTenantURL,
} from './browser-service.ts';
import { generateOtp, generateToken, hashOtp, hashesMatch, hashToken, validOpaqueValue } from './crypto.ts';
import {
  InvalidCredentialsError,
  OtpDeliveryUnavailableError,
  OtpRequestLimitedError,
  OtpRequestThrottledError,
  TooManyAttemptsError,
} from './errors.ts';
import { AuthenticationRepository } from './repository.ts';
import { normalizeEmail, validEmail } from './validation.ts';

const OTP_TTL_MS = 10 * 60_000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60_000;

export type AuthenticationServiceContract = Pick<
  AuthenticationService,
  | 'authorizeBrowserFlow'
  | 'exchangeBrowserFlow'
  | 'logout'
  | 'requestOtp'
  | 'session'
  | 'startBrowserFlow'
  | 'verifyOtp'
>;

export class AuthenticationService {
  private readonly repository: AuthenticationRepository;
  private readonly devEcho: boolean;
  private readonly otpPepper: Uint8Array;
  private readonly resolveTenant: ResolveTenantURL;

  constructor(
    repository: AuthenticationRepository = new AuthenticationRepository(),
    environment: NodeJS.ProcessEnv = process.env,
    resolveTenant: ResolveTenantURL = (origin, path) => tenantResolver().resolve(origin, path),
  ) {
    this.repository = repository;
    this.resolveTenant = resolveTenant;
    this.devEcho = environment.AUTH_OTP_DEV_ECHO === 'true';
    const configuredPepper = environment.AUTH_OTP_PEPPER ?? '';
    if (Buffer.byteLength(configuredPepper, 'utf8') >= 32) {
      this.otpPepper = Buffer.from(configuredPepper);
    } else if (this.devEcho) {
      this.otpPepper = randomBytes(32);
    } else {
      throw new OtpDeliveryUnavailableError('AUTH_OTP_PEPPER must contain at least 32 characters.');
    }
  }

  async requestOtp(tenant: TenantContext, rawEmail: string): Promise<OtpResult> {
    const email = normalizeEmail(rawEmail);
    if (!validEmail(email)) throw new InvalidCredentialsError();
    if (!this.devEcho) throw new OtpDeliveryUnavailableError();

    const code = generateOtp();
    const stored = await withTransaction(
      authenticationContext(tenant),
      async (client) => {
        const user = await this.repository.userByEmail(client, tenant, email);
        if (!user) return false;
        const result = await this.repository.storeOtp(
          client,
          tenant,
          email,
          hashOtp(code, this.otpPepper),
          new Date(Date.now() + OTP_TTL_MS),
        );
        if (result === 'throttled') throw new OtpRequestThrottledError();
        if (result === 'limited') throw new OtpRequestLimitedError();
        return true;
      },
    );

    return {
      email,
      expires_in: OTP_TTL_MS / 1_000,
      ...(stored ? { dev_code: code } : {}),
    };
  }

  async verifyOtp(tenant: TenantContext, input: OtpVerifyInput): Promise<AuthSession> {
    const email = normalizeEmail(input.email);
    const code = input.code.trim();
    if (
      !validEmail(email)
      || !/^\d{6}$/u.test(code)
      || !['mobile', 'web'].includes(input.client_type)
    ) {
      throw new InvalidCredentialsError();
    }

    const result = await withTransaction(
      authenticationContext(tenant),
      async (client) => {
        const state = await this.repository.verificationState(client, tenant, email);
        if (!state) throw new InvalidCredentialsError();
        if (state.attempts >= state.maxAttempts) throw new TooManyAttemptsError();

        const valid = state.expiresAt.getTime() > Date.now()
          && hashesMatch(hashOtp(code, this.otpPepper), state.codeHash);
        if (!valid) {
          await this.repository.recordFailedAttempt(client, state.challengeId);
          return { authenticated: false as const };
        }

        await this.repository.consumeOtp(client, state.challengeId);
        const token = generateToken();
        const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
        await this.repository.createSession(
          client,
          state.user.id,
          hashToken(token),
          input.client_type,
          expiresAt,
        );
        return { authenticated: true as const, token, expiresAt, user: state.user };
      },
    );
    if (!result.authenticated) throw new InvalidCredentialsError();

    return {
      authenticated: true,
      access_token: result.token,
      user: result.user,
      expires_at: result.expiresAt.toISOString(),
    };
  }

  async session(tenant: TenantContext, token: string): Promise<AuthSession> {
    const credential = token.trim();
    if (!validOpaqueValue(credential)) return { authenticated: false };
    const tokenHash = hashToken(credential);
    const state = await withTransaction(
      {
        networkId: tenant.network_id,
        siteId: tenant.site_id,
        sessionTokenHash: tokenHash,
      },
      (client) => this.repository.sessionByHash(client, tenant, tokenHash),
    );
    if (!state) return { authenticated: false };
    return {
      authenticated: true,
      user: state.user,
      expires_at: state.expiresAt.toISOString(),
    };
  }

  async logout(tenant: TenantContext, token: string): Promise<void> {
    const credential = token.trim();
    if (!validOpaqueValue(credential)) return;
    const tokenHash = hashToken(credential);
    await withTransaction(
      {
        networkId: tenant.network_id,
        siteId: tenant.site_id,
        sessionTokenHash: tokenHash,
      },
      (client) => this.repository.revoke(client, tokenHash),
    );
  }

  startBrowserFlow(
    tenant: TenantContext,
    requestOrigin: string,
    sessionToken: string,
    input: BrowserAuthStartInput,
  ): Promise<BrowserStart> {
    return startBrowserFlow(this.browserDependencies(), tenant, requestOrigin, sessionToken, input);
  }

  authorizeBrowserFlow(
    source: TenantContext,
    sessionToken: string,
    input: BrowserAuthAuthorizeInput,
  ): Promise<BrowserAuthorization> {
    return authorizeBrowserFlow(this.browserDependencies(), source, sessionToken, input);
  }

  exchangeBrowserFlow(
    target: TenantContext,
    requestOrigin: string,
    flowCookie: string,
    input: BrowserAuthExchangeInput,
  ): Promise<BrowserExchange> {
    return exchangeBrowserFlow(this.browserDependencies(), target, requestOrigin, flowCookie, input);
  }

  private browserDependencies(): BrowserFlowDependencies {
    return {
      repository: this.repository,
      resolveTenant: this.resolveTenant,
      session: (tenant, token) => this.session(tenant, token),
      otpPepper: this.otpPepper,
    };
  }
}

function authenticationContext(tenant: TenantContext) {
  return {
    networkId: tenant.network_id,
    siteId: tenant.site_id,
    authentication: true,
  };
}

type AuthenticationState = typeof globalThis & {
  alumniCommonsAuthenticationService?: AuthenticationService;
};

export function authenticationService(): AuthenticationService {
  const state = globalThis as AuthenticationState;
  state.alumniCommonsAuthenticationService ??= new AuthenticationService();
  return state.alumniCommonsAuthenticationService;
}
