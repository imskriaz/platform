import type { RegisteredSiteTheme } from '@platform/ui/site-theme';
import type { ThemeManifest } from '@platform/extensions';
import { communitySiteTheme } from './theme.tsx';
import { communityThemeManifest } from './manifest.ts';

export const communityTheme: RegisteredSiteTheme<ThemeManifest> = Object.freeze({
  manifest: communityThemeManifest,
  theme: communitySiteTheme,
});
