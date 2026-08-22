import type { AdminScope, PackageLifecycleRow, PackageManifest } from '../admin-roles-packages/types.ts';

export type ResolvedPackageLifecycle = Readonly<{
  state: 'enabled' | 'disabled';
  source: AdminScope | null;
}>;

/** Resolve one package only. Callers may pass lifecycle rows for the entire catalog. */
export function resolveNearestPackageLifecycle(
  scope: AdminScope,
  rows: readonly PackageLifecycleRow[],
  manifest: PackageManifest,
): ResolvedPackageLifecycle {
  for (const candidate of scopeCandidates(scope)) {
    if (!manifest.allowedScopes.includes(candidate.scopeType)) continue;
    const row = rows.find((lifecycle) => (
      lifecycle.packageKey === manifest.key
      && lifecycle.packageType === manifest.type
      && lifecycle.networkId === (candidate.networkId ?? null)
      && lifecycle.siteId === (candidate.siteId ?? null)
    ));
    if (row) return { state: row.status, source: candidate };
  }
  return { state: 'disabled', source: null };
}

function scopeCandidates(scope: AdminScope): readonly AdminScope[] {
  if (scope.scopeType === 'site') {
    return [scope, { scopeType: 'network', networkId: scope.networkId }, { scopeType: 'platform' }];
  }
  if (scope.scopeType === 'network') return [scope, { scopeType: 'platform' }];
  return [scope];
}
