import { createHash } from 'node:crypto';
import {
  validateFieldSchemaDefinition,
  type FieldDefinition,
  type FieldGroupDefinition,
  type FieldSchemaDefinition,
} from '@platform/field';
import type { PoolClient } from 'pg';

const DEFINITION_META_KEY = 'definition';
const ROOT_GROUP_KEY = 'schema-root';
const MAXIMUM_GROUP_ROWS = 101;
const MAXIMUM_FIELD_ROWS = 500;
const GROUP_ROW_PROBE_LIMIT = MAXIMUM_GROUP_ROWS + 1;
const FIELD_ROW_PROBE_LIMIT = MAXIMUM_FIELD_ROWS + 1;
const MAXIMUM_SETTINGS_BYTES = 1_000_000;
const KEY_PATTERN = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const POSITIVE_ID_PATTERN = /^[1-9][0-9]{0,18}$/u;

type SchemaScope = { networkId: string; siteId: string };

type RootRow = {
  id: string;
  network_id: string;
  site_id: string;
  schema_key: string;
};

type GroupRow = {
  id: string;
  parent_group_id: string | null;
  group_key: string;
  label: string;
  description: string | null;
  step_key: string | null;
  step_label: string | null;
  step_sort_order: number | null;
  repeat_minimum_items: number | null;
  repeat_initial_items: number | null;
  repeat_maximum_items: number | null;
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
  repeat_minimum_items: number | null;
  repeat_initial_items: number | null;
  repeat_maximum_items: number | null;
  sort_order: number;
  settings: StoredFieldSettings | null;
};

type SchemaSizeRow = {
  group_count: string;
  field_count: string;
  settings_bytes: string;
};

type ExistingFieldRow = {
  id: string;
  field_key: string;
};

type StoredFieldSettings = Omit<
  FieldDefinition,
  'id' | 'key' | 'field_type' | 'value_kind' | 'sort_order' | 'general' | 'input' | 'repeat'
> & {
  general: Omit<FieldDefinition['general'], 'label'>;
  input: Omit<FieldDefinition['input'], 'required'>;
};

export class SiteFieldSchemaNotFoundError extends Error {}
export class SiteFieldSchemaIdentityConflictError extends Error {}
export class SiteFieldSchemaReadLimitError extends Error {}

/** Stores one Site-local schema using the shared field definition authority. */
export class SiteFieldSchemaRepository {
  readonly #contextKey: string;
  readonly #rootLabel: string;

  constructor(contextKey: string, rootLabel = 'Field schema') {
    if (
      !validKey(contextKey)
      || !rootLabel.trim()
      || rootLabel !== rootLabel.trim()
      || [...rootLabel].length > 160
    ) {
      throw new TypeError('The Site field schema repository configuration is invalid.');
    }
    this.#contextKey = contextKey;
    this.#rootLabel = rootLabel;
  }

  async lockForRead(client: PoolClient, rootGroupId: string): Promise<void> {
    assertId(rootGroupId);
    const result = await client.query<{ locked: boolean }>(
      'SELECT lock_site_field_schema($1::BIGINT, $2::TEXT) AS locked',
      [rootGroupId, this.#contextKey],
    );
    if (!result.rows[0]?.locked) throw new SiteFieldSchemaNotFoundError();
  }

  async lockForWrite(client: PoolClient, rootGroupId: string): Promise<void> {
    await this.#lock(client, rootGroupId, 'FOR UPDATE');
  }

  async create(
    client: PoolClient,
    scope: SchemaScope,
    schemaKey: string,
    groups: readonly FieldGroupDefinition[],
  ): Promise<{ rootGroupId: string; schema: FieldSchemaDefinition }> {
    assertScope(scope);
    const candidate = validatedSchema(this.#contextKey, schemaKey, groups);
    let result;
    try {
      result = await client.query<{ id: string }>(`
        INSERT INTO field_groups (
          network_id, site_id, parent_group_id, context_key, schema_key,
          group_key, label, description, sort_order, status
        ) VALUES ($1::BIGINT, $2::BIGINT, NULL, $3, $4, $5, $6, '', 0, 'active')
        RETURNING id::TEXT AS id
      `, [scope.networkId, scope.siteId, this.#contextKey, schemaKey, ROOT_GROUP_KEY, this.#rootLabel]);
    } catch (error) {
      if (databaseErrorCode(error) === '23505') throw new SiteFieldSchemaIdentityConflictError();
      throw error;
    }
    const rootGroupId = result.rows[0]?.id;
    if (!rootGroupId) throw new Error('PostgreSQL did not return the Site field schema root.');
    await this.#replaceRows(client, {
      id: rootGroupId,
      network_id: scope.networkId,
      site_id: scope.siteId,
      schema_key: schemaKey,
    }, candidate.groups);
    return { rootGroupId, schema: await this.read(client, rootGroupId) };
  }

  async read(client: PoolClient, rootGroupId: string): Promise<FieldSchemaDefinition> {
    const root = await this.#root(client, rootGroupId);
    const size = await client.query<SchemaSizeRow>(`
      SELECT
        (SELECT COUNT(*)::TEXT
           FROM field_groups AS child
          WHERE child.network_id = $1::BIGINT
            AND child.site_id = $2::BIGINT
            AND child.context_key = $3
            AND child.schema_key = $4
            AND child.status = 'active') AS group_count,
        (SELECT COUNT(*)::TEXT
           FROM fields AS field
          WHERE field.root_group_id = $5::BIGINT
            AND field.status = 'active') AS field_count,
        (SELECT COALESCE(SUM(pg_column_size(meta.value_json)), 0)::TEXT
           FROM fields AS field
           JOIN field_meta AS meta
             ON meta.field_id = field.id
            AND meta.network_id = $1::BIGINT
            AND meta.meta_key = $6
            AND meta.value_kind = 'json'
          WHERE field.root_group_id = $5::BIGINT
            AND field.status = 'active') AS settings_bytes
    `, [
      root.network_id,
      root.site_id,
      this.#contextKey,
      root.schema_key,
      root.id,
      DEFINITION_META_KEY,
    ]);
    assertReadSize(size.rows[0]);

    const groupsResult = await client.query<GroupRow>(`
      SELECT id::TEXT AS id,
             parent_group_id::TEXT AS parent_group_id,
             group_key,
             label,
             description,
             step_key,
             step_label,
             step_sort_order,
             repeat_minimum_items,
             repeat_initial_items,
             repeat_maximum_items,
             sort_order
      FROM field_groups
      WHERE network_id = $1::BIGINT
        AND site_id = $2::BIGINT
        AND context_key = $3
        AND schema_key = $4
        AND status = 'active'
      ORDER BY sort_order, id
      LIMIT $5::INTEGER
    `, [root.network_id, root.site_id, this.#contextKey, root.schema_key, MAXIMUM_GROUP_ROWS]);
    const fieldsResult = await client.query<FieldRow>(`
      SELECT field.id::TEXT AS id,
             field.field_group_id::TEXT AS field_group_id,
             field.field_key,
             field.label,
             field.field_type,
             field.value_kind,
             field.is_required,
             field.repeat_minimum_items,
             field.repeat_initial_items,
             field.repeat_maximum_items,
             field.sort_order,
             meta.value_json AS settings
      FROM fields AS field
      LEFT JOIN field_meta AS meta
        ON meta.field_id = field.id
       AND meta.network_id = $2::BIGINT
       AND meta.meta_key = $3
       AND meta.value_kind = 'json'
      WHERE field.root_group_id = $1::BIGINT
        AND field.status = 'active'
      ORDER BY field.sort_order, field.id
      LIMIT $4::INTEGER
    `, [root.id, root.network_id, DEFINITION_META_KEY, MAXIMUM_FIELD_ROWS]);

    return schemaFromRows(this.#contextKey, root, groupsResult.rows, fieldsResult.rows);
  }

  async replace(
    client: PoolClient,
    rootGroupId: string,
    groups: readonly FieldGroupDefinition[],
  ): Promise<FieldSchemaDefinition> {
    const root = await this.#root(client, rootGroupId);
    const candidate = validatedSchema(this.#contextKey, root.schema_key, groups);
    await this.#replaceRows(client, root, candidate.groups);
    return this.read(client, root.id);
  }

  async #lock(client: PoolClient, rootGroupId: string, lock: 'FOR UPDATE'): Promise<void> {
    assertId(rootGroupId);
    const result = await client.query<{ id: string }>(`
      SELECT id::TEXT AS id
      FROM field_groups
      WHERE id = $1::BIGINT
        AND parent_group_id IS NULL
        AND context_key = $2
        AND network_id IS NOT NULL
        AND site_id IS NOT NULL
        AND status = 'active'
        AND app_network_matches(network_id)
        AND app_site_matches(site_id)
      ${lock}
    `, [rootGroupId, this.#contextKey]);
    if (!result.rows[0]) throw new SiteFieldSchemaNotFoundError();
  }

  async #root(client: PoolClient, rootGroupId: string): Promise<RootRow> {
    assertId(rootGroupId);
    const result = await client.query<RootRow>(`
      SELECT id::TEXT AS id,
             network_id::TEXT AS network_id,
             site_id::TEXT AS site_id,
             schema_key
      FROM field_groups
      WHERE id = $1::BIGINT
        AND parent_group_id IS NULL
        AND context_key = $2
        AND network_id IS NOT NULL
        AND site_id IS NOT NULL
        AND status = 'active'
        AND app_network_matches(network_id)
        AND app_site_matches(site_id)
      LIMIT 1
    `, [rootGroupId, this.#contextKey]);
    const root = result.rows[0];
    if (!root) throw new SiteFieldSchemaNotFoundError();
    return root;
  }

  async #replaceRows(
    client: PoolClient,
    root: RootRow,
    groups: readonly FieldGroupDefinition[],
  ): Promise<void> {
    const existingGroups = await client.query<{ id: string; group_key: string }>(`
      SELECT id::TEXT AS id, group_key
      FROM field_groups
      WHERE network_id = $1::BIGINT
        AND site_id = $2::BIGINT
        AND context_key = $3
        AND schema_key = $4
      ORDER BY id
      LIMIT $5::INTEGER
    `, [root.network_id, root.site_id, this.#contextKey, root.schema_key, GROUP_ROW_PROBE_LIMIT]);
    const existingFields = await client.query<ExistingFieldRow>(`
      SELECT id::TEXT AS id, field_key
      FROM fields
      WHERE root_group_id = $1::BIGINT
      ORDER BY id
      LIMIT $2::INTEGER
    `, [root.id, FIELD_ROW_PROBE_LIMIT]);
    if (
      existingGroups.rows.length > MAXIMUM_GROUP_ROWS
      || existingFields.rows.length > MAXIMUM_FIELD_ROWS
    ) {
      throw new SiteFieldSchemaReadLimitError();
    }

    const groupIds = new Map(existingGroups.rows.map((row) => [row.group_key, row.id]));
    const fieldIds = new Map(existingFields.rows.map((row) => [row.field_key, row.id]));
    const activeGroupIds = new Set<string>([root.id]);
    const activeFieldIds = new Set<string>();
    for (const group of groups) {
      await this.#upsertGroup(
        client,
        root,
        root.id,
        group,
        groupIds,
        fieldIds,
        activeGroupIds,
        activeFieldIds,
      );
    }
    await client.query(`
      UPDATE fields
      SET status = 'inactive'
      WHERE root_group_id = $1::BIGINT
        AND status = 'active'
        AND NOT (id = ANY($2::BIGINT[]))
    `, [root.id, [...activeFieldIds]]);
    await client.query(`
      UPDATE field_groups
      SET status = 'inactive'
      WHERE network_id = $1::BIGINT
        AND site_id = $2::BIGINT
        AND context_key = $3
        AND schema_key = $4
        AND status = 'active'
        AND NOT (id = ANY($5::BIGINT[]))
    `, [root.network_id, root.site_id, this.#contextKey, root.schema_key, [...activeGroupIds]]);
  }

  async #upsertGroup(
    client: PoolClient,
    root: RootRow,
    parentId: string,
    group: FieldGroupDefinition,
    groupIds: Map<string, string>,
    fieldIds: Map<string, string>,
    activeGroupIds: Set<string>,
    activeFieldIds: Set<string>,
  ): Promise<void> {
    const existingId = groupIds.get(group.key);
    if (existingId === root.id || (group.id !== undefined && existingId !== group.id)) {
      throw new SiteFieldSchemaIdentityConflictError();
    }
    const result = await client.query<{ id: string }>(`
      INSERT INTO field_groups (
        network_id, site_id, parent_group_id, context_key, schema_key, group_key,
        label, description, step_key, step_label, step_sort_order,
        repeat_minimum_items, repeat_initial_items, repeat_maximum_items,
        sort_order, status
      ) VALUES (
        $1::BIGINT, $2::BIGINT, $3::BIGINT, $4, $5, $6,
        $7, $8, $9, $10, $11, $12, $13, $14, $15, 'active'
      )
      ON CONFLICT (network_id, site_id, context_key, schema_key, group_key)
      DO UPDATE SET parent_group_id = EXCLUDED.parent_group_id,
                    label = EXCLUDED.label,
                    description = EXCLUDED.description,
                    step_key = EXCLUDED.step_key,
                    step_label = EXCLUDED.step_label,
                    step_sort_order = EXCLUDED.step_sort_order,
                    repeat_minimum_items = EXCLUDED.repeat_minimum_items,
                    repeat_initial_items = EXCLUDED.repeat_initial_items,
                    repeat_maximum_items = EXCLUDED.repeat_maximum_items,
                    sort_order = EXCLUDED.sort_order,
                    status = 'active'
      RETURNING id::TEXT AS id
    `, [
      root.network_id,
      root.site_id,
      parentId,
      this.#contextKey,
      root.schema_key,
      group.key,
      group.label,
      group.description,
      group.step?.key ?? null,
      group.step?.label ?? null,
      group.step?.sort_order ?? null,
      group.repeat?.minimum_items ?? null,
      group.repeat?.initial_items ?? null,
      group.repeat?.maximum_items ?? null,
      group.sort_order,
    ]);
    const groupId = result.rows[0]?.id;
    if (!groupId || (existingId !== undefined && existingId !== groupId)) {
      throw new SiteFieldSchemaIdentityConflictError();
    }
    groupIds.set(group.key, groupId);
    activeGroupIds.add(groupId);
    for (const field of group.fields) {
      await this.#upsertField(client, root, groupId, field, fieldIds, activeFieldIds);
    }
    for (const nested of group.groups) {
      await this.#upsertGroup(
        client,
        root,
        groupId,
        nested,
        groupIds,
        fieldIds,
        activeGroupIds,
        activeFieldIds,
      );
    }
  }

  async #upsertField(
    client: PoolClient,
    root: RootRow,
    groupId: string,
    field: FieldDefinition,
    fieldIds: Map<string, string>,
    activeFieldIds: Set<string>,
  ): Promise<void> {
    const existingId = fieldIds.get(field.key);
    if (field.id !== undefined && existingId !== field.id) {
      throw new SiteFieldSchemaIdentityConflictError();
    }
    const result = await client.query<{ id: string }>(`
      INSERT INTO fields (
        field_group_id, root_group_id, field_key, label, field_type, value_kind,
        is_required, is_searchable, repeat_minimum_items, repeat_initial_items,
        repeat_maximum_items, sort_order, status
      ) VALUES (
        $1::BIGINT, $2::BIGINT, $3, $4, $5, $6, $7, FALSE,
        $8, $9, $10, $11, 'active'
      )
      ON CONFLICT (root_group_id, field_key)
      DO UPDATE SET field_group_id = EXCLUDED.field_group_id,
                    label = EXCLUDED.label,
                    field_type = EXCLUDED.field_type,
                    value_kind = EXCLUDED.value_kind,
                    is_required = EXCLUDED.is_required,
                    repeat_minimum_items = EXCLUDED.repeat_minimum_items,
                    repeat_initial_items = EXCLUDED.repeat_initial_items,
                    repeat_maximum_items = EXCLUDED.repeat_maximum_items,
                    sort_order = EXCLUDED.sort_order,
                    status = 'active'
      RETURNING id::TEXT AS id
    `, [
      groupId,
      root.id,
      field.key,
      field.general.label,
      field.field_type,
      field.value_kind,
      field.input.required,
      field.repeat?.minimum_items ?? null,
      field.repeat?.initial_items ?? null,
      field.repeat?.maximum_items ?? null,
      field.sort_order,
    ]);
    const fieldId = result.rows[0]?.id;
    if (!fieldId || (existingId !== undefined && existingId !== fieldId)) {
      throw new SiteFieldSchemaIdentityConflictError();
    }
    fieldIds.set(field.key, fieldId);
    activeFieldIds.add(fieldId);
    await client.query(`
      INSERT INTO field_meta (network_id, field_id, meta_key, value_kind, value_json)
      VALUES ($1::BIGINT, $2::BIGINT, $3, 'json', $4::JSONB)
      ON CONFLICT (field_id, network_id, meta_key)
      DO UPDATE SET value_kind = 'json',
                    value_json = EXCLUDED.value_json,
                    value_text = NULL,
                    value_integer = NULL,
                    value_decimal = NULL,
                    value_boolean = NULL,
                    value_timestamp = NULL
    `, [root.network_id, fieldId, DEFINITION_META_KEY, JSON.stringify(settingsFor(field))]);
  }
}

function schemaFromRows(
  contextKey: string,
  root: RootRow,
  groupRows: readonly GroupRow[],
  fieldRows: readonly FieldRow[],
): FieldSchemaDefinition {
  const rootRow = groupRows.find((group) => group.id === root.id && group.parent_group_id === null);
  if (!rootRow || rootRow.group_key !== ROOT_GROUP_KEY) throw new SiteFieldSchemaNotFoundError();
  const groups = new Map<string, FieldGroupDefinition>();
  for (const row of groupRows) {
    if (row.id === root.id) continue;
    groups.set(row.id, {
      id: row.id,
      key: row.group_key,
      label: row.label,
      description: row.description ?? '',
      sort_order: row.sort_order,
      ...(row.step_key === null ? {} : {
        step: {
          key: row.step_key,
          label: row.step_label ?? '',
          sort_order: row.step_sort_order ?? 0,
        },
      }),
      ...repeatFromRow(row),
      groups: [],
      fields: [],
    });
  }
  for (const row of fieldRows) {
    const group = groups.get(row.field_group_id);
    if (!group || !row.settings) throw new SiteFieldSchemaNotFoundError();
    group.fields.push({
      id: row.id,
      key: row.field_key,
      field_type: row.field_type,
      value_kind: row.value_kind,
      sort_order: row.sort_order,
      ...row.settings,
      ...repeatFromRow(row),
      general: { ...row.settings.general, label: row.label },
      input: { ...row.settings.input, required: row.is_required },
    });
  }
  const topLevel: FieldGroupDefinition[] = [];
  for (const row of groupRows) {
    if (row.id === root.id) continue;
    const group = groups.get(row.id);
    if (!group) continue;
    if (row.parent_group_id === root.id) topLevel.push(group);
    else {
      const parent = row.parent_group_id ? groups.get(row.parent_group_id) : undefined;
      if (!parent) throw new SiteFieldSchemaNotFoundError();
      parent.groups.push(group);
    }
  }
  return validatedSchema(contextKey, root.schema_key, topLevel);
}

function settingsFor(field: FieldDefinition): StoredFieldSettings {
  const { label: _label, ...general } = field.general;
  const { required: _required, ...input } = field.input;
  return {
    general,
    input,
    conditions: field.conditions,
    ...(field.conditions_enabled === undefined ? {} : { conditions_enabled: field.conditions_enabled }),
    visibility: field.visibility,
    ...(field.options === undefined ? {} : { options: field.options }),
    ...(field.default === undefined ? {} : { default: field.default }),
    ...(field.suggestions === undefined ? {} : { suggestions: field.suggestions }),
  };
}

function repeatFromRow(row: {
  repeat_minimum_items: number | null;
  repeat_initial_items: number | null;
  repeat_maximum_items: number | null;
}): Pick<FieldDefinition, 'repeat'> {
  if (
    row.repeat_minimum_items === null
    || row.repeat_initial_items === null
    || row.repeat_maximum_items === null
  ) return {};
  return {
    repeat: {
      minimum_items: row.repeat_minimum_items,
      initial_items: row.repeat_initial_items,
      maximum_items: row.repeat_maximum_items,
    },
  };
}

function validatedSchema(
  contextKey: string,
  schemaKey: string,
  groups: readonly FieldGroupDefinition[],
): FieldSchemaDefinition {
  const candidate = {
    context_key: contextKey,
    schema_key: schemaKey,
    groups: structuredClone(groups),
  };
  const revision = createHash('sha256').update(JSON.stringify(candidate)).digest('base64url');
  return validateFieldSchemaDefinition({ ...candidate, revision }, { contextKey, schemaKey });
}

function assertReadSize(row: SchemaSizeRow | undefined): void {
  const groupCount = databaseCount(row?.group_count);
  const fieldCount = databaseCount(row?.field_count);
  const settingsBytes = databaseCount(row?.settings_bytes);
  if (
    groupCount < 1
    || groupCount > MAXIMUM_GROUP_ROWS
    || fieldCount > MAXIMUM_FIELD_ROWS
    || settingsBytes > MAXIMUM_SETTINGS_BYTES
  ) {
    throw new SiteFieldSchemaReadLimitError();
  }
}

function databaseCount(value: string | undefined): number {
  if (value === undefined || !/^(?:0|[1-9][0-9]*)$/u.test(value)) {
    throw new SiteFieldSchemaReadLimitError();
  }
  const count = Number(value);
  if (!Number.isSafeInteger(count)) throw new SiteFieldSchemaReadLimitError();
  return count;
}

function assertScope(scope: SchemaScope): void {
  assertId(scope.networkId);
  assertId(scope.siteId);
}

function assertId(value: string): void {
  if (!POSITIVE_ID_PATTERN.test(value)) throw new SiteFieldSchemaNotFoundError();
}

function validKey(value: string): boolean {
  return value.length <= 100 && KEY_PATTERN.test(value);
}

function databaseErrorCode(error: unknown): string | undefined {
  return error && typeof error === 'object' && 'code' in error
    ? String((error as { code: unknown }).code)
    : undefined;
}
