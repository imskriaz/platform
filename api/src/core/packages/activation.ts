import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { AdminScope, PackageLifecycleRow, PackageManifest } from '../admin-roles-packages/types.ts';
import { resolveEffectivePackageLifecycle } from './lifecycle.ts';

export type PackageActivationRepository = {
  enabled(
    scope: AdminScope,
    manifest: PackageManifest,
    client?: PoolClient,
  ): Promise<boolean>;
};

export class PostgreSQLPackageActivationRepository implements PackageActivationRepository {
  readonly #manifests: ReadonlyMap<string, PackageManifest>;

  constructor(manifests: readonly PackageManifest[]) {
    this.#manifests = new Map(manifests.map((manifest) => [manifest.key, manifest]));
  }

  async enabled(
    scope: AdminScope,
    manifest: PackageManifest,
    client?: PoolClient,
  ): Promise<boolean> {
    if (client) return readEffectiveState(client, scope, manifest, this.#manifests, true);
    return withTransaction(transactionContext(scope), (transactionClient) =>
      readEffectiveState(transactionClient, scope, manifest, this.#manifests, false));
  }
}

async function readEffectiveState(
  client: PoolClient,
  scope: AdminScope,
  manifest: PackageManifest,
  manifests: ReadonlyMap<string, PackageManifest>,
  lockRows: boolean,
): Promise<boolean> {
  if (lockRows) await lockActivationHierarchy(client, scope);
  const packageKeys = dependencyClosure(manifest, manifests);
  const result = await client.query<{
    network_id: string | null; site_id: string | null; network_depth: number | null;
    package_key: string; package_type: string; status: string;
  }>(`
    WITH ancestors AS (
      SELECT network_id, depth FROM network_ancestor_chain($1::BIGINT)
      WHERE $1::BIGINT IS NOT NULL
    )
    SELECT package.network_id::TEXT, package.site_id::TEXT,
           ancestor.depth AS network_depth, package.package_key,
           package.package_type, package.status
    FROM packages AS package
    LEFT JOIN ancestors AS ancestor ON ancestor.network_id=package.network_id
    WHERE package.package_key = ANY($3::TEXT[])
      AND (
        (package.network_id IS NULL AND package.site_id IS NULL)
        OR ($1::BIGINT IS NOT NULL AND ancestor.network_id IS NOT NULL AND package.site_id IS NULL)
        OR ($2::BIGINT IS NOT NULL AND package.network_id=$1::BIGINT AND package.site_id=$2::BIGINT)
      )
    ORDER BY package.package_key, ancestor.depth NULLS FIRST, package.site_id NULLS FIRST
  `, [scope.networkId ?? null, scope.siteId ?? null, packageKeys]);
  return resolveEffectivePackageLifecycle(
    scope,
    result.rows.flatMap(toLifecycleRow),
    manifest,
    manifests,
  ).state === 'enabled';
}

async function lockActivationHierarchy(client: PoolClient, scope: AdminScope): Promise<void> {
  await sharedAdvisoryLock(client, 'packages:platform');
  if (scope.scopeType === 'platform') return;
  const ancestors = await client.query<{ network_id: string }>(`
    SELECT network_id::TEXT
    FROM network_ancestor_chain($1::BIGINT)
    ORDER BY depth
  `, [scope.networkId]);
  for (const ancestor of ancestors.rows) {
    await sharedAdvisoryLock(client, `packages:network:${ancestor.network_id}`);
  }
  if (scope.scopeType === 'site') {
    await sharedAdvisoryLock(client, `packages:site:${scope.networkId}:${scope.siteId}`);
  }
}

async function sharedAdvisoryLock(client: PoolClient, key: string): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock_shared(hashtextextended($1::TEXT, 0))', [key]);
}

function toLifecycleRow(row: {
  network_id: string | null;
  site_id: string | null;
  network_depth: number | null;
  package_key: string;
  package_type: string;
  status: string;
}): PackageLifecycleRow[] {
  if (row.status !== 'enabled' && row.status !== 'disabled') return [];
  return [{
    networkId: row.network_id,
    siteId: row.site_id,
    ...(row.network_depth === null ? {} : { networkDepth: row.network_depth }),
    packageKey: row.package_key,
    packageType: row.package_type,
    status: row.status,
  }];
}

function dependencyClosure(
  manifest: PackageManifest,
  manifests: ReadonlyMap<string, PackageManifest>,
): string[] {
  const keys = new Set<string>();
  const visit = (candidate: PackageManifest): void => {
    if (keys.has(candidate.key)) return;
    keys.add(candidate.key);
    for (const dependency of candidate.dependencies ?? []) {
      const dependencyManifest = manifests.get(dependency.key);
      if (dependencyManifest) visit(dependencyManifest);
    }
  };
  visit(manifest);
  return [...keys].sort();
}

function transactionContext(scope: AdminScope): TransactionContext {
  return { networkId: scope.networkId, siteId: scope.siteId };
}
