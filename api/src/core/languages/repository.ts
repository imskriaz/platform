import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';

const MAXIMUM_LIFECYCLE_ROWS = 3_000;

export type LanguageLifecycleRow = {
  networkId: string | null;
  siteId: string | null;
  networkDepth?: number;
  packageKey: string;
  packageType: string;
  status: string;
};

type DatabaseLifecycleRow = {
  network_id: string | null;
  site_id: string | null;
  network_depth: number | null;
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
      WITH ancestors AS (
        SELECT network_id, depth FROM network_ancestor_chain($2::BIGINT)
      )
      SELECT package.network_id::TEXT AS network_id,
             package.site_id::TEXT AS site_id,
             ancestor.depth AS network_depth,
             package.package_key,
             package.package_type,
             package.status
      FROM packages AS package
      LEFT JOIN ancestors AS ancestor ON ancestor.network_id=package.network_id
      WHERE package.package_key = ANY($1::TEXT[])
        AND (
          (package.network_id IS NULL AND package.site_id IS NULL)
          OR (ancestor.network_id IS NOT NULL AND package.site_id IS NULL)
          OR (package.network_id = $2::BIGINT AND package.site_id = $3::BIGINT)
        )
      ORDER BY package.package_key, ancestor.depth NULLS FIRST, package.site_id NULLS FIRST
      LIMIT $4
    `, [packageKeys, tenant.network_id, tenant.site_id, MAXIMUM_LIFECYCLE_ROWS + 1]);
    if (result.rows.length > MAXIMUM_LIFECYCLE_ROWS) {
      throw new Error(`Language lifecycle list exceeds ${MAXIMUM_LIFECYCLE_ROWS} entries.`);
    }
    return result.rows.map((row) => ({
      networkId: row.network_id,
      siteId: row.site_id,
      ...(row.network_depth === null ? {} : { networkDepth: row.network_depth }),
      packageKey: row.package_key,
      packageType: row.package_type,
      status: row.status,
    }));
  }
}
