export const MAX_SITE_URL_LENGTH = 2_300;

export type SiteRoute = {
  path_prefix: string;
};

export class UnknownSiteError extends Error {}

export function normalizeRequestPath(raw: string): string {
  const value = raw.trim() || '/';
  if (
    raw !== raw.trim()
    || value.length > MAX_SITE_URL_LENGTH
    || !value.startsWith('/')
    || /[?#\\%]/u.test(value)
    || hasNonURLASCII(value)
  ) {
    throw new UnknownSiteError('The Site path is invalid.');
  }
  if (value.split('/').some((segment) => segment === '.' || segment === '..')) {
    throw new UnknownSiteError('The Site path is invalid.');
  }
  return value;
}

export function selectTenant<T extends SiteRoute>(
  routes: readonly T[],
  requestPath: string,
): T | undefined {
  let selected: T | undefined;
  for (const route of routes) {
    if ((route.path_prefix === '/'
      || requestPath === route.path_prefix
      || requestPath.startsWith(`${route.path_prefix}/`))
      && (!selected || route.path_prefix.length > selected.path_prefix.length)) selected = route;
  }
  return selected;
}

export function hasNonURLASCII(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code < 0x20 || code > 0x7e) return true;
  }
  return false;
}
