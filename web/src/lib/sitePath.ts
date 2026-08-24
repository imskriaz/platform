export function sitePathHref(basePath: string, path: string): string {
  if (!path.startsWith('/') || path.startsWith('//')) return path;

  const normalizedBasePath = normalizeSiteBasePath(basePath);
  if (!normalizedBasePath) return path;

  return `${normalizedBasePath}${path}`;
}

export function normalizeSiteBasePath(value: string): string {
  if (
    value === '/' ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    value.includes('?') ||
    value.includes('#')
  ) {
    return '';
  }

  return value.replace(/\/+$/, '');
}
