import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { request as httpRequest } from 'node:http';
import type { ApiInfo } from '@alumnicommons/api-client';
import { resolveTrustedRequestScheme } from '@/lib/requestScheme';
import { parseCanonicalSiteURL } from '@/lib/siteApplicationURL';

const apiInternalUrl = process.env.API_INTERNAL_URL || `http://localhost:${process.env.API_PORT || '8080'}`;

export async function proxy(request: NextRequest) {
  const originalPath = request.nextUrl.pathname;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete('x-alumnicommons-site-context');
  requestHeaders.delete('x-alumnicommons-site-base-path');
  let siteBasePath: string;

  try {
    const scheme = resolveTrustedRequestScheme(
      request.headers.get('x-forwarded-proto'),
      request.nextUrl.protocol,
    );
    const resolved = await resolveSite(
      request.headers.get('host') ?? 'localhost',
      originalPath,
      scheme,
    );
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
  if (siteBasePath !== '/' && (originalPath === siteBasePath || originalPath.startsWith(`${siteBasePath}/`))) {
    const destination = request.nextUrl.clone();
    destination.pathname = applicationPath;
    return NextResponse.rewrite(destination, { request: { headers: requestHeaders } });
  }
  return NextResponse.next({ request: { headers: requestHeaders } });
}

function resolveSite(host: string, path: string, scheme: 'http' | 'https'): Promise<{ status: number; site?: ApiInfo }> {
  return new Promise((resolve, reject) => {
    const upstream = httpRequest(`${apiInternalUrl}/api/v1/info`, {
      method: 'GET',
      headers: {
        host,
        'X-AlumniCommons-Site-Path': path,
        'X-Forwarded-Proto': scheme,
      },
      signal: AbortSignal.timeout(2_000),
    }, (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > 16 * 1024) {
          response.destroy(new Error('Site response exceeded 16 KiB.'));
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
          const site: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!isApiInfo(site)) {
            reject(new Error('Site response was incomplete.'));
            return;
          }
          resolve({
            status,
            site,
          });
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
  matcher: ['/((?!api/|_next/|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)'],
};
