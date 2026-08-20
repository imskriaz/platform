import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';

const MAXIMUM_LIFECYCLE_ROWS = 3_000;

export type LanguageLifecycleRow = {
  networkId: string | null;
  siteId: string | null;
  packageKey: string;
  packageType: string;
  status: string;
};

type DatabaseLifecycleRow = {
  network_id: string | null;
  site_id: string | null;
  package_key: string;
  package_type: string;
  status: string;
};

export class ActiveLanguagesRepository {
  async listLifecycle(
    client: PoolClient,
    tenant: TenantContext,
    packageKeys: readonly string[],
  ): Promise<LanguageLifecycleRow[]> {
    if (packageKeys.length === 0) return [];
    const result = await client.query<DatabaseLifecycleRow>(`
      SELECT network_id::TEXT AS network_id,
             site_id::TEXT AS site_id,
             package_key,
             package_type,
             status
      FROM packages
      WHERE package_key = ANY($1::TEXT[])
        AND (
          (network_id IS NULL AND site_id IS NULL)
          OR (network_id = $2::BIGINT AND site_id IS NULL)
          OR (network_id = $2::BIGINT AND site_id = $3::BIGINT)
        )
      ORDER BY package_key,
               CASE WHEN site_id IS NOT NULL THEN 2
                    WHEN network_id IS NOT NULL THEN 1
                    ELSE 0
               END
      LIMIT $4
    `, [packageKeys, tenant.network_id, tenant.site_id, MAXIMUM_LIFECYCLE_ROWS + 1]);
    if (result.rows.length > MAXIMUM_LIFECYCLE_ROWS) {
      throw new Error(`Language lifecycle list exceeds ${MAXIMUM_LIFECYCLE_ROWS} entries.`);
    }
    return result.rows.map((row) => ({
      networkId: row.network_id,
      siteId: row.site_id,
      packageKey: row.package_key,
      packageType: row.package_type,
      status: row.status,
    }));
  }
}
