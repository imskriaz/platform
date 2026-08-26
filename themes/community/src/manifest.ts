import { SITE_THEME_SLOT_API_VERSION, type SiteThemeManifest } from '@alumnicommons/ui/site-theme';

export type ThemeManifest = Readonly<{
  key: string;
  name: string;
  summary: string;
  version: string;
  hostApi: number;
  allowedScopes: readonly ('platform' | 'network' | 'site')[];
  dependencies: readonly Readonly<{ key: string; version: string }>[];
}> & SiteThemeManifest;

export const DEFAULT_THEME_KEY = 'community';

export const communityThemeManifest: ThemeManifest = deepFreeze({
  key: DEFAULT_THEME_KEY,
  name: 'Community',
  summary: 'The community-focused Site presentation and component Theme.',
  version: '1.0.0',
  hostApi: 1,
  allowedScopes: ['platform', 'network', 'site'],
  dependencies: [],
  theme: { isDefault: true, slotApiVersion: SITE_THEME_SLOT_API_VERSION },
});

function deepFreeze(manifest: ThemeManifest): ThemeManifest {
  Object.freeze(manifest.allowedScopes);
  manifest.dependencies.forEach(Object.freeze);
  Object.freeze(manifest.dependencies);
  Object.freeze(manifest.theme);
  return Object.freeze(manifest);
}
