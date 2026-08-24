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
  const packageRows = rows.filter((row) => (
    row.packageKey === manifest.key && row.packageType === manifest.type
  ));
  if (scope.scopeType === 'site' && manifest.allowedScopes.includes('site')) {
    const siteRow = packageRows.find((row) => (
      row.networkId === scope.networkId && row.siteId === scope.siteId
    ));
    if (siteRow) return { state: siteRow.status, source: scope };
  }
  if (scope.scopeType !== 'platform' && manifest.allowedScopes.includes('network')) {
    const networkRow = nearestNetworkRow(packageRows, scope.networkId!);
    if (networkRow) {
      return {
        state: networkRow.status,
        source: { scopeType: 'network', networkId: networkRow.networkId! },
      };
    }
  }
  if (manifest.allowedScopes.includes('platform')) {
    const platformRow = packageRows.find((row) => row.networkId === null && row.siteId === null);
    if (platformRow) return { state: platformRow.status, source: { scopeType: 'platform' } };
  }
  return { state: 'disabled', source: null };
}

export function nearestNetworkRow(
  rows: readonly PackageLifecycleRow[],
  currentNetworkId: string,
): PackageLifecycleRow | undefined {
  return rows
    .filter((row) => row.networkId !== null && row.siteId === null)
    .sort((left, right) => networkRowRank(right, currentNetworkId) - networkRowRank(left, currentNetworkId))[0];
}

function networkRowRank(row: PackageLifecycleRow, currentNetworkId: string): number {
  if (row.networkDepth !== undefined) return row.networkDepth;
  return row.networkId === currentNetworkId ? Number.MAX_SAFE_INTEGER : -1;
}
