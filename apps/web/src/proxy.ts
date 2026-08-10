import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { request as httpRequest } from 'node:http';

const apiInternalUrl = process.env.API_INTERNAL_URL || `http://localhost:${process.env.API_PORT || '8080'}`;

export async function proxy(request: NextRequest) {
  const inheritedSite = request.headers.get('x-alumnicommons-site-context');
  if (inheritedSite) {
    const inheritedBasePath = request.headers.get('x-alumnicommons-site-base-path') || '/';
    const response = NextResponse.next({ request: { headers: request.headers } });
    response.headers.set('X-AlumniCommons-Site-Base-Path', inheritedBasePath);
    return response;
  }
  const originalPath = request.nextUrl.pathname;
  const requestHeaders = new Headers(request.headers);
  let siteBasePath = '/';

  try {
    const resolved = await resolveSite(request.headers.get('host') ?? 'localhost', originalPath);
    if (resolved.status < 200 || resolved.status >= 300) {
      return new NextResponse('This Site address is invalid, inactive, or temporarily unavailable.', {
        status: resolved.status,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    const site = resolved.site;
    if (site.path_prefix?.startsWith('/')) siteBasePath = site.path_prefix;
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
    const response = NextResponse.rewrite(destination, { request: { headers: requestHeaders } });
    response.headers.set('X-AlumniCommons-Site-Base-Path', siteBasePath);
    return response;
  }
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('X-AlumniCommons-Site-Base-Path', siteBasePath);
  return response;
}

function resolveSite(host: string, path: string): Promise<{ status: number; site: { path_prefix?: string } }> {
  return new Promise((resolve, reject) => {
    const upstream = httpRequest(`${apiInternalUrl}/api/v1/info`, {
      method: 'GET',
      headers: { host, 'X-AlumniCommons-Site-Path': path },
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
          resolve({
            status: response.statusCode ?? 503,
            site: JSON.parse(Buffer.concat(chunks).toString('utf8')) as { path_prefix?: string },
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

export const config = {
  matcher: ['/((?!api/|_next/|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)'],
};
