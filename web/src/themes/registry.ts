import { communityTheme } from '@platform/theme-community';
import { twentytwentyfiveTheme } from '@platform/theme-twentytwentyfive';
import {
  createSiteThemeRegistry,
  type RegisteredSiteTheme,
  type SiteThemeDefinition,
} from '@platform/ui/site-theme';

const compiledThemesList = Object.freeze([
  twentytwentyfiveTheme,
  communityTheme,
] satisfies readonly RegisteredSiteTheme[]);

const compiledThemes = createSiteThemeRegistry(compiledThemesList, 'twentytwentyfive');
const reportedUnknownThemes = new Set<string>();

export function resolveSiteTheme(key: string | null | undefined): SiteThemeDefinition {
  const resolution = compiledThemes.resolve(key);
  if (key && resolution.fallbackReason === 'unknown' && !reportedUnknownThemes.has(key)) {
    reportedUnknownThemes.add(key);
    console.error(`The resolved Site Theme ${key} is not present in the compiled web registry. The default Theme is being used.`);
  }
  return resolution.theme;
}

export function compiledSiteThemeKeys(): readonly string[] {
  return compiledThemes.keys();
}
