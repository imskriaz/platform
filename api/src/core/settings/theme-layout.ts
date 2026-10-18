import type { PoolClient } from 'pg';
import { emptyThemeLayout, parseThemeLayout, DEFAULT_THEME_MENU_LOCATIONS, DEFAULT_THEME_WIDGET_AREAS, type ThemeLayout } from '@platform/extensions/theme-layout';
import type { SiteNavigationPlacement, SiteWidgetPlacement } from '@platform/api-client';
import type { SettingsTenant } from './types.ts';
import { builtInThemeManifests, type ThemeRegistry } from '../themes/registry.ts';
import { lockLifecycleHierarchy } from '../scoped-lifecycle/postgresql.ts';
import { InvalidSettingsError } from './validation.ts';
import { SitePresentationRevisionConflictError } from './errors.ts';

export async function readThemeLayout(client: PoolClient, tenant: SettingsTenant): Promise<ThemeLayout> {
  const identity = await client.query<{ version: 1; theme_key: string; theme_version: string }>(`
    SELECT version, theme_key, theme_version FROM site_theme_layout
    WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT`, [tenant.network_id, tenant.site_id]);
  if (!identity.rows[0]) return emptyThemeLayout();
  const parts = await client.query<ThemeLayout['parts'][number]>(`
    SELECT slot, template_key FROM site_theme_layout_part
    WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT ORDER BY slot LIMIT 4`, [tenant.network_id, tenant.site_id]);
  const responsive = await client.query<ThemeLayout['responsive'][number]>(`
    SELECT viewport, page_gutter, header_height, content_width, navigation_width FROM site_theme_layout_responsive
    WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT ORDER BY viewport LIMIT 4`, [tenant.network_id, tenant.site_id]);
  return parseThemeLayout({ ...identity.rows[0], parts: parts.rows, responsive: responsive.rows });
}

export async function validateThemeLayout(client: PoolClient, tenant: SettingsTenant, input: ThemeLayout, current: ThemeLayout, registry: ThemeRegistry): Promise<void> {
  if (JSON.stringify(input) === JSON.stringify(current) || input.theme_key === null) return;
  await lockLifecycleHierarchy(client, { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id }, [], { table: 'themes', keyColumn: 'theme_key', exclusiveEnabled: true });
  const active = await client.query<{ theme_key: string | null }>('SELECT effective_site_theme_key($1::BIGINT, $2::BIGINT) AS theme_key', [tenant.network_id, tenant.site_id]);
  const key = active.rows[0]?.theme_key ?? registry.defaultTheme().key;
  const manifest = registry.manifests().find((item) => item.key === key);
  if (input.theme_key !== key || !manifest || input.theme_version !== manifest.version) throw new SitePresentationRevisionConflictError();
  const templates = registry.templatePartSources(key);
  if (!builtInThemeManifests.some((compiled) => compiled.key === key)) {
    if (!registry.assets(key)) throw new SitePresentationRevisionConflictError();
    const release = await client.query<{ version: string }>("SELECT version FROM theme_installation_releases WHERE theme_key = $1 AND state = 'active' FOR SHARE", [key]);
    if (release.rows[0]?.version !== input.theme_version) throw new SitePresentationRevisionConflictError();
  }
  for (const part of input.parts) {
    if (Object.hasOwn(templates, part.template_key)) continue;
    // Missing saved parts remain repairable without blocking unrelated overrides.
    if (current.theme_key === input.theme_key && current.theme_version === input.theme_version
      && current.parts.some((saved) => saved.slot === part.slot && saved.template_key === part.template_key)) continue;
    throw new InvalidSettingsError('Choose an available template part from the active Theme.');
  }
}

export async function writeThemeLayout(client: PoolClient, tenant: SettingsTenant, layout: ThemeLayout): Promise<void> {
  await client.query('DELETE FROM site_theme_layout WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT', [tenant.network_id, tenant.site_id]);
  if (layout.theme_key === null) return;
  await client.query(`INSERT INTO site_theme_layout (network_id, site_id, version, theme_key, theme_version)
    VALUES ($1::BIGINT, $2::BIGINT, $3, $4, $5)`, [tenant.network_id, tenant.site_id, layout.version, layout.theme_key, layout.theme_version]);
  if (layout.parts.length) await client.query(`INSERT INTO site_theme_layout_part (network_id, site_id, slot, template_key)
    SELECT $1::BIGINT, $2::BIGINT, part.slot, part.template_key FROM UNNEST($3::TEXT[], $4::TEXT[]) AS part(slot, template_key)`,
  [tenant.network_id, tenant.site_id, layout.parts.map(({ slot }) => slot), layout.parts.map(({ template_key }) => template_key)]);
  if (layout.responsive.length) await client.query(`INSERT INTO site_theme_layout_responsive
    (network_id, site_id, viewport, page_gutter, header_height, content_width, navigation_width)
    SELECT $1::BIGINT, $2::BIGINT, item.viewport, item.page_gutter, item.header_height, item.content_width, item.navigation_width
    FROM UNNEST($3::TEXT[], $4::SMALLINT[], $5::SMALLINT[], $6::SMALLINT[], $7::SMALLINT[]) AS item(viewport, page_gutter, header_height, content_width, navigation_width)`,
  [tenant.network_id, tenant.site_id, layout.responsive.map(({ viewport }) => viewport), ...(['page_gutter', 'header_height', 'content_width', 'navigation_width'] as const).map((field) => layout.responsive.map((item) => item[field]))]);
}

export function validateThemePlacementAreas(previous: { widgets: SiteWidgetPlacement[]; navigation_items: SiteNavigationPlacement[] }, incoming: { widgets: SiteWidgetPlacement[]; navigation_items: SiteNavigationPlacement[] }): void {
  for (const item of incoming.widgets) {
    if (DEFAULT_THEME_WIDGET_AREAS.some(({ id }) => id === item.sidebar_id)
      || previous.widgets.some((old) => old.placement_id === item.placement_id && old.sidebar_id === item.sidebar_id)) continue;
    throw new InvalidSettingsError('Choose a supported Theme widget area.');
  }
  for (const item of incoming.navigation_items) {
    if (DEFAULT_THEME_MENU_LOCATIONS.some(({ id }) => id === item.location_id)
      || previous.navigation_items.some((old) => old.item_key === item.item_key && old.location_id === item.location_id)) continue;
    throw new InvalidSettingsError('Choose a supported Theme navigation location.');
  }
}
