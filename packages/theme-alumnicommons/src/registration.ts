import type { SiteThemePackage } from '@alumnicommons/ui/site-theme';
import { alumniCommonsSiteTheme } from './theme.tsx';
import type { ThemePackageManifest } from './manifest.ts';
import { alumniCommonsThemeManifest } from './manifest.ts';

export const alumniCommonsThemePackage: SiteThemePackage<ThemePackageManifest> = Object.freeze({
  manifest: alumniCommonsThemeManifest,
  theme: alumniCommonsSiteTheme,
});
