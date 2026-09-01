import type { AdminScope } from '../admin-control/types.ts';

export type LifecycleManifest = Readonly<{
  key: string;
  version: string;
  allowedScopes: readonly ('platform' | 'network' | 'site')[];
  dependencies: readonly Readonly<{ key: string; version: string }>[];
}>;

export type LifecycleRow = Readonly<{
  networkId: string | null;
  siteId: string | null;
  networkDepth?: number;
  key: string;
  status: 'enabled' | 'disabled';
  updatedAt?: string;
}>;

export type ResolvedLifecycle = Readonly<{
  state: 'enabled' | 'disabled';
  source: AdminScope | null;
}>;

export type LifecycleActivationMode = 'network-or-site' | 'site-only';
export type LifecycleDependencyMode = 'active' | 'available';
export type LifecycleResolveOptions = Readonly<{
  activationMode?: LifecycleActivationMode;
  dependencyMode?: LifecycleDependencyMode;
}>;

export function resolveEffectiveLifecycle(
  scope: AdminScope,
  rows: readonly LifecycleRow[],
  manifest: LifecycleManifest,
  manifests: ReadonlyMap<string, LifecycleManifest>,
  options: LifecycleResolveOptions = {},
): ResolvedLifecycle {
  return resolveWithDependencies(
    scope,
    rows,
    manifest,
    manifests,
    new Set(),
    options.activationMode ?? 'network-or-site',
    options.dependencyMode ?? 'active',
  );
}

export function resolveNearestLifecycle(
  scope: AdminScope,
  rows: readonly LifecycleRow[],
  manifest: LifecycleManifest,
  options: LifecycleResolveOptions = {},
): ResolvedLifecycle {
  const activationMode = options.activationMode ?? 'network-or-site';
  const resourceRows = rows.filter((row) => row.key === manifest.key);
  if (scope.scopeType === 'site' && manifest.allowedScopes.includes('site')) {
    const siteRow = resourceRows.find((row) => row.networkId === scope.networkId && row.siteId === scope.siteId);
    if (siteRow) return { state: siteRow.status, source: scope };
  }
  if (activationMode === 'site-only') return { state: 'disabled', source: null };
  if (scope.scopeType !== 'platform' && manifest.allowedScopes.includes('network')) {
    const networkRow = nearestNetworkRow(resourceRows, scope.networkId!);
    if (networkRow) {
      return { state: networkRow.status, source: { scopeType: 'network', networkId: networkRow.networkId! } };
    }
  }
  if (scope.scopeType === 'platform' && manifest.allowedScopes.includes('platform')) {
    const platformRow = resourceRows.find((row) => row.networkId === null && row.siteId === null);
    if (platformRow) return { state: platformRow.status, source: { scopeType: 'platform' } };
  }
  return { state: 'disabled', source: null };
}

export function nearestNetworkRow(
  rows: readonly LifecycleRow[],
  currentNetworkId: string,
): LifecycleRow | undefined {
  return rows
    .filter((row) => row.networkId !== null && row.siteId === null)
    .sort((left, right) => networkRowRank(right, currentNetworkId) - networkRowRank(left, currentNetworkId))[0];
}

function networkRowRank(row: LifecycleRow, currentNetworkId: string): number {
  if (row.networkDepth !== undefined) return row.networkDepth;
  return row.networkId === currentNetworkId ? Number.MAX_SAFE_INTEGER : -1;
}

function resolveWithDependencies(
  scope: AdminScope,
  rows: readonly LifecycleRow[],
  manifest: LifecycleManifest,
  manifests: ReadonlyMap<string, LifecycleManifest>,
  resolving: ReadonlySet<string>,
  activationMode: LifecycleActivationMode,
  dependencyMode: LifecycleDependencyMode,
): ResolvedLifecycle {
  const lifecycle = resolveNearestLifecycle(scope, rows, manifest, { activationMode });
  if (lifecycle.state !== 'enabled') return lifecycle;
  if (resolving.has(manifest.key)) return { state: 'disabled', source: lifecycle.source };

  const next = new Set(resolving).add(manifest.key);
  for (const dependency of manifest.dependencies) {
    const dependencyManifest = manifests.get(dependency.key);
    if (!dependencyManifest || dependencyManifest.version !== dependency.version) {
      return { state: 'disabled', source: lifecycle.source };
    }
    if (dependencyMode === 'active'
      && resolveWithDependencies(scope, rows, dependencyManifest, manifests, next, activationMode, dependencyMode).state !== 'enabled') {
      return { state: 'disabled', source: lifecycle.source };
    }
  }
  return lifecycle;
}
