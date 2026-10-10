import { configuredPlatformURL } from '@platform/api';
import type { Connect } from 'vite';

/** Explicit deployment host supplements Vite's localhost/IP defaults. */
export function developmentAllowedHosts(platformUrl = process.env.PLATFORM_URL): string[] {
  return [new URL(configuredPlatformURL(platformUrl)).hostname];
}

/** Fastify owns API/health routing; Vite retains host checks for browser assets. */
export function developmentMiddleware(middleware: Connect.NextHandleFunction): Connect.NextHandleFunction {
  return (request, response, next) => {
    const pathname = request.url?.split('?', 1)[0];
    if (pathname === '/api/v1' || pathname?.startsWith('/api/v1/') || pathname === '/ready' || pathname === '/health') {
      next();
      return;
    }
    try { middleware(request, response, next); } catch (error) { next(error); }
  };
}
