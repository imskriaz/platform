import type { ThemeManifest } from '@alumnicommons/extensions';
import { SITE_THEME_SLOT_API_VERSION } from '@alumnicommons/ui/site-theme';

export const communityThemeManifest: ThemeManifest = deepFreeze({
  key: 'community',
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
