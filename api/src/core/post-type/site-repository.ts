import { createHash } from 'node:crypto';
import type { PostTypeDefinition } from '@platform/api-client';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { PutSitePostTypeInput, SitePostTypeConfiguration } from './site-types.ts';

type SitePostTypeRow = {
  post_type: string;
  code_owner: string | null;
  capability_key: string;
  plural_label: string;
  singular_label: string;
  add_label: string;
  edit_label: string;
  view_label: string;
  search_label: string;
  not_found_label: string;
  description: string;
  is_active: boolean;
  is_public: boolean;
  hierarchical: boolean;
  rewrite_base: string;
  editor_features: string[];
  taxonomies: string[];
  menu_order: number;
  show_ui: boolean;
  show_in_menu: boolean;
  show_in_nav_menus: boolean;
  show_in_admin_bar: boolean;
  show_in_rest: boolean;
  rest_base: string;
  menu_icon: string | null;
  has_archive: boolean;
  updated_at: Date;
};

export class SitePostTypeRepository {
  async list(client: PoolClient, tenant: TenantContext): Promise<SitePostTypeRow[]> {
    const result = await client.query<SitePostTypeRow>(`
      SELECT post_type, code_owner, capability_key, plural_label, singular_label,
             add_label, edit_label, view_label, search_label, not_found_label,
             description, is_active, is_public, hierarchical, rewrite_base,
             editor_features, taxonomies, menu_order, show_ui, show_in_menu,
             show_in_nav_menus, show_in_admin_bar, show_in_rest, rest_base,
             menu_icon, has_archive, updated_at
      FROM site_post_type
      WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
      ORDER BY menu_order, post_type
      LIMIT 1001
    `, [tenant.network_id, tenant.site_id]);
    if (result.rows.length > 1000) throw new RangeError('The Site post-type list exceeds its bound.');
    return result.rows;
  }

  async put(
    client: PoolClient,
    tenant: TenantContext,
    postType: string,
    codeDefinition: PostTypeDefinition | undefined,
    input: PutSitePostTypeInput,
  ): Promise<SitePostTypeRow> {
    const existing = await client.query<SitePostTypeRow>(`
      SELECT post_type, code_owner, capability_key, plural_label, singular_label,
             add_label, edit_label, view_label, search_label, not_found_label,
             description, is_active, is_public, hierarchical, rewrite_base,
             editor_features, taxonomies, menu_order, show_ui, show_in_menu,
             show_in_nav_menus, show_in_admin_bar, show_in_rest, rest_base,
             menu_icon, has_archive, updated_at
      FROM site_post_type
      WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND post_type = $3
      FOR UPDATE
    `, [tenant.network_id, tenant.site_id, postType]);
    const current = existing.rows[0];
    if ((current ? revision(current) : null) !== input.revision) throw new SitePostTypeRevisionConflictError();
    const capabilityKey = codeDefinition?.capability_key ?? 'core.posts';
    const owner = codeDefinition?.owner ?? null;
    const values = [
      tenant.network_id, tenant.site_id, postType, owner, capabilityKey,
      input.labels.name, input.labels.singular_name, input.labels.add_new_item,
      input.labels.edit_item, input.labels.view_item, input.labels.search_items,
      input.labels.not_found, input.description, input.active, input.public,
      input.hierarchical, input.rewrite_base, input.editor_features,
      input.taxonomies, input.menu_order, input.show_ui, input.show_in_menu,
      input.show_in_nav_menus, input.show_in_admin_bar, input.show_in_rest,
      input.rest_base, input.menu_icon, input.has_archive,
    ];
    const columns = `post_type, code_owner, capability_key, plural_label, singular_label,
      add_label, edit_label, view_label, search_label, not_found_label,
      description, is_active, is_public, hierarchical, rewrite_base,
      editor_features, taxonomies, menu_order, show_ui, show_in_menu,
      show_in_nav_menus, show_in_admin_bar, show_in_rest, rest_base,
      menu_icon, has_archive, updated_at`;
    if (!current) {
      try {
        const inserted = await client.query<SitePostTypeRow>(`
          INSERT INTO site_post_type (
            network_id, site_id, post_type, code_owner, capability_key,
            plural_label, singular_label, add_label, edit_label, view_label,
            search_label, not_found_label, description, is_active, is_public,
            hierarchical, rewrite_base, editor_features, taxonomies, menu_order,
            show_ui, show_in_menu, show_in_nav_menus, show_in_admin_bar, show_in_rest,
            rest_base, menu_icon, has_archive
          ) VALUES (
            $1::BIGINT, $2::BIGINT, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
            $13, $14, $15, $16, $17, $18::VARCHAR(80)[], $19::VARCHAR(80)[], $20,
            $21, $22, $23, $24, $25, $26, $27, $28
          ) RETURNING ${columns}
        `, values);
        return inserted.rows[0]!;
      } catch (error) {
        if (databaseErrorCode(error) === '23505') throw new SitePostTypeRevisionConflictError();
        throw error;
      }
    }
    const result = await client.query<SitePostTypeRow>(`
      UPDATE site_post_type SET
        code_owner = $4, capability_key = $5, plural_label = $6,
        singular_label = $7, add_label = $8, edit_label = $9,
        view_label = $10, search_label = $11, not_found_label = $12,
        description = $13, is_active = $14, is_public = $15,
        hierarchical = $16, rewrite_base = $17, editor_features = $18::VARCHAR(80)[],
        taxonomies = $19::VARCHAR(80)[], menu_order = $20, show_ui = $21,
        show_in_menu = $22, show_in_nav_menus = $23, show_in_admin_bar = $24,
        show_in_rest = $25, rest_base = $26, menu_icon = $27, has_archive = $28
      WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND post_type = $3
      RETURNING ${columns}
    `, values);
    if (!result.rows[0]) throw new SitePostTypeRevisionConflictError();
    return result.rows[0];
  }

  async reset(client: PoolClient, tenant: TenantContext, postType: string, expectedRevision: string): Promise<void> {
    const existing = await client.query<SitePostTypeRow>(`
      SELECT post_type, code_owner, capability_key, plural_label, singular_label,
             add_label, edit_label, view_label, search_label, not_found_label,
             description, is_active, is_public, hierarchical, rewrite_base,
             editor_features, taxonomies, menu_order, show_ui, show_in_menu,
             show_in_nav_menus, show_in_admin_bar, show_in_rest, rest_base,
             menu_icon, has_archive, updated_at
      FROM site_post_type
      WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND post_type = $3
      FOR UPDATE
    `, [tenant.network_id, tenant.site_id, postType]);
    const current = existing.rows[0];
    if (!current || revision(current) !== expectedRevision) throw new SitePostTypeRevisionConflictError();
    const result = await client.query(`
      DELETE FROM site_post_type
      WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND post_type = $3
    `, [tenant.network_id, tenant.site_id, postType]);
    if (result.rowCount !== 1) throw new SitePostTypeRevisionConflictError();
  }
}

export class SitePostTypeRevisionConflictError extends Error {}

export function configurationFromRow(row: SitePostTypeRow): SitePostTypeConfiguration {
  return {
    definition: definitionFromRow(row),
    source: row.code_owner ? 'code' : 'site',
    overridden: Boolean(row.code_owner),
    active: row.is_active,
    revision: revision(row),
  };
}

function definitionFromRow(row: SitePostTypeRow): PostTypeDefinition {
  return {
    key: row.post_type,
    owner: row.code_owner ?? 'site',
    capability_key: row.capability_key,
    labels: {
      name: row.plural_label, singular_name: row.singular_label,
      add_new_item: row.add_label, edit_item: row.edit_label,
      view_item: row.view_label, search_items: row.search_label,
      not_found: row.not_found_label,
    },
    description: row.description, public: row.is_public,
    hierarchical: row.hierarchical, rewrite_base: row.rewrite_base,
    editor_features: row.editor_features, taxonomies: row.taxonomies,
    menu_order: row.menu_order, show_ui: row.show_ui,
    show_in_menu: row.show_in_menu, show_in_nav_menus: row.show_in_nav_menus,
    show_in_admin_bar: row.show_in_admin_bar, show_in_rest: row.show_in_rest,
    rest_base: row.rest_base, menu_position: row.menu_order,
    menu_icon: row.menu_icon, has_archive: row.has_archive,
  };
}

function revision(row: SitePostTypeRow): string {
  return createHash('sha256').update(row.updated_at.toISOString()).digest('base64url');
}

function databaseErrorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code)
    : undefined;
}
