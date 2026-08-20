import type { NetworkAccessPage } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import type { NormalizedPageInput } from '../pagination.ts';

const MAXIMUM_SITES_PER_PAGE = 5_000;

export type AccessibleNetworkRow = {
  id: string;
  name: string;
  primary_site_name: string;
  url: string;
  can_administer: boolean;
};

export type AccessibleSiteRow = {
  network_id: string;
  id: string;
  name: string;
  url: string;
  icon_url: string;
};

type CountRow = {
  total: string;
};

export type NetworkActor = {
  userId: string;
  platformAdmin: boolean;
};

export class AccessibleNetworksRepository {
  async list(
    client: PoolClient,
    actor: NetworkActor,
    page: NormalizedPageInput,
  ): Promise<NetworkAccessPage> {
    const filter = `
      network.status = 'active'
      AND (
        $2::BOOLEAN
        OR EXISTS (
          SELECT 1
          FROM user_data AS membership
          WHERE membership.network_id = network.id
            AND membership.membership_user_id = $1::BIGINT
            AND membership.record_type = 'membership'
            AND membership.status = 'active'
        )
      )
    `;
    const countResult = await client.query<CountRow>(`
      SELECT COUNT(*)::TEXT AS total
      FROM networks AS network
      WHERE ${filter}
    `, [actor.userId, actor.platformAdmin]);
    const networkResult = await client.query<AccessibleNetworkRow>(`
      SELECT network.id::TEXT AS id,
             network.name,
             COALESCE(primary_site.name, '') AS primary_site_name,
             COALESCE(primary_site.url, '') AS url,
             ($2::BOOLEAN OR EXISTS (
               SELECT 1
               FROM user_data AS administrator_membership
               WHERE administrator_membership.network_id = network.id
                 AND administrator_membership.membership_user_id = $1::BIGINT
                 AND administrator_membership.record_type = 'membership'
                 AND administrator_membership.role = 'administrator'
                 AND administrator_membership.status = 'active'
             )) AS can_administer
      FROM networks AS network
      LEFT JOIN sites AS primary_site
        ON primary_site.network_id = network.id
       AND primary_site.is_primary
       AND primary_site.status = 'active'
      WHERE ${filter}
      ORDER BY network.name, network.id
      LIMIT $3 OFFSET $4
    `, [actor.userId, actor.platformAdmin, page.limit, page.offset]);

    const networkIds = networkResult.rows.map((row) => row.id);
    let siteRows: AccessibleSiteRow[] = [];
    if (networkIds.length > 0) {
      const siteResult = await client.query<AccessibleSiteRow>(`
        SELECT site.network_id::TEXT AS network_id,
               site.id::TEXT AS id,
               site.name,
               site.url,
               CASE WHEN site.icon_asset_id IS NULL THEN ''
                    ELSE '/api/v1/assets/' || site.icon_asset_id::TEXT || '/content'
               END AS icon_url
        FROM sites AS site
        WHERE site.network_id = ANY($1::BIGINT[])
          AND site.status = 'active'
        ORDER BY site.network_id, site.name, site.id
        LIMIT $2
      `, [networkIds, MAXIMUM_SITES_PER_PAGE + 1]);
      siteRows = siteResult.rows;
    }
    return networkPageFromRows(
      networkResult.rows,
      siteRows,
      countResult.rows[0]?.total,
      page,
    );
  }
}

export function networkPageFromRows(
  networkRows: readonly AccessibleNetworkRow[],
  siteRows: readonly AccessibleSiteRow[],
  rawTotal: string | undefined,
  page: NormalizedPageInput,
): NetworkAccessPage {
  if (siteRows.length > MAXIMUM_SITES_PER_PAGE) {
    throw new Error(`Accessible Site list exceeds ${MAXIMUM_SITES_PER_PAGE} entries.`);
  }
  const networkIndexes = new Map<string, number>();
  const items: NetworkAccessPage['items'] = networkRows.map((row, index) => {
    if (networkIndexes.has(row.id)) throw new Error('Accessible Network results contain duplicate ids.');
    networkIndexes.set(row.id, index);
    return {
      id: row.id,
      name: row.name,
      ...(row.primary_site_name ? { primary_site_name: row.primary_site_name } : {}),
      ...(row.url ? { url: row.url } : {}),
      can_administer: row.can_administer,
      sites: [],
    };
  });
  for (const row of siteRows) {
    const networkIndex = networkIndexes.get(row.network_id);
    if (networkIndex === undefined) throw new Error('A Site references an unrequested Network.');
    items[networkIndex]?.sites.push({
      id: row.id,
      name: row.name,
      url: row.url,
      ...(row.icon_url ? { icon_url: row.icon_url } : {}),
    });
  }
  return {
    items,
    page: { ...page, total: parseTotal(rawTotal) },
  };
}

function parseTotal(raw: string | undefined): number {
  if (raw === undefined || !/^(?:0|[1-9][0-9]*)$/u.test(raw)) {
    throw new Error('Accessible Network count is invalid.');
  }
  const total = Number(raw);
  if (!Number.isSafeInteger(total)) {
    throw new Error('Accessible Network count exceeds safe bounds.');
  }
  return total;
}
