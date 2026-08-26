import type { RegisteredSiteTheme } from '@alumnicommons/ui/site-theme';
import type { ThemeManifest } from '@alumnicommons/extensions';
import { communitySiteTheme } from './theme.tsx';
import { communityThemeManifest } from './manifest.ts';

export const communityTheme: RegisteredSiteTheme<ThemeManifest> = Object.freeze({
  manifest: communityThemeManifest,
  theme: communitySiteTheme,
});
