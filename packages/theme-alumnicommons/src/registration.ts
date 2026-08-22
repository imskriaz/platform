import type { SiteThemeDefinition } from './theme.tsx';
import { alumniCommonsSiteTheme } from './theme.tsx';
import type { ThemePackageManifest } from './manifest.ts';
import { alumniCommonsThemeManifest } from './manifest.ts';

export type SiteThemePackage = Readonly<{
  manifest: ThemePackageManifest;
  theme: SiteThemeDefinition;
}>;

export const alumniCommonsThemePackage: SiteThemePackage = Object.freeze({
  manifest: alumniCommonsThemeManifest,
  theme: alumniCommonsSiteTheme,
});
