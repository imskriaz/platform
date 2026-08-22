export type ThemePackageManifest = Readonly<{
  key: string;
  type: 'theme';
  name: string;
  summary: string;
  version: string;
  hostApi: number;
  allowedScopes: readonly ('platform' | 'network' | 'site')[];
  dependencies: readonly Readonly<{ key: string; version: string }>[];
  theme: Readonly<{ isDefault: boolean }>;
}>;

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
  theme: { isDefault: true },
});

function deepFreeze(manifest: ThemePackageManifest): ThemePackageManifest {
  Object.freeze(manifest.allowedScopes);
  manifest.dependencies.forEach(Object.freeze);
  Object.freeze(manifest.dependencies);
  Object.freeze(manifest.theme);
  return Object.freeze(manifest);
}
