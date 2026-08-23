import {
  alumniCommonsThemePackage,
  DEFAULT_THEME_KEY,
} from '@alumnicommons/theme-alumnicommons';
import {
  createSiteThemeRegistry,
  type SiteThemePackage,
  type SiteThemeDefinition,
} from '@alumnicommons/ui/site-theme';

const compiledThemePackages = Object.freeze([
  alumniCommonsThemePackage,
] satisfies readonly SiteThemePackage[]);

const compiledThemes = createSiteThemeRegistry(compiledThemePackages);
if (!compiledThemes.keys().includes(DEFAULT_THEME_KEY)) {
  throw new Error('The compiled frontend theme registry has no default theme.');
}

export function resolveSiteTheme(key: string | null | undefined): SiteThemeDefinition {
  return compiledThemes.resolve(key);
}

export function compiledSiteThemeKeys(): readonly string[] {
  return compiledThemes.keys();
}
