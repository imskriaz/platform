import { isIP } from 'node:net';
import { hasNonURLASCII, MAX_SITE_URL_LENGTH } from './routing.ts';

export type SiteURL = {
  url: string;
  origin: string;
  pathPrefix: string;
  scheme: 'http' | 'https';
  hostname: string;
  authority: string;
};

export class InvalidSiteURLError extends Error {}

export function normalizeSiteURL(raw: string): SiteURL {
  const value = raw.trim();
  if (value.length > MAX_SITE_URL_LENGTH) throw invalidSiteURL();
  if (value.includes('://')) return parseAbsoluteSiteURL(value);
  let candidate: URL;
  try {
    candidate = new URL(`http://${value}`);
  } catch {
    throw invalidSiteURL();
  }
  if (!candidate.hostname || candidate.username || candidate.password) throw invalidSiteURL();
  const scheme = isDevelopmentHTTPHost(candidate.hostname) ? 'http' : 'https';
  return parseAbsoluteSiteURL(`${scheme}://${value}`);
}

export function parseAbsoluteSiteURL(raw: string): SiteURL {
  const value = raw.trim();
  if (
    !value
    || value.length > MAX_SITE_URL_LENGTH
    || !/^https?:\/\/[^/]/iu.test(value)
    || hasNonURLASCII(value)
    || value.includes('\\')
    || value.includes('%')
    || value.includes('?')
    || value.includes('#')
    || value.includes('@')
  ) throw invalidSiteURL();
  rejectRawDotSegments(value);

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw invalidSiteURL();
  }
  if (parsed.username || parsed.password || !['http:', 'https:'].includes(parsed.protocol)) {
    throw invalidSiteURL();
  }

  const scheme = parsed.protocol.slice(0, -1) as SiteURL['scheme'];
  const hostname = normalizeHostname(parsed.hostname);
  if (hostname.startsWith('::ffff:')) throw invalidSiteURL();
  if (scheme === 'http' && !isDevelopmentHTTPHost(hostname)) throw invalidSiteURL();

  const port = parsed.port;
  if (port && (!/^\d+$/u.test(port) || Number(port) < 1 || Number(port) > 65_535)) {
    throw invalidSiteURL();
  }
  const authority = hostAuthority(hostname, port);
  const pathPrefix = canonicalPath(parsed.pathname);
  const origin = `${scheme}://${authority}`;
  const canonicalURL = pathPrefix === '/' ? origin : `${origin}${pathPrefix}`;
  if (canonicalURL.length > MAX_SITE_URL_LENGTH) throw invalidSiteURL();

  return { url: canonicalURL, origin, pathPrefix, scheme, hostname, authority };
}

export function isDevelopmentHTTPHost(rawHostname: string): boolean {
  const hostname = rawHostname.toLowerCase().replace(/^\[|\]$/gu, '').replace(/\.$/u, '');
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true;
  const version = isIP(hostname);
  if (version === 4) return isDevelopmentIPv4(hostname);
  if (version === 6) return isDevelopmentIPv6(hostname);
  return false;
}

function normalizeHostname(raw: string): string {
  const hostname = raw.toLowerCase().replace(/^\[|\]$/gu, '').replace(/\.$/u, '');
  const version = isIP(hostname);
  if (version > 0) return hostname;
  if (hostname.length > 253) throw invalidSiteURL();
  for (const label of hostname.split('.')) {
    if (
      !label
      || label.length > 63
      || label.startsWith('-')
      || label.endsWith('-')
      || !/^[a-z0-9-]+$/u.test(label)
    ) throw invalidSiteURL();
  }
  return hostname;
}

function canonicalPath(pathname: string): string {
  if (pathname.includes('%')) throw invalidSiteURL();
  if (!pathname || pathname === '/') return '/';
  const segments = pathname.split('/').filter(Boolean);
  if (segments.some((segment) => segment === '.' || segment === '..' || hasNonURLASCII(segment))) {
    throw invalidSiteURL();
  }
  const path = segments.length === 0 ? '/' : `/${segments.join('/')}`;
  if (path.length > 2_048) throw invalidSiteURL();
  return path;
}

function rejectRawDotSegments(value: string): void {
  const authorityEnd = value.indexOf('://') + 3;
  const pathStart = value.indexOf('/', authorityEnd);
  if (pathStart < 0) return;
  if (value.slice(pathStart).split('/').some((segment) => segment === '.' || segment === '..')) {
    throw invalidSiteURL();
  }
}

function hostAuthority(hostname: string, port: string): string {
  const host = isIP(hostname) === 6 ? `[${hostname}]` : hostname;
  return port ? `${host}:${port}` : host;
}

function isDevelopmentIPv4(hostname: string): boolean {
  const parts = hostname.split('.').map(Number);
  const [first, second] = parts;
  return first === 10
    || first === 127
    || (first === 169 && second === 254)
    || (first === 172 && second >= 16 && second <= 31)
    || (first === 192 && second === 168);
}

function isDevelopmentIPv6(hostname: string): boolean {
  if (hostname === '::1') return true;
  const firstGroup = hostname.split(':', 1)[0] ?? '';
  const prefix = Number.parseInt(firstGroup, 16);
  return (prefix >= 0xfc00 && prefix <= 0xfdff)
    || (prefix >= 0xfe80 && prefix <= 0xfebf);
}

function invalidSiteURL(): InvalidSiteURLError {
  return new InvalidSiteURLError('Site URL must be a canonical HTTP development or HTTPS public URL.');
}
