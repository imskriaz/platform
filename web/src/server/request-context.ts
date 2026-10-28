import type { ApiInfo, AdminEnvironment, AuthSession } from '@platform/api-client';
import { adminAreaFromPath, canAccessAdminArea, isAdminEnvironment, isAdminPath } from '../lib/adminAccess.ts';
import { parseCanonicalSiteURL, siteApplicationURL, trustedBrowserHandoffURL } from '../lib/siteApplicationURL.ts';
import { safeLocalPath } from '../lib/safeLocalPath.ts';

export type ApiDispatch = (request: Request) => Promise<Response>;
export type WebBootstrap = {
  siteBasePath: string; initialSite: ApiInfo; initialAdminEnvironment?: AdminEnvironment;
  initialLocale: string;
  deniedPath?: string;
};
export type WebContext = { bootstrap: WebBootstrap; applicationPath: string; denied: boolean };

export function unavailable(): Response {
  return new Response('This website is temporarily unavailable.', {
    status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '1' },
  });
}

export function internalApiRequest(request: Request, endpoint: string, body?: unknown): Request {
  const url = new URL(endpoint, request.url);
  const headers = new Headers();
  for (const name of ['host', 'cookie', 'authorization', 'x-forwarded-proto']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set('x-platform-site-path', new URL(request.url).pathname);
  if (body !== undefined) {
    headers.set('content-type', 'application/json');
    headers.set('origin', new URL(request.url).origin);
  }
  return new Request(url, { method: body === undefined ? 'GET' : 'POST', headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: request.signal });
}

export async function boundedJson(response: Response, maxBytes: number, signal?: AbortSignal): Promise<unknown> {
  signal?.throwIfAborted();
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Incomplete API context.');
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener('abort', abort, { once: true });
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const result = await reader.read();
      if (result.done) break;
      size += result.value.byteLength;
      if (size > maxBytes) throw new Error('API context exceeded its limit.');
      chunks.push(result.value);
    }
  } catch (error) { void reader.cancel().catch(() => {}); throw error; }
  finally { signal?.removeEventListener('abort', abort); reader.releaseLock(); }
  signal?.throwIfAborted();
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}

function validSite(value: unknown): value is ApiInfo {
  if (!value || typeof value !== 'object') return false;
  const site = value as Record<string, unknown>;
  return typeof site.network_id === 'string' && typeof site.site_id === 'string'
    && typeof site.site_name === 'string' && typeof site.network_name === 'string'
    && typeof site.url === 'string' && Boolean(parseCanonicalSiteURL(site.url))
    && typeof site.route_url === 'string' && Boolean(parseCanonicalSiteURL(site.route_url))
    && ['primary', 'alias', 'redirect'].includes(String(site.address_type))
    && (site.status === 'public' || site.status === 'private')
    && typeof site.theme_key === 'string' && typeof site.primary_locale === 'string'
    && typeof site.search_engine_visibility === 'boolean';
}

export async function resolveWebContext(request: Request, dispatch: ApiDispatch, maxContextBytes: number): Promise<WebContext | Response> {
  const url = new URL(request.url);
  try {
    const response = await dispatch(internalApiRequest(request, '/api/v1/info'));
    if (!response.ok) return new Response('This domain is invalid or inactive.', { status: response.status, headers: { 'Cache-Control': 'no-store' } });
    const site = await boundedJson(response, maxContextBytes, request.signal);
    if (!validSite(site)) return unavailable();
    const siteBasePath = parseCanonicalSiteURL(site.route_url)!.pathname.replace(/\/$/u, '') || '/';
    if (siteBasePath !== '/' && url.pathname !== siteBasePath && !url.pathname.startsWith(`${siteBasePath}/`)) {
      return new Response('The requested resource was not found.', { status: 404 });
    }
    const applicationPath = siteBasePath === '/' ? url.pathname : url.pathname.slice(siteBasePath.length) || '/';
    if (site.address_type === 'redirect') {
      const destination = new URL(siteApplicationURL(site.url, applicationPath));
      destination.search = url.search;
      return new Response(null, { status: 307, headers: { Location: destination.href, 'Cache-Control': 'no-store' } });
    }
    const bootstrap: WebBootstrap = { siteBasePath, initialSite: site, initialLocale: site.primary_locale };
    if (applicationPath === '/login') {
      const handoff = await browserHandoff(request, dispatch, site, maxContextBytes);
      if (handoff) return handoff;
    }
    if (isAdminPath(applicationPath)) {
      const environmentResponse = await dispatch(internalApiRequest(request, '/api/v1/admin/environment'));
      if ([401, 403, 404].includes(environmentResponse.status)) return { bootstrap, applicationPath, denied: true };
      if (!environmentResponse.ok) return unavailable();
      const environment = await boundedJson(environmentResponse, maxContextBytes, request.signal);
      if (!isAdminEnvironment(environment) || environment.network_id !== site.network_id || environment.site_id !== site.site_id) return unavailable();
      if (!canAccessAdminArea(environment, adminAreaFromPath(applicationPath))) {
        return { bootstrap, applicationPath, denied: true };
      }
      bootstrap.initialAdminEnvironment = environment;
    } else if (applicationPath !== '/login' && site.status === 'private') {
      const sessionResponse = await dispatch(internalApiRequest(request, '/api/v1/auth/session'));
      if (!sessionResponse.ok) return unavailable();
      if (sessionResponse.headers.get('X-Platform-Network-Id') !== site.network_id
        || sessionResponse.headers.get('X-Platform-Site-Id') !== site.site_id) {
        void sessionResponse.body?.cancel().catch(() => {});
        return unavailable();
      }
      const session = await boundedJson(sessionResponse, maxContextBytes, request.signal) as AuthSession;
      if (typeof session?.authenticated !== 'boolean') return unavailable();
      if (!session.authenticated) {
        const destination = new URL(siteApplicationURL(site.url, '/login'));
        destination.searchParams.set('next', `${applicationPath}${url.search}`);
        return new Response(null, { status: 303, headers: { Location: destination.href, 'Cache-Control': 'private, no-store', Vary: 'Cookie' } });
      }
    }
    return { bootstrap, applicationPath, denied: false };
  } catch { return unavailable(); }
}

async function browserHandoff(request: Request, dispatch: ApiDispatch, site: ApiInfo, maxBytes: number): Promise<Response | undefined> {
  const query = new URL(request.url).searchParams;
  const handoff = query.get('handoff');
  const source = query.get('source_url');
  let endpoint: string; let body: unknown;
  if (!handoff && source) {
    endpoint = 'start'; body = { source_url: source, return_path: safeLocalPath(query.get('next')) };
  } else if (handoff === 'authorize') {
    endpoint = 'authorize'; body = { target_url: query.get('target_url') ?? '', state: query.get('state') ?? '', code_challenge: query.get('code_challenge') ?? '' };
  } else if (handoff === 'exchange') {
    endpoint = 'exchange'; body = { code: query.get('code') ?? '', state: query.get('state') ?? '' };
  } else return undefined;
  const response = await dispatch(internalApiRequest(request, `/api/v1/auth/browser/${endpoint}`, body));
  if (!response.ok) return undefined;
  const value = await boundedJson(response, maxBytes, request.signal) as Record<string, unknown>;
  let destination: string | undefined;
  if (endpoint === 'start') {
    if (value.authenticated === true) destination = localDestination(site.url, safeLocalPath(query.get('next')));
    else if (typeof value.authorization_url === 'string') destination = trustedBrowserHandoffURL(value.authorization_url, source!, 'authorize');
  } else if (endpoint === 'authorize' && typeof value.redirect_url === 'string') {
    destination = trustedBrowserHandoffURL(value.redirect_url, query.get('target_url') ?? '', 'exchange');
  } else if (endpoint === 'exchange' && typeof value.return_path === 'string') destination = localDestination(site.url, value.return_path);
  if (!destination) return undefined;
  const headers = new Headers({ Location: destination, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' });
  for (const cookie of response.headers.getSetCookie()) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
}

function localDestination(siteURL: string, path: string): string {
  const local = new URL(safeLocalPath(path), 'https://local.platform.invalid');
  const result = new URL(siteApplicationURL(siteURL, local.pathname));
  result.search = local.search;
  return result.href;
}
