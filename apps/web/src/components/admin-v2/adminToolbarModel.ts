import { crossSiteLoginURL, siteApplicationURL } from '../../lib/siteApplicationURL.ts';

export function adminSiteTarget(
  targetSiteURL: string,
  currentSiteURL: string,
  path: '/admin' | '/admin/network' | '/admin/platform',
): string {
  return targetSiteURL === currentSiteURL
    ? siteApplicationURL(targetSiteURL, path)
    : crossSiteLoginURL(targetSiteURL, currentSiteURL, path);
}

export function siteIconTarget(siteURL: string, iconPath: string | null | undefined): string | undefined {
  return iconPath ? siteApplicationURL(siteURL, iconPath) : undefined;
}

export function rootSiteForNetwork<T extends { url: string }>(
  sites: ReadonlyArray<T>,
  rootURL: string | null | undefined,
): T | undefined {
  return rootURL ? sites.find((site) => site.url === rootURL) : undefined;
}

export function isPlatformNetwork(
  sites: ReadonlyArray<{ url: string }>,
  platformURL: string | null,
): boolean {
  return platformURL !== null && sites.some((site) => site.url === platformURL);
}
