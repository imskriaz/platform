import type {
  AuthSession,
  BrowserAuthAuthorizeInput,
  BrowserAuthAuthorizeResult,
  BrowserAuthExchangeInput,
  BrowserAuthExchangeResult,
  BrowserAuthStartInput,
  BrowserAuthStartResult,
} from '@alumnicommons/api-client';
import { withTransaction } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import {
  BrowserAccessDeniedError,
  BrowserAuthenticationRequiredError,
  BrowserFlowThrottledError,
  InvalidBrowserFlowError,
} from './errors.ts';
import {
  BROWSER_FLOW_TTL_MS,
  BROWSER_HANDOFF_TTL_MS,
  constantTimeEqual,
  exactOrigin,
  exactSiteURL,
  parseHandoffCode,
  pkceChallenge,
  safeReturnPath,
  signBrowserFlow,
  sitePath,
  verifyBrowserFlow,
} from './browser-flow.ts';
import { generateToken, hashOtp, hashToken, validOpaqueValue } from './crypto.ts';
import type { AuthenticationRepository } from './repository.ts';

const BROWSER_LOGIN_PATH = '/login';
const SESSION_TTL_MS = 7 * 24 * 60 * 60_000;

export type ResolveTenantURL = (origin: string, path: string) => Promise<TenantContext>;

export type BrowserFlowDependencies = {
  repository: AuthenticationRepository;
  resolveTenant: ResolveTenantURL;
  session: (tenant: TenantContext, token: string) => Promise<AuthSession>;
  otpPepper: Uint8Array;
};

export type BrowserStart = {
  result: BrowserAuthStartResult;
  flowCookie?: string;
  expiresAt?: Date;
};

export type BrowserAuthorization = {
  result: BrowserAuthAuthorizeResult;
};

export type BrowserExchange = {
  result: BrowserAuthExchangeResult;
  sessionToken: string;
  expiresAt: Date;
};

export async function startBrowserFlow(
  dependencies: BrowserFlowDependencies,
  tenant: TenantContext,
  requestOrigin: string,
  sessionToken: string,
  input: BrowserAuthStartInput,
): Promise<BrowserStart> {
  const origin = exactOrigin(requestOrigin);
  const returnPath = safeReturnPath(input.return_path);
  const target = tenantRouteURL(tenant);
  if (!matchesTenant(target, tenant) || target.origin !== origin) throw new InvalidBrowserFlowError();

  const sourceURL = exactSiteURL(input.source_url);
  let source: TenantContext;
  try {
    source = await dependencies.resolveTenant(sourceURL.origin, sourceURL.pathPrefix);
  } catch {
    throw new InvalidBrowserFlowError();
  }
  if (!matchesTenant(sourceURL, source) || source.site_id === tenant.site_id) {
    throw new InvalidBrowserFlowError();
  }

  const existingSession = await dependencies.session(tenant, sessionToken);
  if (existingSession.authenticated) return { result: { authenticated: true } };

  const state = generateToken();
  const verifier = generateToken();
  const expiresAt = new Date(Date.now() + BROWSER_FLOW_TTL_MS);
  const flowCookie = signBrowserFlow({
    version: 1,
    expiresAt: Math.floor(expiresAt.getTime() / 1_000),
    state,
    verifier,
    returnPath,
    sourceURL: sourceURL.url,
    targetURL: target.url,
    targetOrigin: target.origin,
    networkId: tenant.network_id,
    siteId: tenant.site_id,
  }, dependencies.otpPepper);
  const authorizationURL = new URL(`${sourceURL.origin}${sitePath(sourceURL.pathPrefix, BROWSER_LOGIN_PATH)}`);
  authorizationURL.searchParams.set('target_url', target.url);
  authorizationURL.searchParams.set('state', state);
  authorizationURL.searchParams.set('code_challenge', pkceChallenge(verifier));
  authorizationURL.searchParams.set('handoff', 'authorize');
  return {
    result: { authenticated: false, authorization_url: authorizationURL.toString() },
    flowCookie,
    expiresAt,
  };
}

export async function authorizeBrowserFlow(
  dependencies: BrowserFlowDependencies,
  source: TenantContext,
  sessionToken: string,
  input: BrowserAuthAuthorizeInput,
): Promise<BrowserAuthorization> {
  if (!validOpaqueValue(input.state) || !validOpaqueValue(input.code_challenge)) {
    throw new InvalidBrowserFlowError();
  }
  const targetURL = exactSiteURL(input.target_url);
  let target: TenantContext;
  try {
    target = await dependencies.resolveTenant(targetURL.origin, targetURL.pathPrefix);
  } catch {
    throw new InvalidBrowserFlowError();
  }
  if (!matchesTenant(targetURL, target) || target.site_id === source.site_id) {
    throw new InvalidBrowserFlowError();
  }

  if (!validOpaqueValue(sessionToken.trim())) throw new BrowserAuthenticationRequiredError();
  const session = await dependencies.session(source, sessionToken);
  if (!session.authenticated || !session.user) throw new BrowserAuthenticationRequiredError();
  const userId = session.user.id;

  const secret = generateToken();
  const expiresAt = new Date(Date.now() + BROWSER_HANDOFF_TTL_MS);
  const handoffId = await withTransaction(
    authenticationContext(target),
    (client) => dependencies.repository.createBrowserHandoff(
      client,
      target,
      userId,
      target.origin,
      hashOtp(secret, dependencies.otpPepper),
      input.code_challenge,
      expiresAt,
    ),
  );
  if (handoffId === 'denied') throw new BrowserAccessDeniedError();
  if (handoffId === 'throttled') throw new BrowserFlowThrottledError();

  const callbackURL = new URL(`${targetURL.origin}${sitePath(targetURL.pathPrefix, BROWSER_LOGIN_PATH)}`);
  callbackURL.searchParams.set('code', `${handoffId}.${secret}`);
  callbackURL.searchParams.set('state', input.state);
  callbackURL.searchParams.set('handoff', 'exchange');
  return { result: { redirect_url: callbackURL.toString() } };
}

export async function exchangeBrowserFlow(
  dependencies: BrowserFlowDependencies,
  target: TenantContext,
  requestOrigin: string,
  flowCookie: string,
  input: BrowserAuthExchangeInput,
): Promise<BrowserExchange> {
  const flow = verifyBrowserFlow(flowCookie, dependencies.otpPepper);
  if (!constantTimeEqual(flow.state, input.state)) throw new InvalidBrowserFlowError();
  const origin = exactOrigin(requestOrigin);
  const targetURL = exactSiteURL(flow.targetURL);
  if (
    origin !== flow.targetOrigin
    || flow.networkId !== target.network_id
    || flow.siteId !== target.site_id
    || !matchesTenant(targetURL, target)
  ) throw new InvalidBrowserFlowError();

  const code = parseHandoffCode(input.code);
  const result = await withTransaction(authenticationContext(target), async (client) => {
    const handoff = await dependencies.repository.browserHandoffForUpdate(
      client,
      target,
      code.id,
      target.origin,
    );
    if (!handoff) return { state: 'invalid' as const };

    const valid = handoff.attempts < handoff.maxAttempts
      && handoff.expiresAt.getTime() > Date.now()
      && constantTimeEqual(handoff.codeHash, hashOtp(code.secret, dependencies.otpPepper))
      && constantTimeEqual(handoff.codeChallenge, pkceChallenge(flow.verifier));
    if (!valid) {
      await dependencies.repository.recordBrowserHandoffFailure(client, handoff.id);
      return { state: 'invalid' as const };
    }

    const user = await dependencies.repository.targetUser(client, target.network_id, handoff.userId);
    if (!user) {
      await dependencies.repository.recordBrowserHandoffFailure(client, handoff.id);
      return { state: 'denied' as const };
    }
    if (!await dependencies.repository.consumeBrowserHandoff(client, handoff.id)) {
      return { state: 'invalid' as const };
    }

    const sessionToken = generateToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await dependencies.repository.createSession(
      client,
      handoff.userId,
      hashToken(sessionToken),
      'web',
      expiresAt,
    );
    return { state: 'complete' as const, sessionToken, expiresAt };
  });
  if (result.state === 'invalid') throw new InvalidBrowserFlowError();
  if (result.state === 'denied') throw new BrowserAccessDeniedError();
  return {
    result: { return_path: flow.returnPath },
    sessionToken: result.sessionToken,
    expiresAt: result.expiresAt,
  };
}

function matchesTenant(address: ReturnType<typeof exactSiteURL>, tenant: TenantContext): boolean {
  return address.origin === tenant.origin
    && address.pathPrefix === tenant.path_prefix;
}

function tenantRouteURL(tenant: TenantContext): ReturnType<typeof exactSiteURL> {
  const path = tenant.path_prefix === '/' ? '' : tenant.path_prefix;
  return exactSiteURL(`${tenant.origin}${path}`);
}

function authenticationContext(tenant: TenantContext) {
  return {
    networkId: tenant.network_id,
    siteId: tenant.site_id,
    authentication: true,
  };
}
