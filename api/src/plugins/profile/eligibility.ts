import type { ConditionOperator, FieldValueMap } from '@alumnicommons/field';
import type { PoolClient } from 'pg';

export type ProfileEligibilityField = {
  field_key: string;
  label: string;
  source: 'profile' | 'member_type';
  value_kind: 'text' | 'integer' | 'decimal' | 'boolean' | 'timestamp';
  operators: readonly ConditionOperator[];
  choices: readonly { value: string; label: string }[];
};

export interface ProfileEligibilityReader {
  fields(client: PoolClient, networkId: string): Promise<readonly ProfileEligibilityField[]>;
  values(client: PoolClient, networkId: string, userId: string): Promise<FieldValueMap>;
}

export type ProfileEligibilityAvailability = (
  client: PoolClient,
  networkId: string,
) => Promise<boolean>;

export class PostgreSQLProfileEligibilityReader implements ProfileEligibilityReader {
  readonly #available: ProfileEligibilityAvailability;

  constructor(available: ProfileEligibilityAvailability = async () => true) {
    this.#available = available;
  }

  async fields(client: PoolClient, networkId: string): Promise<readonly ProfileEligibilityField[]> {
    if (!await this.#available(client, networkId)) return [];
    const result = await client.query<{
      field_key: string;
      label: string;
      value_kind: ProfileEligibilityField['value_kind'];
    }>(`
      WITH candidates AS (
        SELECT field.field_key, field.label, field.value_kind,
               CASE WHEN root.network_id IS NULL THEN -1 ELSE ancestor.depth END AS depth,
               field.id
        FROM fields AS field
        JOIN field_groups AS root ON root.id = field.root_group_id
        LEFT JOIN network_ancestor_chain($1::BIGINT) AS ancestor ON ancestor.network_id = root.network_id
        WHERE root.context_key = 'profile' AND root.schema_key = 'default'
          AND root.site_id IS NULL AND root.status = 'active' AND field.status = 'active'
          AND (root.network_id IS NULL OR ancestor.network_id IS NOT NULL)
          AND field.field_key <> ALL(ARRAY['member_type', 'role']::TEXT[])
          AND field.field_type <> ALL(ARRAY['password', 'file', 'hidden', 'checkbox']::TEXT[])
          AND field.value_kind <> 'json'
      )
      SELECT DISTINCT ON (field_key) field_key, label, value_kind
      FROM candidates
      ORDER BY field_key, depth DESC, id DESC
      LIMIT 499
    `, [networkId]);
    const memberTypes = await client.query<{ value: string; label: string }>(`
      WITH lineage AS (
        SELECT network_id, depth FROM network_ancestor_chain($1::BIGINT)
      ), candidates AS (
        SELECT definition.*, -1 AS depth
        FROM member_types AS definition
        WHERE definition.scope_type = 'platform' AND definition.definition_state = 'defined'
        UNION ALL
        SELECT definition.*, lineage.depth
        FROM lineage
        JOIN member_types AS definition
          ON definition.scope_type = 'network' AND definition.network_id = lineage.network_id
        WHERE definition.definition_state <> 'inherit'
      ), effective AS (
        SELECT DISTINCT ON (member_type_key) *
        FROM candidates
        ORDER BY member_type_key, depth DESC
      )
      SELECT member_type_key AS value, singular_name AS label
      FROM effective
      WHERE definition_state = 'defined' AND status = 'active'
      ORDER BY singular_name, member_type_key
      LIMIT 1000
    `, [networkId]);
    const choiceOperators = ['equals', 'not_equals', 'is_empty', 'is_not_empty', 'in', 'not_in'] as const;
    return [
      {
        field_key: 'member_type', label: 'Member Type', source: 'member_type',
        value_kind: 'text', operators: choiceOperators, choices: memberTypes.rows,
      },
      ...result.rows.map(({ field_key, label, value_kind }) => ({
        field_key, label, source: 'profile' as const, value_kind,
        operators: eligibilityOperators(value_kind), choices: [],
      })),
    ];
  }

  async values(client: PoolClient, networkId: string, userId: string): Promise<FieldValueMap> {
    if (!await this.#available(client, networkId)) return {};
    const result = await client.query<EligibilityRow>(`
      SELECT field.field_key, value.value_kind, value.value_text,
             value.value_integer::TEXT, value.value_decimal::TEXT,
             value.value_boolean, value.value_timestamp::TEXT, value.value_json
      FROM user_data AS value
      JOIN fields AS field ON field.id = value.field_id
      JOIN field_groups AS owning_group ON owning_group.id = field.field_group_id
      JOIN field_groups AS root ON root.id = field.root_group_id
      WHERE value.record_type = 'field'
        AND value.user_id = $2::BIGINT
        AND root.context_key = 'profile'
        AND root.schema_key = 'default'
        AND root.site_id IS NULL
        AND root.status = 'active'
        AND owning_group.status = 'active'
        AND field.status = 'active'
        AND (
          root.network_id IS NULL
          OR EXISTS (
            SELECT 1 FROM network_ancestor_chain($1::BIGINT) AS ancestor
            WHERE ancestor.network_id = root.network_id
          )
        )
      ORDER BY field.field_key, field.id
      LIMIT 501
    `, [networkId, userId]);
    if (result.rows.length > 500) throw new Error('Profile eligibility field limit exceeded.');
    const values: Record<string, FieldValueMap[string]> = {};
    for (const row of result.rows) {
      if (Object.hasOwn(values, row.field_key)) {
        throw new Error('Effective Profile fields contain a duplicate field key.');
      }
      values[row.field_key] = eligibilityValue(row);
    }

    const audience = await client.query<AudienceRow>(`
      SELECT membership.member_type_key
      FROM effective_network_membership($1::BIGINT, $2::BIGINT) AS membership
    `, [networkId, userId]);
    const row = audience.rows[0];
    if (row?.member_type_key) values.member_type = row.member_type_key;
    return values;
  }
}

type EligibilityRow = {
  field_key: string;
  value_kind: 'text' | 'integer' | 'decimal' | 'boolean' | 'timestamp' | 'json';
  value_text: string | null;
  value_integer: string | null;
  value_decimal: string | null;
  value_boolean: boolean | null;
  value_timestamp: string | null;
  value_json: unknown;
};

type AudienceRow = { member_type_key: string | null };

function eligibilityOperators(valueKind: ProfileEligibilityField['value_kind']): readonly ConditionOperator[] {
  if (valueKind === 'boolean') return ['equals', 'not_equals'];
  if (valueKind === 'integer' || valueKind === 'decimal' || valueKind === 'timestamp') {
    return [
      'equals', 'not_equals', 'greater_than', 'greater_than_or_equal',
      'less_than', 'less_than_or_equal', 'is_empty', 'is_not_empty',
    ];
  }
  return [
    'equals', 'not_equals', 'contains', 'not_contains', 'starts_with',
    'ends_with', 'is_empty', 'is_not_empty', 'in', 'not_in',
  ];
}

function eligibilityValue(row: EligibilityRow): FieldValueMap[string] {
  switch (row.value_kind) {
    case 'text': return row.value_text;
    case 'integer': return row.value_integer;
    case 'decimal': return row.value_decimal;
    case 'boolean': return row.value_boolean;
    default:
      if (row.value_timestamp !== null) return row.value_timestamp;
      if (Array.isArray(row.value_json) || row.value_json === null
        || ['string', 'number', 'boolean'].includes(typeof row.value_json)) {
        return row.value_json as FieldValueMap[string];
      }
      return undefined;
  }
}
