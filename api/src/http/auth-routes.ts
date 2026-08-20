import type {
  AuthSession,
  OtpRequestInput,
  OtpVerifyInput,
} from '@alumnicommons/api-client';
import { apiError, jsonResponse } from './response.ts';
import { InvalidRequestError, readStrictJSONObject } from './input.ts';
import {
  InvalidCredentialsError,
  OtpDeliveryUnavailableError,
  OtpRequestLimitedError,
  OtpRequestThrottledError,
  TooManyAttemptsError,
} from '../core/auth/errors.ts';
import type { AuthenticationServiceContract } from '../core/auth/service.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';

const SESSION_COOKIE = 'alumnicommons_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export async function routeAuthenticationOperation(
  operationId: string,
  request: Request,
  tenant: TenantContext,
  secureRequest: boolean,
  service: AuthenticationServiceContract,
): Promise<Response> {
  try {
    switch (operationId) {
      case 'requestOtp':
        return await requestOtp(request, tenant, service);
      case 'verifyOtp':
        return await verifyOtp(request, tenant, secureRequest, service);
      case 'getAuthSession':
        return jsonResponse(await service.session(tenant, sessionToken(request)), 200, authHeaders());
      case 'logout':
        await service.logout(tenant, sessionToken(request));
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
  return jsonResponse(await service.requestOtp(tenant, input.email), 200, authHeaders());
}

async function verifyOtp(
  request: Request,
  tenant: TenantContext,
  secureRequest: boolean,
  service: AuthenticationServiceContract,
): Promise<Response> {
  const input = await readOtpVerify(request);
  const result = await service.verifyOtp(tenant, input);
  const headers = new Headers(authHeaders());
  if (input.client_type === 'web') {
    const token = result.access_token;
    headers.set('Set-Cookie', sessionCookie({ ...result, access_token: token }, secureRequest));
    delete result.access_token;
  }
  return jsonResponse(result, 200, headers);
}

async function readOtpRequest(request: Request): Promise<OtpRequestInput> {
  const body = await readStrictJSONObject(request, ['email'], ['email']);
  if (typeof body.email !== 'string') throw new InvalidRequestError('email must be a string.');
  return { email: body.email };
}

async function readOtpVerify(request: Request): Promise<OtpVerifyInput> {
  const body = await readStrictJSONObject(request, ['email', 'code', 'client_type'], ['email', 'code', 'client_type']);
  if (
    typeof body.email !== 'string'
    || typeof body.code !== 'string'
    || (body.client_type !== 'web' && body.client_type !== 'mobile')
  ) throw new InvalidRequestError('The sign-in code request is invalid.');
  return { email: body.email, code: body.code, client_type: body.client_type };
}

function authenticationError(error: unknown): Response {
  if (error instanceof InvalidRequestError) {
    return apiError(400, 'invalid_request', 'The request body is invalid.', authHeaders());
  }
  if (error instanceof OtpRequestThrottledError) {
    return apiError(429, 'otp_request_throttled', 'Please wait before requesting another sign-in code.', {
      ...authHeaders(),
      'Retry-After': '60',
    });
  }
  if (error instanceof OtpRequestLimitedError) {
    return apiError(429, 'otp_request_limited', 'Please try requesting a sign-in code again later.', {
      ...authHeaders(),
      'Retry-After': '3600',
    });
  }
  if (error instanceof InvalidCredentialsError || error instanceof TooManyAttemptsError) {
    return apiError(401, 'invalid_credentials', 'The email or sign-in code is not valid.', authHeaders());
  }
  if (error instanceof OtpDeliveryUnavailableError) {
    return apiError(503, 'authentication_unavailable', 'Authentication is temporarily unavailable.', authHeaders());
  }
  console.error('Authentication operation failed.', error);
  return apiError(503, 'authentication_unavailable', 'Authentication is temporarily unavailable.', authHeaders());
}

function sessionToken(request: Request): string {
  const authorization = request.headers.get('authorization')?.trim() ?? '';
  if (/^Bearer\s+/iu.test(authorization)) return authorization.slice(7).trim();
  const cookieHeader = request.headers.get('cookie') ?? '';
  for (const cookie of cookieHeader.split(';')) {
    const separator = cookie.indexOf('=');
    if (separator < 0) continue;
    if (cookie.slice(0, separator).trim() === SESSION_COOKIE) return cookie.slice(separator + 1).trim();
  }
  return '';
}

function sessionCookie(session: AuthSession, secureRequest: boolean): string {
  const expires = session.expires_at ? new Date(session.expires_at).toUTCString() : new Date(Date.now() + SESSION_TTL_SECONDS * 1_000).toUTCString();
  return `${SESSION_COOKIE}=${session.access_token ?? ''}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; Expires=${expires}; HttpOnly; SameSite=Lax${secureRequest ? '; Secure' : ''}`;
}

function clearSessionCookie(secureRequest: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax${secureRequest ? '; Secure' : ''}`;
}

function authHeaders(): Record<string, string> {
  return { 'Cache-Control': 'no-store', Pragma: 'no-cache' };
}
