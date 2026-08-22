import {
  alumniCommonsThemePackage,
  DEFAULT_THEME_KEY,
  type SiteThemePackage,
  type SiteThemeDefinition,
} from '@alumnicommons/theme-alumnicommons';

const compiledThemePackages = Object.freeze([
  alumniCommonsThemePackage,
] satisfies readonly SiteThemePackage[]);

const compiledThemes = createThemeRegistry(compiledThemePackages);
const defaultTheme = compiledThemes.get(DEFAULT_THEME_KEY);
if (!defaultTheme) throw new Error('The compiled frontend theme registry has no default theme.');
const fallbackTheme: SiteThemeDefinition = defaultTheme;

export function resolveSiteTheme(key: string | null | undefined): SiteThemeDefinition {
  return compiledThemes.get(key ?? '') ?? fallbackTheme;
}

export function compiledSiteThemeKeys(): readonly string[] {
  return Object.freeze([...compiledThemes.keys()]);
}

function createThemeRegistry(
  packages: readonly SiteThemePackage[],
): ReadonlyMap<string, SiteThemeDefinition> {
  const themes = new Map<string, SiteThemeDefinition>();
  let defaultCount = 0;
  for (const registration of packages) {
    const { manifest, theme } = registration;
    if (manifest.key !== theme.key) {
      throw new Error(`Theme implementation ${theme.key} does not match manifest ${manifest.key}.`);
    }
    if (themes.has(manifest.key)) {
      throw new Error(`Theme ${manifest.key} is registered more than once.`);
    }
    if (manifest.theme.isDefault) defaultCount += 1;
    themes.set(manifest.key, theme);
  }
  if (defaultCount !== 1) {
    throw new Error('The compiled frontend theme registry must declare exactly one default theme.');
  }
  return themes;
}
