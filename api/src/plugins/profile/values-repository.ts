import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import type { FieldValue, NormalizedFieldSubmissionAnswer } from '@platform/field';

export type ProfileValueRow = {
  field_key: string;
  field_id: string;
  occurrence_path: string[];
  value_kind: NormalizedFieldSubmissionAnswer['value_kind'];
  value_text: string | null;
  value_integer: string | null;
  value_decimal: string | null;
  value_boolean: boolean | null;
  value_timestamp: string | null;
  value_json: unknown;
  updated_at: Date;
};

export class PostgreSQLProfileValuesRepository {
  async read(client: PoolClient, actorUserId: string): Promise<readonly ProfileValueRow[]> {
    const result = await client.query<ProfileValueRow>(`
      SELECT field.field_key,
             field.id::TEXT AS field_id,
             value.occurrence_path::TEXT[] AS occurrence_path,
             value.value_kind,
             value.value_text,
             value.value_integer::TEXT AS value_integer,
             value.value_decimal::TEXT AS value_decimal,
             value.value_boolean,
             value.value_timestamp::TEXT AS value_timestamp,
             value.value_json,
             value.updated_at
      FROM user_data AS value
      JOIN fields AS field ON field.id = value.field_id AND field.status = 'active'
      WHERE value.user_id = $1::BIGINT AND value.record_type = 'field'
      ORDER BY field.sort_order, field.id, value.occurrence_path
      LIMIT 501
    `, [actorUserId]);
    if (result.rows.length > 500) throw new Error('Profile value list exceeds the supported bound.');
    return Object.freeze([...result.rows]);
  }

  async replace(
    client: PoolClient,
    actorUserId: string,
    fieldIds: readonly string[],
    values: readonly NormalizedFieldSubmissionAnswer[],
  ): Promise<void> {
    if (fieldIds.length > 500 || values.length > 500) throw new Error('Profile value replacement exceeds the supported bound.');
    if (fieldIds.length > 0) {
      await client.query(`
        DELETE FROM user_data
        WHERE user_id = $1::BIGINT AND record_type = 'field' AND field_id = ANY($2::BIGINT[])
      `, [actorUserId, fieldIds]);
    }
    for (const answer of values) {
      if (!answer.field_id) throw new Error('Profile field identity is unavailable.');
      const stored = storedValue(answer);
      await client.query(`
        INSERT INTO user_data (
          user_id, record_type, field_id, occurrence_path, value_kind,
          value_text, value_integer, value_decimal, value_boolean, value_timestamp, value_json
        ) VALUES ($1::BIGINT, 'field', $2::BIGINT, $3::UUID[], $4,
          $5, $6::BIGINT, $7::NUMERIC, $8::BOOLEAN, $9::TIMESTAMPTZ, $10::JSONB)
      `, [actorUserId, answer.field_id, answer.occurrence_path, answer.value_kind, ...stored]);
    }
  }

  async erase(client: PoolClient, actorUserId: string): Promise<number> {
    const result = await client.query(`
      DELETE FROM user_data
      WHERE user_id = $1::BIGINT AND record_type = 'field'
    `, [actorUserId]);
    return result.rowCount ?? 0;
  }
}

export function profileValuesRevision(schemaRevision: string, rows: readonly ProfileValueRow[]): string {
  const payload = rows.map((row) => [
    row.field_id, row.occurrence_path, row.value_kind, rowValue(row), row.updated_at.toISOString(),
  ]);
  return createHash('sha256').update(JSON.stringify([schemaRevision, payload])).digest('base64url');
}

export function profileRowValue(row: ProfileValueRow): FieldValue {
  if (row.value_kind === 'text') return row.value_text ?? '';
  if (row.value_kind === 'integer') return row.value_integer ?? '';
  if (row.value_kind === 'decimal') return row.value_decimal ?? '';
  if (row.value_kind === 'boolean') return row.value_boolean ?? false;
  if (row.value_kind === 'timestamp') return row.value_timestamp ?? '';
  return Array.isArray(row.value_json) ? row.value_json as FieldValue : String(row.value_json ?? '');
}

function rowValue(row: ProfileValueRow): FieldValue { return profileRowValue(row); }

function storedValue(answer: NormalizedFieldSubmissionAnswer): [string | null, string | null, string | null, boolean | null, string | null, string | null] {
  const value = answer.value;
  if (answer.value_kind === 'text') return [String(value), null, null, null, null, null];
  if (answer.value_kind === 'integer') return [null, String(value), null, null, null, null];
  if (answer.value_kind === 'decimal') return [null, null, String(value), null, null, null];
  if (answer.value_kind === 'boolean') return [null, null, null, value === true, null, null];
  if (answer.value_kind === 'timestamp') return [null, null, null, null, String(value), null];
  return [null, null, null, null, null, JSON.stringify(value)];
}

export function profileValuesTransactionContext(tenant: TenantContext, actor: { userId: string; platformAdmin: boolean; networkAdmin: boolean; siteAdmin: boolean }) {
  return {
    networkId: tenant.network_id,
    siteId: tenant.site_id,
    userId: actor.userId,
    platformAdmin: actor.platformAdmin,
    networkAdmin: actor.networkAdmin,
    siteAdmin: actor.siteAdmin,
  };
}
