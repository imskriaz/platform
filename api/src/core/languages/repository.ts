import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';

type LanguageTenant = Pick<TenantContext, 'network_id' | 'site_id'>;

const MAXIMUM_LIFECYCLE_ROWS = 3_000;

export type LanguageLifecycleRow = {
  networkId: string | null;
  siteId: string | null;
  networkDepth?: number;
  key: string;
  status: 'enabled' | 'disabled';
};

type DatabaseLifecycleRow = {
  network_id: string | null;
  site_id: string | null;
  network_depth: number | null;
  language_key: string;
  status: string;
};

export class ActiveLanguagesRepository {
  async listLifecycle(
    client: PoolClient,
    tenant: LanguageTenant,
    languageKeys: readonly string[],
  ): Promise<LanguageLifecycleRow[]> {
    if (languageKeys.length === 0) return [];
    const result = await client.query<DatabaseLifecycleRow>(`
      WITH ancestors AS (
        SELECT network_id, depth FROM network_ancestor_chain($2::BIGINT)
      )
      SELECT language.network_id::TEXT AS network_id,
             language.site_id::TEXT AS site_id,
             ancestor.depth AS network_depth,
             language.language_key,
             language.status
      FROM languages AS language
      LEFT JOIN ancestors AS ancestor ON ancestor.network_id=language.network_id
      WHERE language.language_key = ANY($1::TEXT[])
        AND (
          (language.network_id IS NULL AND language.site_id IS NULL)
          OR (ancestor.network_id IS NOT NULL AND language.site_id IS NULL)
          OR (language.network_id = $2::BIGINT AND language.site_id = $3::BIGINT)
        )
      ORDER BY language.language_key, ancestor.depth NULLS FIRST, language.site_id NULLS FIRST
      LIMIT $4
    `, [languageKeys, tenant.network_id, tenant.site_id, MAXIMUM_LIFECYCLE_ROWS + 1]);
    if (result.rows.length > MAXIMUM_LIFECYCLE_ROWS) {
      throw new Error(`Language lifecycle list exceeds ${MAXIMUM_LIFECYCLE_ROWS} entries.`);
    }
    return result.rows.flatMap((row) => {
      if (row.status !== 'enabled' && row.status !== 'disabled') return [];
      return [{
      networkId: row.network_id,
      siteId: row.site_id,
      ...(row.network_depth === null ? {} : { networkDepth: row.network_depth }),
      key: row.language_key,
      status: row.status,
      }];
    });
  }

  async listPathSegments(
    client: PoolClient,
    tenant: LanguageTenant,
  ): Promise<ReadonlyMap<string, string>> {
    const result = await client.query<{ locale: string; path_segment: string }>(`
      SELECT SUBSTRING(setting_key FROM 15) AS locale, value_text AS path_segment
      FROM setting
      WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
        AND LEFT(setting_key, 14) = 'language_path.'
        AND value_kind = 'text'
      ORDER BY setting_key
      LIMIT 101
    `, [tenant.network_id, tenant.site_id]);
    if (result.rows.length > 100) throw new Error('Site language paths exceed the supported limit.');
    return new Map(result.rows.map((row) => [row.locale, row.path_segment]));
  }
}
