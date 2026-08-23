import type { FieldGroupPage } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import type { NormalizedPageInput } from '../pagination.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

export type FieldGroupRow = {
  id: string;
  parent_group_id: string;
  context_key: string;
  schema_key: string;
  group_key: string;
  group_label: string;
  field_id: string;
  field_key: string;
  field_label: string;
  field_type: string;
  is_required: boolean;
  is_searchable: boolean;
  sort_order: number;
};

type CountRow = {
  total: string;
};

export class FieldGroupsRepository {
  async list(
    client: PoolClient,
    tenant: TenantContext,
    page: NormalizedPageInput,
  ): Promise<FieldGroupPage> {
    const countResult = await client.query<CountRow>(`
      SELECT COUNT(*)::TEXT AS total
      FROM field_groups
      WHERE (network_id IS NULL OR network_id = $1::BIGINT)
        AND (site_id IS NULL OR site_id = $2::BIGINT)
        AND status = 'active'
        AND NOT EXISTS (
          SELECT 1
          FROM form
          JOIN field_groups AS form_root ON form_root.id = form.field_group_id
          WHERE form_root.network_id IS NOT DISTINCT FROM field_groups.network_id
            AND form_root.site_id IS NOT DISTINCT FROM field_groups.site_id
            AND form_root.context_key = field_groups.context_key
            AND form_root.schema_key = field_groups.schema_key
        )
        AND NOT (network_id IS NULL AND context_key = 'profile' AND schema_key = 'default' AND parent_group_id IS NULL)
    `, [tenant.network_id, tenant.site_id]);
    const result = await client.query<FieldGroupRow>(`
      WITH selected_groups AS (
        SELECT *
        FROM field_groups
        WHERE (network_id IS NULL OR network_id = $1::BIGINT)
          AND (site_id IS NULL OR site_id = $2::BIGINT)
          AND status = 'active'
          AND NOT EXISTS (
            SELECT 1
            FROM form
            JOIN field_groups AS form_root ON form_root.id = form.field_group_id
            WHERE form_root.network_id IS NOT DISTINCT FROM field_groups.network_id
              AND form_root.site_id IS NOT DISTINCT FROM field_groups.site_id
              AND form_root.context_key = field_groups.context_key
              AND form_root.schema_key = field_groups.schema_key
          )
          AND NOT (network_id IS NULL AND context_key = 'profile' AND schema_key = 'default' AND parent_group_id IS NULL)
        ORDER BY sort_order, id
        LIMIT $3 OFFSET $4
      )
      SELECT selected.id::TEXT AS id,
             COALESCE(selected.parent_group_id::TEXT, '') AS parent_group_id,
             selected.context_key,
             selected.schema_key,
             selected.group_key,
             selected.label AS group_label,
             COALESCE(field.id::TEXT, '') AS field_id,
             COALESCE(field.field_key, '') AS field_key,
             COALESCE(field.label, '') AS field_label,
             COALESCE(field.field_type::TEXT, '') AS field_type,
             COALESCE(field.is_required, FALSE) AS is_required,
             COALESCE(field.is_searchable, FALSE) AS is_searchable,
             COALESCE(field.sort_order, 0) AS sort_order
      FROM selected_groups AS selected
      LEFT JOIN fields AS field
        ON field.field_group_id = selected.id
       AND field.status = 'active'
      ORDER BY selected.sort_order, selected.id, field.sort_order, field.id
    `, [tenant.network_id, tenant.site_id, page.limit, page.offset]);
    return fieldGroupPageFromRows(result.rows, countResult.rows[0]?.total, page);
  }
}

export function fieldGroupPageFromRows(
  rows: readonly FieldGroupRow[],
  rawTotal: string | undefined,
  page: NormalizedPageInput,
): FieldGroupPage {
  const indexes = new Map<string, number>();
  const items: FieldGroupPage['items'] = [];
  for (const row of rows) {
    let index = indexes.get(row.id);
    if (index === undefined) {
      index = items.length;
      indexes.set(row.id, index);
      items.push({
        id: row.id,
        ...(row.parent_group_id ? { parent_group_id: row.parent_group_id } : {}),
        context_key: row.context_key,
        schema_key: row.schema_key,
        group_key: row.group_key,
        label: row.group_label,
        fields: [],
      });
    } else {
      assertSameGroup(items[index], row);
    }
    if (row.field_id) {
      items[index]?.fields.push({
        id: row.field_id,
        field_group_id: row.id,
        field_key: row.field_key,
        label: row.field_label,
        field_type: row.field_type,
        is_required: row.is_required,
        is_searchable: row.is_searchable,
        sort_order: row.sort_order,
      });
    }
  }
  return {
    items,
    page: { ...page, total: parseTotal(rawTotal) },
  };
}

function assertSameGroup(
  group: FieldGroupPage['items'][number] | undefined,
  row: FieldGroupRow,
): void {
  const parentGroupId = group?.parent_group_id ?? '';
  if (
    !group
    || parentGroupId !== row.parent_group_id
    || group.context_key !== row.context_key
    || group.schema_key !== row.schema_key
    || group.group_key !== row.group_key
    || group.label !== row.group_label
  ) {
    throw new Error('Field rows contain inconsistent group data.');
  }
}

function parseTotal(raw: string | undefined): number {
  if (raw === undefined || !/^(?:0|[1-9][0-9]*)$/u.test(raw)) {
    throw new Error('Field-group count is invalid.');
  }
  const total = Number(raw);
  if (!Number.isSafeInteger(total)) throw new Error('Field-group count exceeds safe bounds.');
  return total;
}
