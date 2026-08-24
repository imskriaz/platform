import { randomBytes } from 'node:crypto';
import type {
  AuthSession,
  BrowserAuthAuthorizeInput,
  BrowserAuthExchangeInput,
  BrowserAuthStartInput,
  OtpResult,
  OtpRequestInput,
  OtpVerifyInput,
  PasswordVerifyInput,
} from '@alumnicommons/api-client';
import { withTransaction } from '../../database/pool.ts';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import { tenantResolver, type TenantContext } from '../tenancy/resolver.ts';
import {
  notificationDelivery,
  type NotificationDeliveryContract,
  type UnboundPreparedQueuedNotification,
} from '../channels/index.ts';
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
import {
  generateOtp,
  generateToken,
  hashOtp,
  hashesMatch,
  hashToken,
  PasswordKdfBusyError,
  validOpaqueValue,
  verifyPassword as verifyPasswordHash,
} from './crypto.ts';
import {
  AuthenticationBusyError,
  InvalidCredentialsError,
  OtpDeliveryUnavailableError,
  OtpRequestLimitedError,
  OtpRequestThrottledError,
  TooManyAttemptsError,
} from './errors.ts';
import { AuthenticationRepository } from './repository.ts';
import { normalizeIdentity, validIdentity } from './validation.ts';

const OTP_TTL_MS = 10 * 60_000;
const OTP_DELIVERY_TTL_MS = 8 * 60_000;
const OTP_RESPONSE_FLOOR_MS = 150;
const SESSION_TTL_MS = 7 * 24 * 60 * 60_000;
const DUMMY_PASSWORD_HASH = 'scrypt$16384$8$1$AAECAwQFBgcICQoLDA0ODw$ZWTuDY0OIBMSszmD8PALOfnBcGgn1awiHOcymCK_MU4';

export type AuthenticationServiceContract = Pick<
  AuthenticationService,
  | 'authorizeBrowserFlow'
  | 'exchangeBrowserFlow'
  | 'logout'
  | 'otpAvailability'
  | 'requestOtp'
  | 'session'
  | 'startBrowserFlow'
  | 'verifyOtp'
  | 'verifyPassword'
>;

export type OtpDeliveryAvailability = {
  email: boolean;
  phone: boolean;
};

type AuthenticationTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class AuthenticationService {
  private readonly repository: AuthenticationRepository;
  private readonly devEcho: boolean;
  private readonly otpPepper?: Uint8Array;
  private readonly delivery: () => NotificationDeliveryContract;
  private readonly runTransaction: AuthenticationTransactionRunner;
  private readonly resolveTenant: ResolveTenantURL;

  constructor(
    repository: AuthenticationRepository = new AuthenticationRepository(),
    environment: NodeJS.ProcessEnv = process.env,
    resolveTenant: ResolveTenantURL = (origin, path) => tenantResolver().resolve(origin, path),
    delivery: () => NotificationDeliveryContract = notificationDelivery,
    runTransaction: AuthenticationTransactionRunner = withTransaction,
  ) {
    this.repository = repository;
    this.resolveTenant = resolveTenant;
    this.delivery = delivery;
    this.runTransaction = runTransaction;
    this.devEcho = environment.AUTH_OTP_DEV_ECHO === 'true' && environment.NODE_ENV !== 'production';
    const configuredPepper = environment.AUTH_OTP_PEPPER ?? '';
    if (Buffer.byteLength(configuredPepper, 'utf8') >= 32) {
      this.otpPepper = Buffer.from(configuredPepper);
    } else if (this.devEcho) {
      this.otpPepper = randomBytes(32);
    }
  }

  async requestOtp(tenant: TenantContext, input: OtpRequestInput): Promise<OtpResult> {
    const responseStartedAt = Date.now();
    const identity = normalizeIdentity(input.identity_type, input.identity);
    if (!validIdentity(input.identity_type, identity)) throw new InvalidCredentialsError();
    const pepper = this.requireOtpPepper();

    const channel = otpChannel(input.identity_type);
    const delivery = this.delivery();
    if (!this.devEcho && !await delivery.available(tenant, channel, true)) {
      throw new OtpDeliveryUnavailableError();
    }

    const code = generateOtp();
    const codeHash = hashOtp(code, pepper);
    const deliveryRequestId = randomBytes(16).toString('hex');
    const deliveryBody = `Your sign-in code is ${code}. It expires in 10 minutes.`;
    try {
      const preparedNotification: UnboundPreparedQueuedNotification | undefined = this.devEcho
        ? undefined
        : await delivery.prepareQueuedNotification(tenant, {
          type: channel,
          recipient: identity,
          notificationType: 'core.auth.login-otp',
          ...(channel === 'mail' ? { subject: 'Your sign-in code' } : {}),
          body: deliveryBody,
          visibility: 'delivery_only',
          sensitive: true,
          deliveryMode: 'queued',
          supersedePending: true,
          expiresAt: new Date(Date.now() + OTP_DELIVERY_TTL_MS),
          idempotencyKey: `auth.login-otp.${deliveryRequestId}`,
        });
      await this.runTransaction(
        { ...authenticationContext(tenant), notificationDelivery: true },
        async (client) => {
          const user = await this.repository.userByIdentity(client, tenant, input.identity_type, identity);
          const result = await this.repository.storeOtp(
            client,
            tenant,
            identity,
            channel,
            user?.id,
            codeHash,
            new Date(Date.now() + OTP_TTL_MS),
          );
          if (result === 'throttled') throw new OtpRequestThrottledError();
          if (result === 'limited') throw new OtpRequestLimitedError();
          if (user && preparedNotification) {
            await delivery.reservePreparedQueuedInTransaction(client, tenant, preparedNotification, user.id);
          }
        },
      );
    } catch (error) {
      if (error instanceof OtpRequestThrottledError || error instanceof OtpRequestLimitedError) throw error;
      throw new OtpDeliveryUnavailableError(
        error instanceof Error ? error.message : 'OTP delivery is unavailable.',
      );
    }

    await waitForOtpResponseFloor(responseStartedAt);

    return {
      identity_type: input.identity_type,
      identity,
      expires_in: OTP_TTL_MS / 1_000,
      ...(this.devEcho ? { dev_code: code } : {}),
    };
  }

  async otpAvailability(tenant: TenantContext): Promise<OtpDeliveryAvailability> {
    if (!this.otpPepper) return { email: false, phone: false };
    if (this.devEcho) return { email: true, phone: true };
    const delivery = this.delivery();
    const [email, phone] = await Promise.all([
      delivery.available(tenant, 'mail', true),
      delivery.available(tenant, 'sms', true),
    ]);
    return { email, phone };
  }

  async verifyOtp(tenant: TenantContext, input: OtpVerifyInput): Promise<AuthSession> {
    const identity = normalizeIdentity(input.identity_type, input.identity);
    const code = input.code.trim();
    if (
      !validIdentity(input.identity_type, identity)
      || !/^\d{6}$/u.test(code)
      || !['mobile', 'web'].includes(input.client_type)
    ) {
      throw new InvalidCredentialsError();
    }

    const result = await this.runTransaction(
      authenticationContext(tenant),
      async (client) => {
        const state = await this.repository.verificationState(
          client,
          tenant,
          input.identity_type,
          identity,
          otpChannel(input.identity_type),
        );
        if (!state) throw new InvalidCredentialsError();
        if (state.attempts >= state.maxAttempts) throw new TooManyAttemptsError();

        const valid = state.expiresAt.getTime() > Date.now()
          && hashesMatch(hashOtp(code, this.requireOtpPepper()), state.codeHash);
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
          input.identity_type,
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

  async verifyPassword(tenant: TenantContext, input: PasswordVerifyInput): Promise<AuthSession> {
    const identity = normalizeIdentity(input.identity_type, input.identity);
    const password = input.password;
    if (
      !validIdentity(input.identity_type, identity)
      || typeof password !== 'string'
      || password.length === 0
      || Buffer.byteLength(password, 'utf8') > 1024
      || !['mobile', 'web'].includes(input.client_type)
    ) throw new InvalidCredentialsError();

    const state = await this.runTransaction(
      authenticationContext(tenant),
      (client) => this.repository.passwordState(client, tenant, input.identity_type, identity),
    );
    const passwordHash = state?.passwordHash ?? DUMMY_PASSWORD_HASH;
    let valid: boolean;
    try {
      valid = await verifyPasswordHash(password, passwordHash);
    } catch (error) {
      if (error instanceof PasswordKdfBusyError) throw new AuthenticationBusyError();
      throw error;
    }
    if (!state || (state.lockedUntil && state.lockedUntil.getTime() > Date.now())) {
      throw new InvalidCredentialsError();
    }
    if (!valid) {
      await this.runTransaction(authenticationContext(tenant), (client) => (
        this.repository.recordPasswordFailure(client, state.user.id, state.passwordHash)
      ));
      throw new InvalidCredentialsError();
    }

    const token = generateToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    const user = await this.runTransaction(authenticationContext(tenant), (client) => (
      this.repository.completePasswordSignIn(
        client,
        tenant,
        state.user.id,
        state.passwordHash,
        hashToken(token),
        input.client_type,
        expiresAt,
      )
    ));
    if (!user) throw new InvalidCredentialsError();
    return {
      authenticated: true,
      access_token: token,
      user,
      expires_at: expiresAt.toISOString(),
    };
  }

  async session(tenant: TenantContext, token: string): Promise<AuthSession> {
    const credential = token.trim();
    if (!validOpaqueValue(credential)) return { authenticated: false };
    const tokenHash = hashToken(credential);
    const state = await this.runTransaction(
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
    await this.runTransaction(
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
      otpPepper: this.requireOtpPepper(),
    };
  }

  private requireOtpPepper(): Uint8Array {
    if (!this.otpPepper) {
      throw new OtpDeliveryUnavailableError('AUTH_OTP_PEPPER must contain at least 32 characters.');
    }
    return this.otpPepper;
  }
}

async function waitForOtpResponseFloor(startedAt: number): Promise<void> {
  const remaining = OTP_RESPONSE_FLOOR_MS - (Date.now() - startedAt);
  if (remaining > 0) await new Promise<void>((resolve) => setTimeout(resolve, remaining));
}

function otpChannel(identityType: 'email' | 'phone'): 'mail' | 'sms' {
  return identityType === 'email' ? 'mail' : 'sms';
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
