import type { RegisteredSiteTheme } from '@alumnicommons/ui/site-theme';
import { communitySiteTheme } from './theme.tsx';
import type { ThemeManifest } from './manifest.ts';
import { communityThemeManifest } from './manifest.ts';

export const communityTheme: RegisteredSiteTheme<ThemeManifest> = Object.freeze({
  manifest: communityThemeManifest,
  theme: communitySiteTheme,
});
