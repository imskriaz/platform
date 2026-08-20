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

export class UserDirectoryRepository {
  async list(
    client: PoolClient,
    tenant: TenantContext,
    page: NormalizedPageInput,
  ): Promise<UserPage> {
    const countResult = await client.query<CountRow>(`
      SELECT COUNT(*)::TEXT AS total
      FROM user_data
      WHERE network_id = $1::BIGINT
        AND record_type = 'membership'
        AND status = 'active'
    `, [tenant.network_id]);
    const result = await client.query<UserDirectoryRow>(`
      SELECT account.id::TEXT AS id,
             membership.network_id::TEXT AS network_id,
             account.display_name,
             membership.member_slug,
             membership.status
      FROM user_data AS membership
      JOIN users AS account ON account.id = membership.membership_user_id
      WHERE membership.network_id = $1::BIGINT
        AND membership.record_type = 'membership'
        AND membership.status = 'active'
      ORDER BY account.display_name, account.id
      LIMIT $2 OFFSET $3
    `, [tenant.network_id, page.limit, page.offset]);
    return userPageFromRows(result.rows, countResult.rows[0]?.total, page);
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
