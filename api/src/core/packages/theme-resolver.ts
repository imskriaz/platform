import type { AdminScope, PackageLifecycleRow } from '../admin-roles-packages/types.ts';
import type { CompiledPackageCatalog, CompiledThemeManifest } from './catalog.ts';
import { resolveNearestPackageLifecycle } from './lifecycle.ts';

export type ResolvedSiteTheme = Readonly<{
  key: string;
  manifest: CompiledThemeManifest;
  source: AdminScope | null;
  reason: 'activation' | 'default_no_activation' | 'default_conflict';
}>;

export function resolveSiteTheme(
  catalog: Pick<CompiledPackageCatalog, 'themes' | 'defaultTheme'>,
  rows: readonly PackageLifecycleRow[],
  site: Readonly<{ networkId: string; siteId: string }>,
): ResolvedSiteTheme {
  const siteScope: AdminScope = {
    scopeType: 'site',
    networkId: site.networkId,
    siteId: site.siteId,
  };
  const activeThemes = catalog.themes().flatMap((manifest) => {
    const lifecycle = resolveNearestPackageLifecycle(siteScope, rows, manifest);
    return lifecycle.state === 'enabled' && lifecycle.source
      ? [{ manifest, source: lifecycle.source }]
      : [];
  });

  if (activeThemes.length === 0) return defaultTheme(catalog, 'default_no_activation');
  const nearestRank = Math.max(...activeThemes.map(({ source }) => scopeRank(source)));
  const nearestThemes = activeThemes.filter(({ source }) => scopeRank(source) === nearestRank);
  if (nearestThemes.length !== 1) return defaultTheme(catalog, 'default_conflict');

  const [{ manifest, source }] = nearestThemes;
  return { key: manifest.key, manifest, source, reason: 'activation' };
}

function defaultTheme(
  catalog: Pick<CompiledPackageCatalog, 'defaultTheme'>,
  reason: ResolvedSiteTheme['reason'],
): ResolvedSiteTheme {
  const manifest = catalog.defaultTheme();
  return { key: manifest.key, manifest, source: null, reason };
}

function scopeRank(scope: AdminScope): number {
  if (scope.scopeType === 'site') return 3;
  if (scope.scopeType === 'network') return 2;
  return 1;
}
