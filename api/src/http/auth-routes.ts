import type {
  BrowserAuthAuthorizeInput,
  BrowserAuthExchangeInput,
  BrowserAuthStartInput,
  OtpRequestInput,
  OtpVerifyInput,
  PasswordVerifyInput,
} from '@platform/api-client';
import { apiError, jsonResponse } from './response.ts';
import { InvalidRequestError, readStrictJSONObject } from './input.ts';
import { assertNoQuery, InvalidQueryError } from './query.ts';
import { getAuthenticationErrorCode } from '../core/auth/errors.ts';
import { BROWSER_FLOW_COOKIE, exactOrigin } from '../core/auth/browser-flow.ts';
import type { AuthenticationServiceContract } from '../core/auth/service.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { requestCookie, SESSION_COOKIE, sessionCredential } from '../core/auth/credentials.ts';
import {
  passwordAttemptLimiter,
  passwordRequestClientKey,
  type PasswordAttemptLimiterContract,
} from '../core/auth/rate-limit.ts';

const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export async function routeAuthenticationOperation(
  operationId: string,
  request: Request,
  tenant: TenantContext,
  secureRequest: boolean,
  service: AuthenticationServiceContract,
  passwordLimiter: PasswordAttemptLimiterContract = passwordAttemptLimiter(),
): Promise<Response> {
  try {
    // Authentication operations have no query parameters in the OpenAPI
    // contract. Rejecting them uniformly prevents malformed clients from
    // silently drifting through the auth surface.
    assertNoQuery(request);
    switch (operationId) {
      case 'getAuthMethods': {
        const otp = await service.otpAvailability(tenant);
        return jsonResponse({ password: true, otp }, 200, authHeaders());
      }
      case 'requestOtp':
        return await requestOtp(request, tenant, service);
      case 'startBrowserAuth':
        return await startBrowserAuth(request, tenant, secureRequest, service);
      case 'authorizeBrowserAuth':
        return await authorizeBrowserAuth(request, tenant, service);
      case 'exchangeBrowserAuth':
        return await exchangeBrowserAuth(request, tenant, secureRequest, service);
      case 'verifyOtp':
        return await verifyOtp(request, tenant, secureRequest, service);
      case 'verifyPassword':
        return await verifyPassword(request, tenant, secureRequest, service, passwordLimiter);
      case 'getAuthSession':
        return jsonResponse(await service.session(tenant, sessionCredential(request)), 200, {
          ...authHeaders(), 'X-Platform-Network-Id': tenant.network_id, 'X-Platform-Site-Id': tenant.site_id,
        });
      case 'logout':
        await service.logout(tenant, sessionCredential(request));
        return new Response(null, { status: 204, headers: { ...authHeaders(), 'Set-Cookie': clearSessionCookie(secureRequest) } });
      default:
        return apiError(404, 'resource_not_found', 'The requested resource was not found.');
    }
  } catch (error) {
    return authenticationError(error);
  }
}

async function requestOtp(
  request: Request,
  tenant: TenantContext,
  service: AuthenticationServiceContract,
): Promise<Response> {
  const input = await readOtpRequest(request);
  return jsonResponse(await service.requestOtp(tenant, input), 200, authHeaders());
}

async function verifyOtp(
  request: Request,
  tenant: TenantContext,
  secureRequest: boolean,
  service: AuthenticationServiceContract,
): Promise<Response> {
  const input = await readOtpVerify(request);
  const result = await service.verifyOtp(tenant, input);
  return authenticatedResponse(result, input.client_type, secureRequest);
}

async function verifyPassword(
  request: Request,
  tenant: TenantContext,
  secureRequest: boolean,
  service: AuthenticationServiceContract,
  passwordLimiter: PasswordAttemptLimiterContract,
): Promise<Response> {
  const admission = await passwordLimiter.consume(tenant.site_id, passwordRequestClientKey(request), tenant.network_id);
  if (!admission.allowed) {
    return apiError(429, 'password_request_limited', 'Please wait before trying to sign in again.', {
      ...authHeaders(),
      'Retry-After': String(admission.retryAfterSeconds),
    });
  }
  const input = await readPasswordVerify(request);
  const result = await service.verifyPassword(tenant, input);
  return authenticatedResponse(result, input.client_type, secureRequest);
}

function authenticatedResponse(
  result: Awaited<ReturnType<AuthenticationServiceContract['verifyOtp']>>,
  clientType: 'web' | 'mobile',
  secureRequest: boolean,
): Response {
  const headers = new Headers(authHeaders());
  if (clientType === 'web') {
    const token = result.access_token;
    headers.set('Set-Cookie', sessionCookie(token ?? '', result.expires_at, secureRequest));
    delete result.access_token;
  }
  return jsonResponse(result, 200, headers);
}

async function startBrowserAuth(
  request: Request,
  tenant: TenantContext,
  secureRequest: boolean,
  service: AuthenticationServiceContract,
): Promise<Response> {
  const input = await readBrowserStart(request);
  const result = await service.startBrowserFlow(
    tenant,
    browserRequestOrigin(request, tenant),
    requestCookie(request, SESSION_COOKIE),
    input,
  );
  const headers = new Headers(authHeaders());
  if (result.flowCookie && result.expiresAt) {
    headers.set('Set-Cookie', browserFlowCookie(result.flowCookie, result.expiresAt, secureRequest));
  }
  return jsonResponse(result.result, 200, headers);
}

async function authorizeBrowserAuth(
  request: Request,
  tenant: TenantContext,
  service: AuthenticationServiceContract,
): Promise<Response> {
  const result = await service.authorizeBrowserFlow(
    tenant,
    requestCookie(request, SESSION_COOKIE),
    await readBrowserAuthorize(request),
  );
  return jsonResponse(result.result, 200, { ...authHeaders(), 'Referrer-Policy': 'no-referrer' });
}

async function exchangeBrowserAuth(
  request: Request,
  tenant: TenantContext,
  secureRequest: boolean,
  service: AuthenticationServiceContract,
): Promise<Response> {
  const result = await service.exchangeBrowserFlow(
    tenant,
    browserRequestOrigin(request, tenant),
    requestCookie(request, BROWSER_FLOW_COOKIE),
    await readBrowserExchange(request),
  );
  const headers = new Headers(authHeaders());
  headers.append('Set-Cookie', sessionCookie(result.sessionToken, result.expiresAt.toISOString(), secureRequest));
  headers.append('Set-Cookie', clearCookie(BROWSER_FLOW_COOKIE, secureRequest));
  return jsonResponse(result.result, 200, headers);
}

async function readOtpRequest(request: Request): Promise<OtpRequestInput> {
  const body = await readStrictJSONObject(request, ['identity_type', 'identity'], ['identity_type', 'identity']);
  if (
    (body.identity_type !== 'email' && body.identity_type !== 'phone')
    || typeof body.identity !== 'string'
  ) throw new InvalidRequestError('The sign-in code request is invalid.');
  return { identity_type: body.identity_type, identity: body.identity };
}

async function readOtpVerify(request: Request): Promise<OtpVerifyInput> {
  const body = await readStrictJSONObject(
    request,
    ['identity_type', 'identity', 'code', 'client_type'],
    ['identity_type', 'identity', 'code', 'client_type'],
  );
  if (
    (body.identity_type !== 'email' && body.identity_type !== 'phone')
    || typeof body.identity !== 'string'
    || typeof body.code !== 'string'
    || (body.client_type !== 'web' && body.client_type !== 'mobile')
  ) throw new InvalidRequestError('The sign-in code request is invalid.');
  return {
    identity_type: body.identity_type,
    identity: body.identity,
    code: body.code,
    client_type: body.client_type,
  };
}

async function readPasswordVerify(request: Request): Promise<PasswordVerifyInput> {
  const body = await readStrictJSONObject(
    request,
    ['identity_type', 'identity', 'password', 'client_type'],
    ['identity_type', 'identity', 'password', 'client_type'],
  );
  if (
    (body.identity_type !== 'email' && body.identity_type !== 'phone')
    || typeof body.identity !== 'string'
    || typeof body.password !== 'string'
    || (body.client_type !== 'web' && body.client_type !== 'mobile')
  ) throw new InvalidRequestError('The password sign-in request is invalid.');
  return {
    identity_type: body.identity_type,
    identity: body.identity,
    password: body.password,
    client_type: body.client_type,
  };
}

async function readBrowserStart(request: Request): Promise<BrowserAuthStartInput> {
  const body = await readStrictJSONObject(request, ['source_url', 'return_path'], ['source_url', 'return_path']);
  if (typeof body.source_url !== 'string' || typeof body.return_path !== 'string') {
    throw new InvalidRequestError('The browser sign-in request is invalid.');
  }
  return { source_url: body.source_url, return_path: body.return_path };
}

async function readBrowserAuthorize(request: Request): Promise<BrowserAuthAuthorizeInput> {
  const body = await readStrictJSONObject(
    request,
    ['target_url', 'state', 'code_challenge'],
    ['target_url', 'state', 'code_challenge'],
  );
  if (
    typeof body.target_url !== 'string'
    || typeof body.state !== 'string'
    || typeof body.code_challenge !== 'string'
  ) throw new InvalidRequestError('The browser sign-in request is invalid.');
  return {
    target_url: body.target_url,
    state: body.state,
    code_challenge: body.code_challenge,
  };
}

async function readBrowserExchange(request: Request): Promise<BrowserAuthExchangeInput> {
  const body = await readStrictJSONObject(request, ['code', 'state'], ['code', 'state']);
  if (typeof body.code !== 'string' || typeof body.state !== 'string') {
    throw new InvalidRequestError('The browser sign-in request is invalid.');
  }
  return { code: body.code, state: body.state };
}

function authenticationError(error: unknown): Response {
  if (error instanceof InvalidQueryError) {
    return apiError(400, 'invalid_request', 'The request query is invalid.', authHeaders());
  }
  if (error instanceof InvalidRequestError) {
    return apiError(400, 'invalid_request', 'The request body is invalid.', authHeaders());
  }
  const errorCode = getAuthenticationErrorCode(error);
  if (errorCode === 'otp_request_throttled') {
    return apiError(429, 'otp_request_throttled', 'Please wait before requesting another sign-in code.', {
      ...authHeaders(),
      'Retry-After': '60',
    });
  }
  if (errorCode === 'otp_request_limited') {
    return apiError(429, 'otp_request_limited', 'Please try requesting a sign-in code again later.', {
      ...authHeaders(),
      'Retry-After': '3600',
    });
  }
  if (errorCode === 'invalid_credentials' || errorCode === 'too_many_attempts') {
    return apiError(401, 'invalid_credentials', 'The sign-in details are not valid.', authHeaders());
  }
  if (errorCode === 'invalid_browser_flow') {
    return apiError(400, 'invalid_browser_flow', 'The browser authentication flow is invalid or expired.', authHeaders());
  }
  if (errorCode === 'browser_access_denied') {
    return apiError(403, 'browser_access_denied', 'This user cannot access the requested Site.', authHeaders());
  }
  if (errorCode === 'browser_authentication_required') {
    return apiError(401, 'authentication_required', 'Sign in to continue.', authHeaders());
  }
  if (errorCode === 'browser_flow_throttled') {
    return apiError(429, 'browser_flow_throttled', 'Please wait a moment, then try again.', {
      ...authHeaders(),
      'Retry-After': '60',
    });
  }
  if (errorCode === 'otp_delivery_unavailable') {
    return apiError(503, 'authentication_unavailable', 'Authentication is temporarily unavailable.', authHeaders());
  }
  if (errorCode === 'authentication_busy') {
    return apiError(503, 'authentication_unavailable', 'Authentication is temporarily unavailable.', {
      ...authHeaders(),
      'Retry-After': '1',
    });
  }
  console.error('Authentication operation failed.', error);
  return apiError(503, 'authentication_unavailable', 'Authentication is temporarily unavailable.', authHeaders());
}

function sessionCookie(token: string, expiresAt: string | undefined, secureRequest: boolean): string {
  const expires = new Date(expiresAt ?? Date.now() + SESSION_TTL_SECONDS * 1_000).toUTCString();
  return `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; Expires=${expires}; HttpOnly; SameSite=Lax${secureRequest ? '; Secure' : ''}`;
}

function clearSessionCookie(secureRequest: boolean): string {
  return clearCookie(SESSION_COOKIE, secureRequest);
}

function browserFlowCookie(value: string, expiresAt: Date, secureRequest: boolean): string {
  const maxAge = Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1_000));
  return `${BROWSER_FLOW_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; Expires=${expiresAt.toUTCString()}; HttpOnly; SameSite=Lax${secureRequest ? '; Secure' : ''}`;
}

function clearCookie(name: string, secureRequest: boolean): string {
  return `${name}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax${secureRequest ? '; Secure' : ''}`;
}

function browserRequestOrigin(request: Request, tenant: TenantContext): string {
  const supplied = request.headers.get('origin')?.trim();
  if (!supplied) return tenant.origin;
  try {
    return exactOrigin(supplied) === tenant.origin ? supplied : '';
  } catch {
    return '';
  }
}

function authHeaders(): Record<string, string> {
  return { 'Cache-Control': 'no-store', Pragma: 'no-cache' };
}
