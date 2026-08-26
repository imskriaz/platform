import type { RegisteredSiteTheme } from '@platform/ui/site-theme';
import { parseThemeManifest } from '@platform/extensions';
import communityManifestJSON from '../manifest.json' with { type: 'json' };
import { communitySiteTheme } from './theme.tsx';

const communityThemeManifest = parseThemeManifest(communityManifestJSON);
export const communityTheme: RegisteredSiteTheme<typeof communityThemeManifest> = Object.freeze({
  manifest: communityThemeManifest,
  theme: communitySiteTheme,
});
