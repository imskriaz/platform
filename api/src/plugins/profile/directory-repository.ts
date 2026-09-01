import type { MemberPage } from '@platform/api-client';
import type { PoolClient } from 'pg';
import { parseDatabaseCount, type NormalizedPageInput } from '../../core/pagination.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';

export type MemberDirectoryInput = NormalizedPageInput & { search: string };

export type MemberDirectoryRow = {
  id: string;
  network_id: string;
  display_name: string;
  member_slug: string;
};

type CountRow = { total: string };
type MemberDirectoryPageRow = Omit<MemberDirectoryRow, 'id'> & CountRow & { id: string | null };

export class PostgreSQLMemberDirectoryRepository {
  async list(
    client: PoolClient,
    tenant: TenantContext,
    input: MemberDirectoryInput,
  ): Promise<MemberPage> {
    const result = await client.query<MemberDirectoryPageRow>(`
      WITH visible AS MATERIALIZED (
        SELECT account.id,
               account.display_name,
               membership.member_slug
        FROM effective_network_memberships($1::BIGINT) AS membership
        JOIN users AS account ON account.id = membership.user_id
        WHERE membership.membership_status = 'active'
          AND account.status = 'active'
          AND (
            $4::TEXT = ''
            OR LOWER(account.display_name) LIKE $4 || '%' ESCAPE '\\'
            OR LOWER(membership.member_slug) LIKE $4 || '%' ESCAPE '\\'
          )
      ), total AS (
        SELECT COUNT(*)::TEXT AS total FROM visible
      ), page AS (
        SELECT id::TEXT AS id, display_name, member_slug
        FROM visible
        ORDER BY display_name, id
        LIMIT $2 OFFSET $3
      )
      SELECT page.id,
             $1::TEXT AS network_id,
             page.display_name,
             page.member_slug,
             total.total
      FROM total
      LEFT JOIN page ON TRUE
    `, [tenant.network_id, input.limit, input.offset, memberSearchPrefix(input.search)]);
    const total = result.rows[0]?.total;
    return memberPageFromRows(
      result.rows.filter((row): row is MemberDirectoryPageRow & { id: string } => row.id !== null),
      total,
      input,
    );
  }
}

export function memberSearchPrefix(search: string): string {
  return search.toLowerCase().replace(/[\\%_]/gu, '\\$&');
}

export function memberPageFromRows(
  rows: readonly MemberDirectoryRow[],
  rawTotal: string | undefined,
  input: MemberDirectoryInput,
): MemberPage {
  const total = parseDatabaseCount(rawTotal, {
    invalid: 'Member directory count is invalid.',
    overflow: 'Member directory count exceeds safe bounds.',
  });
  return {
    items: rows.map((row) => ({
      id: row.id,
      network_id: row.network_id,
      display_name: row.display_name,
      member_slug: row.member_slug,
    })),
    page: { limit: input.limit, offset: input.offset, total },
  };
}
