import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { request as httpRequest } from 'node:http';
import { routeApiRequest } from '@alumnicommons/api';
import type {
  AdminEnvironment,
  ApiInfo,
  AuthSession,
  BrowserAuthAuthorizeResult,
  BrowserAuthExchangeResult,
  BrowserAuthStartResult,
} from '@alumnicommons/api-client';
import {
  adminAreaFromPath,
  canAccessAdminArea,
  isAdminEnvironment,
  isAdminPath,
} from '@/lib/adminAccess';
import { resolveTrustedRequestScheme } from '@/lib/requestScheme';
import {
  parseCanonicalSiteURL,
  siteApplicationURL,
  trustedBrowserHandoffURL,
} from '@/lib/siteApplicationURL';
import { safeLocalPath } from '@/lib/safeLocalPath';

const apiInternalUrl = process.env.API_INTERNAL_URL
  || `http://${process.env.WEB_HOST || '127.0.0.1'}:${process.env.WEB_PORT || process.env.PORT || '3000'}`;
const webInternalUrl = `http://127.0.0.1:${process.env.PORT || process.env.WEB_PORT || '3000'}`;

export async function proxy(request: NextRequest) {
  const originalPath = request.nextUrl.pathname;
  if (originalPath === '/health' || originalPath === '/ready') {
    return NextResponse.next();
  }
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete('x-alumnicommons-site-context');
  requestHeaders.delete('x-alumnicommons-site-base-path');
  requestHeaders.delete('x-alumnicommons-admin-environment');
  let siteBasePath: string;
  let site: ApiInfo;
  let scheme: 'http' | 'https';
  const host = request.headers.get('host') ?? 'localhost';

  try {
    scheme = resolveTrustedRequestScheme(
      request.headers.get('x-forwarded-proto'),
      request.nextUrl.protocol,
    );
    const resolved = await resolveSite(host, originalPath, scheme);
    if (resolved.status < 200 || resolved.status >= 300 || !resolved.site) {
      return new NextResponse('This domain is invalid or inactive.', {
        status: resolved.status,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    site = resolved.site;
    siteBasePath = parseCanonicalSiteURL(site.url)?.pathname.replace(/\/$/, '') || '/';
    requestHeaders.set('x-alumnicommons-site-context', encodeURIComponent(JSON.stringify(site)));
  } catch {
    return new NextResponse('Site resolution is temporarily unavailable.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '1' },
    });
  }

  requestHeaders.set('x-alumnicommons-site-base-path', siteBasePath);
  const applicationPath = siteBasePath !== '/' && (originalPath === siteBasePath || originalPath.startsWith(`${siteBasePath}/`))
    ? originalPath.slice(siteBasePath.length) || '/'
    : originalPath;

  if (applicationPath === '/login') {
    const handoffResponse = await continueBrowserHandoff(request, site, scheme).catch(() => undefined);
    if (handoffResponse) return handoffResponse;
  }

  const adminRequest = isAdminPath(applicationPath);
  if (adminRequest) {
    let resolved: { status: number; environment?: AdminEnvironment };
    try {
      resolved = await resolveAdminEnvironment(
        host,
        originalPath,
        scheme,
        request.headers.get('cookie'),
      );
    } catch {
      return unavailableResponse();
    }
    const denied = [401, 403, 404].includes(resolved.status)
      || (resolved.status >= 200
        && resolved.status < 300
        && (!resolved.environment
          || !canAccessAdminArea(resolved.environment, adminAreaFromPath(applicationPath))));
    if (denied) {
      return websiteNotFoundResponse(requestHeaders);
    } else if (resolved.status < 200 || resolved.status >= 300) {
      return unavailableResponse();
    } else if (resolved.environment) {
      requestHeaders.set(
        'x-alumnicommons-admin-environment',
        encodeURIComponent(JSON.stringify(resolved.environment)),
      );
    }
  }

  if (!adminRequest && applicationPath !== '/login' && site.access_mode === 'private') {
    let resolved: { status: number; session?: AuthSession };
    try {
      resolved = await resolveAuthSession(host, originalPath, scheme, request.headers.get('cookie'));
    } catch {
      return unavailableResponse();
    }
    if (resolved.status < 200 || resolved.status >= 300) return unavailableResponse();
    if (!resolved.session?.authenticated) {
      return privateSiteLoginResponse(request, siteBasePath, applicationPath);
    }
  }

  let response: NextResponse;
  if (siteBasePath !== '/' && (originalPath === siteBasePath || originalPath.startsWith(`${siteBasePath}/`))) {
    const destination = request.nextUrl.clone();
    destination.pathname = applicationPath;
    response = NextResponse.rewrite(destination, { request: { headers: requestHeaders } });
  } else {
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }
  if (adminRequest) preventSharedCaching(response);
  return response;
}

async function continueBrowserHandoff(
  request: NextRequest,
  site: ApiInfo,
  scheme: 'http' | 'https',
): Promise<NextResponse | undefined> {
  const query = request.nextUrl.searchParams;
  const handoff = query.get('handoff');
  const sourceURL = query.get('source_url');
  const requestHeaders: Record<string, string> = {
    host: request.headers.get('host') ?? new URL(site.url).host,
    'Content-Type': 'application/json',
    'X-AlumniCommons-Site-Path': request.nextUrl.pathname,
    'X-Forwarded-Proto': scheme,
  };
  const cookie = request.headers.get('cookie');
  if (cookie) requestHeaders.cookie = cookie;

  if (!handoff && sourceURL) {
    const returnPath = safeLocalPath(query.get('next'));
    const result = await requestInternalJSON<BrowserAuthStartResult>(
      '/api/v1/auth/browser/start',
      requestHeaders,
      { source_url: sourceURL, return_path: returnPath },
      isBrowserStartResponse,
    );
    if (result.status < 200 || result.status >= 300 || !result.value) return undefined;
    if (result.value.authenticated) {
      return browserRedirect(siteLocalURL(site.url, returnPath), result.setCookies);
    }
    if (!result.value.authorization_url) return undefined;
    const destination = trustedBrowserHandoffURL(
      result.value.authorization_url,
      sourceURL,
      'authorize',
    );
    return destination ? browserRedirect(destination, result.setCookies) : undefined;
  }

  if (handoff === 'authorize') {
    const targetURL = query.get('target_url') ?? '';
    const result = await requestInternalJSON<BrowserAuthAuthorizeResult>(
      '/api/v1/auth/browser/authorize',
      requestHeaders,
      {
        target_url: targetURL,
        state: query.get('state') ?? '',
        code_challenge: query.get('code_challenge') ?? '',
      },
      isBrowserAuthorizeResponse,
    );
    if (result.status < 200 || result.status >= 300 || !result.value) return undefined;
    const destination = trustedBrowserHandoffURL(
      result.value.redirect_url,
      targetURL,
      'exchange',
    );
    return destination ? browserRedirect(destination, result.setCookies) : undefined;
  }

  if (handoff === 'exchange') {
    const result = await requestInternalJSON<BrowserAuthExchangeResult>(
      '/api/v1/auth/browser/exchange',
      requestHeaders,
      { code: query.get('code') ?? '', state: query.get('state') ?? '' },
      isBrowserExchangeResponse,
    );
    if (result.status < 200 || result.status >= 300 || !result.value) return undefined;
    return browserRedirect(siteLocalURL(site.url, result.value.return_path), result.setCookies);
  }

  return undefined;
}

function browserRedirect(destination: string, setCookies: readonly string[]): NextResponse {
  const response = NextResponse.redirect(destination, 303);
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  for (const cookie of setCookies) response.headers.append('Set-Cookie', cookie);
  return response;
}

function siteLocalURL(siteURL: string, localPath: string): string {
  const safePath = safeLocalPath(localPath);
  const local = new URL(safePath, 'https://local.alumnicommons.invalid');
  const destination = new URL(siteApplicationURL(siteURL, local.pathname));
  destination.search = local.search;
  return destination.href;
}

function isBrowserStartResponse(value: unknown): value is BrowserAuthStartResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as Record<string, unknown>;
  return typeof result.authenticated === 'boolean'
    && (result.authenticated
      ? result.authorization_url === undefined
      : typeof result.authorization_url === 'string');
}

function isBrowserAuthorizeResponse(value: unknown): value is BrowserAuthAuthorizeResult {
  return Boolean(value && typeof value === 'object'
    && typeof (value as Record<string, unknown>).redirect_url === 'string');
}

function isBrowserExchangeResponse(value: unknown): value is BrowserAuthExchangeResult {
  return Boolean(value && typeof value === 'object'
    && typeof (value as Record<string, unknown>).return_path === 'string');
}

function requestInternalJSON<T>(
  endpoint: string,
  headers: Record<string, string>,
  body: unknown,
  isValue: (value: unknown) => value is T,
): Promise<{ status: number; value?: T; setCookies: string[] }> {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const upstream = httpRequest(`${apiInternalUrl}${endpoint}`, {
      method: 'POST',
      headers: { ...headers, 'Content-Length': Buffer.byteLength(payload) },
      signal: AbortSignal.timeout(5_000),
    }, (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > 16 * 1024) {
          response.destroy(new Error('Browser handoff response exceeded 16 KiB.'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => {
        const status = response.statusCode ?? 503;
        const setCookies = response.headers['set-cookie'] ?? [];
        if (status < 200 || status >= 300) {
          resolve({ status, setCookies });
          return;
        }
        try {
          const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!isValue(value)) {
            reject(new Error('Browser handoff response was incomplete.'));
            return;
          }
          resolve({ status, value, setCookies });
        } catch (error) {
          reject(error);
        }
      });
      response.on('error', reject);
    });
    upstream.on('error', reject);
    upstream.end(payload);
  });
}

function resolveSite(host: string, path: string, scheme: 'http' | 'https'): Promise<{ status: number; site?: ApiInfo }> {
  return resolveInternal(
    '/api/v1/info',
    {
      host,
      'X-AlumniCommons-Site-Path': path,
      'X-Forwarded-Proto': scheme,
    },
    isApiInfo,
    'Site',
  ).then(({ status, value }) => ({ status, site: value }));
}

function resolveAdminEnvironment(
  host: string,
  path: string,
  scheme: 'http' | 'https',
  cookie: string | null,
): Promise<{ status: number; environment?: AdminEnvironment }> {
  const headers: Record<string, string> = {
    host,
    'X-AlumniCommons-Site-Path': path,
    'X-Forwarded-Proto': scheme,
  };
  if (cookie) headers.cookie = cookie;
  return resolveInternal(
    '/api/v1/admin/environment',
    headers,
    isAdminEnvironment,
    'Admin environment',
  ).then(({ status, value }) => ({ status, environment: value }));
}

function resolveAuthSession(
  host: string,
  path: string,
  scheme: 'http' | 'https',
  cookie: string | null,
): Promise<{ status: number; session?: AuthSession }> {
  const headers: Record<string, string> = {
    host,
    'X-AlumniCommons-Site-Path': path,
    'X-Forwarded-Proto': scheme,
  };
  if (cookie) headers.cookie = cookie;
  return resolveInternal('/api/v1/auth/session', headers, isAuthSession, 'Session')
    .then(({ status, value }) => ({ status, session: value }));
}

async function resolveInternal<T>(
  endpoint: string,
  headers: Record<string, string>,
  isValue: (value: unknown) => value is T,
  resource: string,
): Promise<{ status: number; value?: T }> {
  const route = endpoint.replace(/^\/api\/v1\//u, '').split('/').filter(Boolean);
  const response = await withTimeout(
    routeApiRequest(new Request(`${apiInternalUrl}${endpoint}`, { method: 'GET', headers }), route),
    2_000,
    `${resource} resolution timed out.`,
  );
  if (response.status < 200 || response.status >= 300) return { status: response.status };

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > 16 * 1024) throw new Error(`${resource} response exceeded 16 KiB.`);
  const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!isValue(value)) throw new Error(`${resource} response was incomplete.`);
  return { status: response.status, value };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(message)), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timeout);
        resolve(value);
      },
      (error) => {
        clearTimeout(timeout);
        reject(error);
      },
    );
  });
}

function unavailableResponse(): NextResponse {
  return new NextResponse('This website is temporarily unavailable.', {
    status: 503,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'text/plain; charset=utf-8',
      'Retry-After': '1',
    },
  });
}

function websiteNotFoundResponse(requestHeaders: Headers): NextResponse {
  const response = NextResponse.rewrite(
    new URL('/__protected-resource-not-found', webInternalUrl),
    {
      status: 404,
      request: { headers: requestHeaders },
    },
  );
  preventSharedCaching(response);
  return response;
}

function privateSiteLoginResponse(
  request: NextRequest,
  siteBasePath: string,
  applicationPath: string,
): NextResponse {
  const destination = request.nextUrl.clone();
  destination.pathname = siteBasePath === '/' ? '/login' : `${siteBasePath}/login`;
  destination.search = '';
  destination.searchParams.set('next', `${applicationPath}${request.nextUrl.search}`);
  const response = NextResponse.redirect(destination, 303);
  preventSharedCaching(response);
  return response;
}

function preventSharedCaching(response: NextResponse): void {
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Vary', 'Cookie');
}

function isApiInfo(value: unknown): value is ApiInfo {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const site = value as Record<string, unknown>;
  const siteURL = typeof site.url === 'string' ? parseCanonicalSiteURL(site.url) : undefined;
  return (
    typeof site.network_id === 'string' &&
    typeof site.network_name === 'string' &&
    typeof site.site_id === 'string' &&
    typeof site.site_name === 'string' &&
    siteURL !== undefined &&
    typeof site.scope === 'string' &&
    (site.surface === 'member' || site.surface === 'website') &&
    (site.access_mode === 'public' || site.access_mode === 'private') &&
    typeof site.theme_key === 'string' &&
    /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(site.theme_key)
  );
}

function isAuthSession(value: unknown): value is AuthSession {
  if (!value || typeof value !== 'object') return false;
  const session = value as Record<string, unknown>;
  return typeof session.authenticated === 'boolean';
}

export const config = {
  matcher: ['/((?!api(?:/|$)|health(?:/|$)|ready(?:/|$)|_next/|__protected-resource-not-found|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)'],
};
