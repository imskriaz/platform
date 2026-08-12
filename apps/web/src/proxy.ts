import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { request as httpRequest } from 'node:http';
import type { AdminEnvironment, ApiInfo } from '@alumnicommons/api-client';
import {
  adminAreaFromPath,
  canAccessAdminArea,
  isAdminEnvironment,
  isAdminPath,
} from '@/lib/adminAccess';
import { resolveTrustedRequestScheme } from '@/lib/requestScheme';
import { parseCanonicalSiteURL } from '@/lib/siteApplicationURL';

const apiInternalUrl = process.env.API_INTERNAL_URL || `http://localhost:${process.env.API_PORT || '8080'}`;
const webInternalUrl = `http://127.0.0.1:${process.env.PORT || process.env.WEB_PORT || '3000'}`;

export async function proxy(request: NextRequest) {
  const originalPath = request.nextUrl.pathname;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete('x-alumnicommons-site-context');
  requestHeaders.delete('x-alumnicommons-site-base-path');
  requestHeaders.delete('x-alumnicommons-admin-environment');
  let siteBasePath: string;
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
    const site = resolved.site;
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

function resolveInternal<T>(
  endpoint: string,
  headers: Record<string, string>,
  isValue: (value: unknown) => value is T,
  resource: string,
): Promise<{ status: number; value?: T }> {
  return new Promise((resolve, reject) => {
    const upstream = httpRequest(`${apiInternalUrl}${endpoint}`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(2_000),
    }, (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > 16 * 1024) {
          response.destroy(new Error(`${resource} response exceeded 16 KiB.`));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => {
        try {
          const status = response.statusCode ?? 503;
          if (status < 200 || status >= 300) {
            resolve({ status });
            return;
          }
          const value: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!isValue(value)) {
            reject(new Error(`${resource} response was incomplete.`));
            return;
          }
          resolve({ status, value });
        } catch (error) {
          reject(error);
        }
      });
      response.on('error', reject);
    });
    upstream.on('error', reject);
    upstream.end();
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
    (site.surface === 'member' || site.surface === 'website')
  );
}

export const config = {
  matcher: ['/((?!api/|_next/|__protected-resource-not-found|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)'],
};
