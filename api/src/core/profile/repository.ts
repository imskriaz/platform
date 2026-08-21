import type {
  FieldDefinition,
  FieldDefinitionOverride,
  FieldGroupDefinition,
  FieldSchemaDefinition,
  FieldSchemaOverrides,
} from '@alumnicommons/field-engine';
import type { PoolClient } from 'pg';

const CONTEXT_KEY = 'profile';
const SCHEMA_KEY = 'default';
const ROOT_GROUP_KEY = 'profile';
const PLATFORM_SETTINGS_KEY = 'definition';
const NETWORK_OVERRIDE_KEY = 'network_override';
const MAXIMUM_OVERRIDE_AUDIT_ROWS = 50_000;
const MAXIMUM_OVERRIDE_AUDIT_BYTES = 10_000_000;

type GroupRow = {
  id: string;
  parent_group_id: string | null;
  group_key: string;
  label: string;
  description: string | null;
  step_key: string | null;
  step_label: string | null;
  step_sort_order: number | null;
  sort_order: number;
};

type FieldRow = {
  id: string;
  field_group_id: string;
  field_key: string;
  label: string;
  field_type: FieldDefinition['field_type'];
  value_kind: FieldDefinition['value_kind'];
  is_required: boolean;
  sort_order: number;
  settings: PlatformFieldSettings;
};

type NetworkOverrideRow = {
  network_id: string;
  field_key: string;
  override: FieldDefinitionOverride;
};

type PlatformFieldSettings = Omit<FieldDefinition, 'id' | 'key' | 'field_type' | 'value_kind' | 'sort_order' | 'general' | 'input'> & {
  general: Omit<FieldDefinition['general'], 'label'>;
  input: Omit<FieldDefinition['input'], 'required'>;
};

export type StoredProfileSchema = Omit<FieldSchemaDefinition, 'context_key' | 'schema_key' | 'revision'> & {
  context_key: 'profile';
  schema_key: 'default';
};

export class ProfileFieldsRepository {
  async readPlatform(client: PoolClient): Promise<StoredProfileSchema> {
    const groupsResult = await client.query<GroupRow>(`
      SELECT id::TEXT AS id,
             parent_group_id::TEXT AS parent_group_id,
             group_key,
             label,
             description,
             step_key,
             step_label,
             step_sort_order,
             sort_order
      FROM field_groups
      WHERE network_id IS NULL
        AND site_id IS NULL
        AND context_key = 'profile'
        AND schema_key = 'default'
        AND status = 'active'
      ORDER BY sort_order, id
    `);
    const root = groupsResult.rows.find((group) => group.parent_group_id === null && group.group_key === ROOT_GROUP_KEY);
    if (!root) return emptyProfileSchema();

    const fieldsResult = await client.query<FieldRow>(`
      SELECT field.id::TEXT AS id,
             field.field_group_id::TEXT AS field_group_id,
             field.field_key,
             field.label,
             field.field_type,
             field.value_kind,
             field.is_required,
             field.sort_order,
             meta.value_json AS settings
      FROM fields AS field
      JOIN field_meta AS meta
        ON meta.field_id = field.id
       AND meta.network_id IS NULL
       AND meta.meta_key = $2
       AND meta.value_kind = 'json'
      WHERE field.root_group_id = $1::BIGINT
        AND field.status = 'active'
      ORDER BY field.sort_order, field.id
    `, [root.id, PLATFORM_SETTINGS_KEY]);
    return schemaFromRows(root.id, groupsResult.rows, fieldsResult.rows);
  }

  async replacePlatform(client: PoolClient, groups: readonly FieldGroupDefinition[]): Promise<StoredProfileSchema> {
    await client.query('SELECT pg_advisory_xact_lock(76001, 1)');
    const rootId = await this.ensureRoot(client);
    const existingGroups = await client.query<{ id: string; group_key: string }>(`
      SELECT id::TEXT AS id, group_key
      FROM field_groups
      WHERE network_id IS NULL AND site_id IS NULL
        AND context_key = 'profile' AND schema_key = 'default'
    `);
    const existingFields = await client.query<{
      id: string;
      field_key: string;
      field_type: FieldDefinition['field_type'];
      value_kind: FieldDefinition['value_kind'];
    }>(`
      SELECT id::TEXT AS id, field_key, field_type, value_kind
      FROM fields WHERE root_group_id = $1::BIGINT
    `, [rootId]);
    const groupIds = new Map(existingGroups.rows.map((row) => [row.group_key, row.id]));
    const existingFieldsByKey = new Map(existingFields.rows.map((row) => [row.field_key, row]));
    const activeGroupIds = new Set<string>([rootId]);
    const activeFieldIds = new Set<string>();
    for (const group of groups) {
      await this.upsertGroup(client, rootId, rootId, group, groupIds, existingFieldsByKey, activeGroupIds, activeFieldIds);
    }
    await client.query(`
      DELETE FROM field_meta AS meta
      USING fields AS field
      WHERE meta.field_id = field.id
        AND field.root_group_id = $1::BIGINT
        AND meta.network_id IS NOT NULL
        AND meta.meta_key = $2
        AND NOT (field.id = ANY($3::BIGINT[]))
    `, [rootId, NETWORK_OVERRIDE_KEY, [...activeFieldIds]]);
    await client.query(`
      UPDATE fields
      SET status = 'inactive'
      WHERE root_group_id = $1::BIGINT
        AND status = 'active'
        AND NOT (id = ANY($2::BIGINT[]))
    `, [rootId, [...activeFieldIds]]);
    await client.query(`
      UPDATE field_groups
      SET status = 'inactive'
      WHERE network_id IS NULL AND site_id IS NULL
        AND context_key = 'profile' AND schema_key = 'default'
        AND status = 'active'
        AND NOT (id = ANY($1::BIGINT[]))
    `, [[...activeGroupIds]]);
    return this.readPlatform(client);
  }

  async lockPlatform(client: PoolClient): Promise<void> {
    await client.query('SELECT pg_advisory_xact_lock(76001, 1)');
  }

  async lockNetwork(client: PoolClient, networkId: string): Promise<void> {
    await client.query('SELECT pg_advisory_xact_lock(76002, $1::INTEGER)', [boundedLockKey(networkId)]);
  }

  async readNetworkOverrides(client: PoolClient, networkId: string): Promise<FieldSchemaOverrides> {
    const result = await client.query<{ field_key: string; override: FieldDefinitionOverride }>(`
      SELECT field.field_key, meta.value_json AS override
      FROM field_meta AS meta
      JOIN fields AS field ON field.id = meta.field_id
      JOIN field_groups AS root ON root.id = field.root_group_id
      WHERE meta.network_id = $1::BIGINT
        AND meta.meta_key = $2
        AND meta.value_kind = 'json'
        AND field.status = 'active'
        AND root.network_id IS NULL
        AND root.context_key = 'profile'
        AND root.schema_key = 'default'
      ORDER BY field.field_key
    `, [networkId, NETWORK_OVERRIDE_KEY]);
    return { fields: Object.fromEntries(result.rows.map((row) => [row.field_key, row.override])) };
  }

  async readAllNetworkOverrides(client: PoolClient): Promise<Map<string, FieldSchemaOverrides>> {
    const sizeResult = await client.query<{ row_count: string; byte_count: string }>(`
      SELECT COUNT(*)::TEXT AS row_count,
             COALESCE(SUM(pg_column_size(meta.value_json)), 0)::TEXT AS byte_count
      FROM field_meta AS meta
      JOIN fields AS field ON field.id = meta.field_id
      JOIN field_groups AS root ON root.id = field.root_group_id
      WHERE meta.network_id IS NOT NULL
        AND meta.meta_key = $1
        AND meta.value_kind = 'json'
        AND field.status = 'active'
        AND root.network_id IS NULL
        AND root.site_id IS NULL
        AND root.context_key = 'profile'
        AND root.schema_key = 'default'
    `, [NETWORK_OVERRIDE_KEY]);
    const rowCount = Number(sizeResult.rows[0]?.row_count);
    const byteCount = Number(sizeResult.rows[0]?.byte_count);
    if (!Number.isSafeInteger(rowCount) || !Number.isSafeInteger(byteCount)
      || rowCount > MAXIMUM_OVERRIDE_AUDIT_ROWS || byteCount > MAXIMUM_OVERRIDE_AUDIT_BYTES) {
      throw new ProfileFieldOverrideAuditLimitError();
    }
    const result = await client.query<NetworkOverrideRow>(`
      SELECT meta.network_id::TEXT AS network_id,
             field.field_key,
             meta.value_json AS override
      FROM field_meta AS meta
      JOIN fields AS field ON field.id = meta.field_id
      JOIN field_groups AS root ON root.id = field.root_group_id
      WHERE meta.network_id IS NOT NULL
        AND meta.meta_key = $1
        AND meta.value_kind = 'json'
        AND field.status = 'active'
        AND root.network_id IS NULL
        AND root.context_key = 'profile'
        AND root.schema_key = 'default'
      ORDER BY meta.network_id, field.field_key
    `, [NETWORK_OVERRIDE_KEY]);
    const overrides = new Map<string, FieldSchemaOverrides>();
    for (const row of result.rows) {
      const current = overrides.get(row.network_id) ?? { fields: {} };
      current.fields[row.field_key] = row.override;
      overrides.set(row.network_id, current);
    }
    return overrides;
  }

  async replaceNetworkOverrides(
    client: PoolClient,
    networkId: string,
    overrides: FieldSchemaOverrides,
  ): Promise<FieldSchemaOverrides> {
    await this.lockNetwork(client, networkId);
    const fields = await client.query<{ id: string; field_key: string }>(`
      SELECT field.id::TEXT AS id, field.field_key
      FROM fields AS field
      JOIN field_groups AS root ON root.id = field.root_group_id
      WHERE root.network_id IS NULL
        AND root.context_key = 'profile'
        AND root.schema_key = 'default'
        AND field.status = 'active'
    `);
    const ids = new Map(fields.rows.map((field) => [field.field_key, field.id]));
    await client.query(`
      DELETE FROM field_meta AS meta
      USING fields AS field, field_groups AS root
      WHERE meta.field_id = field.id
        AND field.root_group_id = root.id
        AND meta.network_id = $1::BIGINT
        AND meta.meta_key = $2
        AND root.network_id IS NULL
        AND root.context_key = 'profile'
        AND root.schema_key = 'default'
    `, [networkId, NETWORK_OVERRIDE_KEY]);
    for (const [fieldKey, override] of Object.entries(overrides.fields)) {
      const fieldId = ids.get(fieldKey);
      if (!fieldId) throw new Error('Validated profile field override is not available.');
      await client.query(`
        INSERT INTO field_meta (network_id, field_id, meta_key, value_kind, value_json)
        VALUES ($1::BIGINT, $2::BIGINT, $3, 'json', $4::JSONB)
      `, [networkId, fieldId, NETWORK_OVERRIDE_KEY, JSON.stringify(override)]);
    }
    return this.readNetworkOverrides(client, networkId);
  }

  private async ensureRoot(client: PoolClient): Promise<string> {
    const result = await client.query<{ id: string }>(`
      INSERT INTO field_groups (
        network_id, site_id, parent_group_id, context_key, schema_key,
        group_key, label, description, sort_order, status
      ) VALUES (NULL, NULL, NULL, $1, $2, $3, 'Profile', '', 0, 'active')
      ON CONFLICT (network_id, site_id, context_key, schema_key, group_key)
      DO UPDATE SET status = 'active'
      RETURNING id::TEXT AS id
    `, [CONTEXT_KEY, SCHEMA_KEY, ROOT_GROUP_KEY]);
    const id = result.rows[0]?.id;
    if (!id) throw new Error('Profile schema root was not returned.');
    return id;
  }

  private async upsertGroup(
    client: PoolClient,
    rootId: string,
    parentId: string,
    group: FieldGroupDefinition,
    groupIds: Map<string, string>,
    existingFields: Map<string, { id: string; field_type: FieldDefinition['field_type']; value_kind: FieldDefinition['value_kind'] }>,
    activeGroupIds: Set<string>,
    activeFieldIds: Set<string>,
  ): Promise<void> {
    const existingId = groupIds.get(group.key);
    if (existingId === rootId) throw new ProfileFieldIdentityConflictError();
    if (group.id !== undefined && existingId !== group.id) throw new ProfileFieldIdentityConflictError();
    const result = await client.query<{ id: string }>(`
      INSERT INTO field_groups (
        network_id, site_id, parent_group_id, context_key, schema_key, group_key,
        label, description, step_key, step_label, step_sort_order, sort_order, status
      ) VALUES (NULL, NULL, $1::BIGINT, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'active')
      ON CONFLICT (network_id, site_id, context_key, schema_key, group_key)
      DO UPDATE SET parent_group_id = EXCLUDED.parent_group_id,
                    label = EXCLUDED.label,
                    description = EXCLUDED.description,
                    step_key = EXCLUDED.step_key,
                    step_label = EXCLUDED.step_label,
                    step_sort_order = EXCLUDED.step_sort_order,
                    sort_order = EXCLUDED.sort_order,
                    status = 'active'
      RETURNING id::TEXT AS id
    `, [parentId, CONTEXT_KEY, SCHEMA_KEY, group.key, group.label, group.description,
      group.step?.key ?? null, group.step?.label ?? null, group.step?.sort_order ?? null, group.sort_order]);
    const groupId = result.rows[0]?.id;
    if (!groupId) throw new Error('Profile field group was not returned.');
    activeGroupIds.add(groupId);
    groupIds.set(group.key, groupId);
    for (const field of group.fields) {
      await this.upsertField(client, rootId, groupId, field, existingFields, activeFieldIds);
    }
    for (const nested of group.groups) {
      await this.upsertGroup(client, rootId, groupId, nested, groupIds, existingFields, activeGroupIds, activeFieldIds);
    }
  }

  private async upsertField(
    client: PoolClient,
    rootId: string,
    groupId: string,
    field: FieldDefinition,
    existingFields: Map<string, { id: string; field_type: FieldDefinition['field_type']; value_kind: FieldDefinition['value_kind'] }>,
    activeFieldIds: Set<string>,
  ): Promise<void> {
    const existing = existingFields.get(field.key);
    if (field.id !== undefined && existing?.id !== field.id) throw new ProfileFieldIdentityConflictError();
    if (existing && (existing.field_type !== field.field_type || existing.value_kind !== field.value_kind)) {
      const referenced = await client.query<{ in_use: boolean }>(`
        SELECT EXISTS (SELECT 1 FROM user_data WHERE field_id = $1::BIGINT)
            OR EXISTS (SELECT 1 FROM form_data WHERE field_id = $1::BIGINT) AS in_use
      `, [existing.id]);
      if (referenced.rows[0]?.in_use) throw new ProfileFieldTypeInUseError();
    }
    const result = await client.query<{ id: string }>(`
      INSERT INTO fields (
        field_group_id, root_group_id, field_key, label, field_type, value_kind,
        is_required, is_searchable, sort_order, status
      ) VALUES ($1::BIGINT, $2::BIGINT, $3, $4, $5, $6, $7, FALSE, $8, 'active')
      ON CONFLICT (root_group_id, field_key)
      DO UPDATE SET field_group_id = EXCLUDED.field_group_id,
                    label = EXCLUDED.label,
                    field_type = EXCLUDED.field_type,
                    value_kind = EXCLUDED.value_kind,
                    is_required = EXCLUDED.is_required,
                    sort_order = EXCLUDED.sort_order,
                    status = 'active'
      RETURNING id::TEXT AS id
    `, [groupId, rootId, field.key, field.general.label, field.field_type,
      field.value_kind, field.input.required, field.sort_order]);
    const fieldId = result.rows[0]?.id;
    if (!fieldId) throw new Error('Profile field was not returned.');
    activeFieldIds.add(fieldId);
    existingFields.set(field.key, { id: fieldId, field_type: field.field_type, value_kind: field.value_kind });
    await client.query(`
      INSERT INTO field_meta (network_id, field_id, meta_key, value_kind, value_json)
      VALUES (NULL, $1::BIGINT, $2, 'json', $3::JSONB)
      ON CONFLICT (field_id, network_id, meta_key)
      DO UPDATE SET value_kind = 'json', value_json = EXCLUDED.value_json,
                    value_text = NULL, value_integer = NULL, value_decimal = NULL,
                    value_boolean = NULL, value_timestamp = NULL
    `, [fieldId, PLATFORM_SETTINGS_KEY, JSON.stringify(settingsFor(field))]);
  }
}

export class ProfileFieldIdentityConflictError extends Error {}
export class ProfileFieldTypeInUseError extends Error {}
export class ProfileFieldOverrideAuditLimitError extends Error {}

function emptyProfileSchema(): StoredProfileSchema {
  return { context_key: 'profile', schema_key: 'default', groups: [] };
}

function schemaFromRows(rootId: string, groupRows: readonly GroupRow[], fieldRows: readonly FieldRow[]): StoredProfileSchema {
  const groups = new Map<string, FieldGroupDefinition>();
  for (const row of groupRows) {
    if (row.id === rootId) continue;
    groups.set(row.id, {
      id: row.id,
      key: row.group_key,
      label: row.label,
      description: row.description ?? '',
      sort_order: row.sort_order,
      ...(row.step_key === null ? {} : { step: { key: row.step_key, label: row.step_label ?? '', sort_order: row.step_sort_order ?? 0 } }),
      groups: [],
      fields: [],
    });
  }
  for (const row of fieldRows) {
    const group = groups.get(row.field_group_id);
    if (!group) throw new Error('Profile field references an unavailable group.');
    group.fields.push(fieldFromRow(row));
  }
  const rootGroups: FieldGroupDefinition[] = [];
  for (const row of groupRows) {
    if (row.id === rootId) continue;
    const group = groups.get(row.id);
    if (!group) continue;
    if (row.parent_group_id === rootId) rootGroups.push(group);
    else {
      const parent = row.parent_group_id ? groups.get(row.parent_group_id) : undefined;
      if (!parent) throw new Error('Profile field group references an unavailable parent.');
      parent.groups.push(group);
    }
  }
  return { context_key: 'profile', schema_key: 'default', groups: rootGroups };
}

function fieldFromRow(row: FieldRow): FieldDefinition {
  return {
    id: row.id,
    key: row.field_key,
    field_type: row.field_type,
    value_kind: row.value_kind,
    sort_order: row.sort_order,
    ...row.settings,
    general: { ...row.settings.general, label: row.label },
    input: { ...row.settings.input, required: row.is_required },
  };
}

function settingsFor(field: FieldDefinition): PlatformFieldSettings {
  const { label: _label, ...general } = field.general;
  const { required: _required, ...input } = field.input;
  return {
    general,
    input,
    conditions: field.conditions,
    visibility: field.visibility,
    ...(field.options === undefined ? {} : { options: field.options }),
    ...(field.default === undefined ? {} : { default: field.default }),
    ...(field.suggestions === undefined ? {} : { suggestions: field.suggestions }),
  };
}

function boundedLockKey(networkId: string): number {
  const value = BigInt(networkId) % BigInt(2_147_483_647);
  return Number(value);
}
