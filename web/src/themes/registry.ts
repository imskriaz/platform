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
