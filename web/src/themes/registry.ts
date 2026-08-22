import {
  alumniCommonsSiteTheme,
  DEFAULT_THEME_KEY,
  type SiteThemeDefinition,
} from '@alumnicommons/theme-alumnicommons';

const compiledThemes = new Map<string, SiteThemeDefinition>([
  [alumniCommonsSiteTheme.key, alumniCommonsSiteTheme],
]);

export function resolveSiteTheme(key: string | null | undefined): SiteThemeDefinition {
  return compiledThemes.get(key ?? '') ?? compiledThemes.get(DEFAULT_THEME_KEY)!;
}

export function compiledSiteThemeKeys(): readonly string[] {
  return Object.freeze([...compiledThemes.keys()]);
}
