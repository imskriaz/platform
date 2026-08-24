import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';

export type PackageActivationTenant = {
  network_id: string;
  site_id: string;
};

export type PackageActivationRepository = {
  enabled(
    tenant: PackageActivationTenant,
    packageKey: string,
    packageType: 'module' | 'theme' | 'language',
    client?: PoolClient,
  ): Promise<boolean>;
};

export class PostgreSQLPackageActivationRepository implements PackageActivationRepository {
  async enabled(
    tenant: PackageActivationTenant,
    packageKey: string,
    packageType: 'module' | 'theme' | 'language',
    client?: PoolClient,
  ): Promise<boolean> {
    if (client) return readEffectiveState(client, tenant, packageKey, packageType, true);
    return withTransaction(transactionContext(tenant), (transactionClient) =>
      readEffectiveState(transactionClient, tenant, packageKey, packageType, false));
  }
}

async function readEffectiveState(
  client: PoolClient,
  tenant: PackageActivationTenant,
  packageKey: string,
  packageType: 'module' | 'theme' | 'language',
  lockRows: boolean,
): Promise<boolean> {
  const result = await client.query<{
    network_id: string | null; site_id: string | null; network_depth: number | null; status: string;
  }>(`
    WITH ancestors AS (
      SELECT network_id, depth FROM network_ancestor_chain($1::BIGINT)
    )
    SELECT package.network_id::TEXT, package.site_id::TEXT,
           ancestor.depth AS network_depth, package.status
    FROM packages AS package
    LEFT JOIN ancestors AS ancestor ON ancestor.network_id=package.network_id
    WHERE package.package_key = $3
      AND package.package_type = $4
      AND (
        (package.network_id IS NULL AND package.site_id IS NULL)
        OR (ancestor.network_id IS NOT NULL AND package.site_id IS NULL)
        OR (package.network_id=$1::BIGINT AND package.site_id=$2::BIGINT)
      )
    ORDER BY ancestor.depth NULLS FIRST, package.site_id NULLS FIRST
    ${lockRows ? 'FOR SHARE OF package' : ''}
  `, [tenant.network_id, tenant.site_id, packageKey, packageType]);
  const networkRow = result.rows
    .filter((row) => row.network_id !== null && row.site_id === null)
    .sort((left, right) => (right.network_depth ?? -1) - (left.network_depth ?? -1))[0];
  if (packageType === 'module' && networkRow?.status === 'enabled') return true;
  const siteRow = result.rows.find((row) => (
    row.network_id === tenant.network_id && row.site_id === tenant.site_id
  ));
  if (siteRow) return siteRow.status === 'enabled';
  if (networkRow) return networkRow.status === 'enabled';
  return result.rows.find((row) => row.network_id === null && row.site_id === null)?.status === 'enabled';
}

function transactionContext(tenant: PackageActivationTenant): TransactionContext {
  return { networkId: tenant.network_id, siteId: tenant.site_id };
}
