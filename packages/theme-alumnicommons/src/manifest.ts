import { SITE_THEME_SLOT_API_VERSION, type SiteThemePackageManifest } from '@alumnicommons/ui/site-theme';

export type ThemePackageManifest = Readonly<{
  key: string;
  type: 'theme';
  name: string;
  summary: string;
  version: string;
  hostApi: number;
  allowedScopes: readonly ('platform' | 'network' | 'site')[];
  dependencies: readonly Readonly<{ key: string; version: string }>[];
}> & SiteThemePackageManifest;

export const DEFAULT_THEME_KEY = 'alumnicommons';

export const alumniCommonsThemeManifest: ThemePackageManifest = deepFreeze({
  key: DEFAULT_THEME_KEY,
  type: 'theme',
  name: 'AlumniCommons',
  summary: 'The default Site presentation and component theme.',
  version: '1.0.0',
  hostApi: 1,
  allowedScopes: ['platform', 'network', 'site'],
  dependencies: [],
  theme: { isDefault: true, slotApiVersion: SITE_THEME_SLOT_API_VERSION },
});

function deepFreeze(manifest: ThemePackageManifest): ThemePackageManifest {
  Object.freeze(manifest.allowedScopes);
  manifest.dependencies.forEach(Object.freeze);
  Object.freeze(manifest.dependencies);
  Object.freeze(manifest.theme);
  return Object.freeze(manifest);
}
