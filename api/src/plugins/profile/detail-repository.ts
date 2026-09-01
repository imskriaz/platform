import type { PoolClient } from 'pg';
import type { TenantContext } from '../../core/tenancy/resolver.ts';

export type ProfileValueKind = 'text' | 'integer' | 'decimal' | 'boolean' | 'timestamp' | 'json';

export type MemberProfileValueRow = {
  field_id: string;
  occurrence_path: string[];
  value_kind: ProfileValueKind;
  value_text: string | null;
  value_integer: string | null;
  value_decimal: string | null;
  value_boolean: boolean | null;
  value_timestamp: string | null;
  value_json: unknown;
};

export type MemberProfileProjectionRow = {
  member_id: string;
  network_id: string;
  display_name: string;
  member_slug: string;
  field_id: string | null;
  occurrence_path: string[] | null;
  value_kind: ProfileValueKind | null;
  value_text: string | null;
  value_integer: string | null;
  value_decimal: string | null;
  value_boolean: boolean | null;
  value_timestamp: string | null;
  value_json: unknown;
};

export type MemberProfileProjection = {
  member: {
    id: string;
    network_id: string;
    display_name: string;
    member_slug: string;
  };
  values: MemberProfileValueRow[];
};

export class PostgreSQLMemberProfileRepository {
  async get(
    client: PoolClient,
    tenant: TenantContext,
    memberId: string,
  ): Promise<MemberProfileProjection | undefined> {
    const result = await client.query<MemberProfileProjectionRow>(`
      SELECT member_id::TEXT AS member_id,
             network_id::TEXT AS network_id,
             display_name,
             member_slug,
             field_id::TEXT AS field_id,
             occurrence_path::TEXT[] AS occurrence_path,
             value_kind,
             value_text,
             value_integer::TEXT AS value_integer,
             value_decimal::TEXT AS value_decimal,
             value_boolean,
             value_timestamp::TEXT AS value_timestamp,
             value_json
      FROM profile_member_field_values($1::BIGINT, $2::BIGINT)
      ORDER BY field_id NULLS LAST, occurrence_path::TEXT[]
      LIMIT 501
    `, [tenant.network_id, memberId]);
    const first = result.rows[0];
    if (!first) return undefined;
    return {
      member: {
        id: first.member_id,
        network_id: first.network_id,
        display_name: first.display_name,
        member_slug: first.member_slug,
      },
      values: result.rows.flatMap((row) => row.field_id === null || row.value_kind === null || row.occurrence_path === null
        ? []
        : [{
          field_id: row.field_id,
          occurrence_path: row.occurrence_path,
          value_kind: row.value_kind,
          value_text: row.value_text,
          value_integer: row.value_integer,
          value_decimal: row.value_decimal,
          value_boolean: row.value_boolean,
          value_timestamp: row.value_timestamp,
          value_json: row.value_json,
        }]),
    };
  }
}
