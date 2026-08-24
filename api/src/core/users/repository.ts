import type { UserPage } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import type { NormalizedPageInput } from '../pagination.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

export type UserDirectoryRow = {
  id: string;
  network_id: string;
  display_name: string;
  member_slug: string;
  status: string;
};

type CountRow = {
  total: string;
};

type UserDirectoryPageRow = Omit<UserDirectoryRow, 'id'> & CountRow & { id: string | null };

export class UserDirectoryRepository {
  async list(
    client: PoolClient,
    tenant: TenantContext,
    page: NormalizedPageInput,
  ): Promise<UserPage> {
    const result = await client.query<UserDirectoryPageRow>(`
      WITH visible AS MATERIALIZED (
        SELECT account.id,
               account.display_name,
               membership.member_slug,
               membership.membership_status AS status
        FROM effective_network_memberships($1::BIGINT) AS membership
        JOIN users AS account ON account.id = membership.user_id
        WHERE membership.membership_status = 'active'
          AND account.status = 'active'
      ), total AS (
        SELECT COUNT(*)::TEXT AS total FROM visible
      ), page AS (
        SELECT id::TEXT AS id, display_name, member_slug, status
        FROM visible
        ORDER BY display_name, id
        LIMIT $2 OFFSET $3
      )
      SELECT page.id,
             $1::TEXT AS network_id,
             page.display_name,
             page.member_slug,
             page.status,
             total.total
      FROM total
      LEFT JOIN page ON TRUE
    `, [tenant.network_id, page.limit, page.offset]);
    const total = result.rows[0]?.total;
    return userPageFromRows(
      result.rows.filter((row): row is UserDirectoryPageRow & { id: string } => row.id !== null),
      total,
      page,
    );
  }
}

export function userPageFromRows(
  rows: readonly UserDirectoryRow[],
  rawTotal: string | undefined,
  page: NormalizedPageInput,
): UserPage {
  const total = parseTotal(rawTotal);
  return {
    items: rows.map((row) => ({
      id: row.id,
      network_id: row.network_id,
      display_name: row.display_name,
      member_slug: row.member_slug,
      role: 'user',
      status: row.status,
    })),
    page: { ...page, total },
  };
}

function parseTotal(raw: string | undefined): number {
  if (raw === undefined || !/^(?:0|[1-9][0-9]*)$/u.test(raw)) {
    throw new Error('User directory count is invalid.');
  }
  const total = Number(raw);
  if (!Number.isSafeInteger(total)) throw new Error('User directory count exceeds safe bounds.');
  return total;
}
