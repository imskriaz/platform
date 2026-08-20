export function siteApplicationURL(siteURL: string, applicationPath: string): string {
  const site = parseCanonicalSiteURL(siteURL);
  if (
    !site ||
    !applicationPath.startsWith('/') ||
    applicationPath.startsWith('//') ||
    applicationPath.includes('\\') ||
    applicationPath.includes('?') ||
    applicationPath.includes('#')
  ) {
    throw new Error('Canonical Site URL is invalid.');
  }

  const sitePath = site.pathname === '/' ? '' : site.pathname.replace(/\/$/, '');
  site.pathname = `${sitePath}${applicationPath}`;
  return site.href;
}

export function parseCanonicalSiteURL(value: string): URL | undefined {
  try {
    const site = new URL(value);
    if (
      (site.protocol !== 'https:' && site.protocol !== 'http:') ||
      site.username !== '' ||
      site.password !== '' ||
      site.search !== '' ||
      site.hash !== ''
    ) {
      return undefined;
    }
    return site;
  } catch {
    return undefined;
  }
}

export type BrowserHandoffStep = 'authorize' | 'exchange';

export function crossSiteLoginURL(
  targetSiteURL: string,
  sourceSiteURL: string,
  returnPath: string,
): string {
  const login = new URL(siteApplicationURL(targetSiteURL, '/login'));
  login.searchParams.set('source_url', sourceSiteURL);
  login.searchParams.set('next', returnPath);
  return login.href;
}

export function trustedBrowserHandoffURL(
  value: string,
  siteURL: string,
  step: BrowserHandoffStep,
): string | undefined {
  try {
    const candidate = new URL(value);
    const expected = new URL(siteApplicationURL(siteURL, '/login'));
    if (
      candidate.origin !== expected.origin ||
      candidate.pathname !== expected.pathname ||
      candidate.username !== '' ||
      candidate.password !== '' ||
      candidate.hash !== '' ||
      candidate.searchParams.get('handoff') !== step ||
      !hasRequiredHandoffValues(candidate.searchParams, step)
    ) {
      return undefined;
    }
    return candidate.href;
  } catch {
    return undefined;
  }
}

function hasRequiredHandoffValues(
  query: URLSearchParams,
  step: BrowserHandoffStep,
): boolean {
  const required = step === 'authorize'
    ? ['target_url', 'state', 'code_challenge']
    : ['code', 'state'];
  return required.every((key) => query.getAll(key).length === 1 && query.get(key) !== '');
}
