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
  const result = await client.query<{ site_id: string | null; status: string }>(`
    SELECT site_id::TEXT, status
    FROM packages
    WHERE package_key = $3
      AND package_type = $4
      AND network_id = $1::BIGINT
      AND (site_id IS NULL OR site_id = $2::BIGINT)
    ORDER BY site_id NULLS FIRST
    ${lockRows ? 'FOR SHARE' : ''}
  `, [tenant.network_id, tenant.site_id, packageKey, packageType]);
  const networkRow = result.rows.find((row) => row.site_id === null);
  if (packageType === 'module' && networkRow?.status === 'enabled') return true;
  return result.rows.find((row) => row.site_id === tenant.site_id)?.status === 'enabled';
}

function transactionContext(tenant: PackageActivationTenant): TransactionContext {
  return { networkId: tenant.network_id, siteId: tenant.site_id };
}
