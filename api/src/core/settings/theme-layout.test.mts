import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyThemeLayout, type ThemeLayout } from '@platform/extensions/theme-layout';
import { builtInThemeManifests, builtInThemeRegistry, compiledThemeAssets, ThemeRegistry } from '../themes/registry.ts';
import { InvalidSettingsError, normalizePresentation, presentationRevision } from './validation.ts';
import { SitePresentationRevisionConflictError } from './errors.ts';
import { readThemeLayout, validateThemeLayout, validateThemePlacementAreas, writeThemeLayout } from './theme-layout.ts';

const tenant = { network_id: '3', site_id: '4', site_admin: true };
const layout: ThemeLayout = { version: 1, theme_key: 'twentytwentyfive', theme_version: '1.0.0', parts: [{ slot: 'header', template_key: 'header.compact' }], responsive: [{ viewport: 'mobile', page_gutter: 12, header_height: null, content_width: null, navigation_width: null }] };
function client(queries: { sql: string; values?: unknown[] }[] = []) {
  return { query: async (sql: string, values?: unknown[]) => {
    queries.push({ sql, values });
    if (sql.includes('FROM network_ancestor_chain')) return { rows: [{ network_id: '3' }], rowCount: 1 };
    if (sql.includes('effective_site_theme_key')) return { rows: [{ theme_key: null }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  } };
}
test('validates registered compiled Theme parts under the existing lifecycle locks and rejects stale/foreign keys', async () => {
  const assets = await compiledThemeAssets();
  const registry = new ThemeRegistry(builtInThemeManifests, new Map(assets.map((asset) => [asset.manifest.key, asset])));
  const queries: { sql: string; values?: unknown[] }[] = [];
  await validateThemeLayout(client(queries) as never, tenant, layout, emptyThemeLayout(), registry);
  assert.ok(queries.some(({ sql }) => sql.includes('pg_advisory_xact_lock')));
  assert.deepEqual(queries.find(({ sql }) => sql.includes('effective_site_theme_key'))?.values, ['3', '4']);
  assert.equal(queries.some(({ sql }) => sql.includes('theme_installation_releases')), false);
  await assert.rejects(() => validateThemeLayout(client() as never, tenant, { ...layout, theme_version: '2.0.0' }, emptyThemeLayout(), registry), SitePresentationRevisionConflictError);
  await assert.rejects(() => validateThemeLayout(client() as never, tenant, { ...layout, parts: [{ slot: 'header', template_key: 'header.missing' }] }, emptyThemeLayout(), registry), InvalidSettingsError);
  await assert.rejects(() => validateThemeLayout(client() as never, tenant, layout, emptyThemeLayout(), builtInThemeRegistry()), InvalidSettingsError);
  const missing = { ...layout, parts: [{ slot: 'header' as const, template_key: 'header.missing' }] };
  await validateThemeLayout(client() as never, tenant, { ...missing, responsive: [] }, missing, registry);
});

test('external Theme layout requires the current transaction-locked installed release', async () => {
  const source = (await compiledThemeAssets())[0]!;
  const manifest = { ...source.manifest, key: 'external' };
  const asset = { ...source, manifest };
  const registry = new ThemeRegistry([...builtInThemeManifests, manifest], new Map([[manifest.key, asset]]));
  const input = { ...layout, theme_key: manifest.key };
  for (const version of ['1.0.0', '2.0.0', undefined]) {
    const queries: string[] = [];
    const original = client();
    const connection = { query: async (sql: string, values?: unknown[]) => {
      queries.push(sql);
      if (sql.includes('effective_site_theme_key')) return { rows: [{ theme_key: manifest.key }], rowCount: 1 };
      if (sql.includes('theme_installation_releases')) return { rows: version ? [{ version }] : [], rowCount: version ? 1 : 0 };
      return original.query(sql, values);
    } };
    const operation = () => validateThemeLayout(connection as never, tenant, input, emptyThemeLayout(), registry);
    if (version === input.theme_version) await operation();
    else await assert.rejects(operation, SitePresentationRevisionConflictError);
    assert.ok(queries.some((sql) => sql.includes('FOR SHARE')));
  }
});
test('reads default/missing rows, round trips relational overrides, clears inherited settings and surfaces storage failure', async () => {
  assert.deepEqual(await readThemeLayout(client() as never, tenant), emptyThemeLayout());
  const read = { query: async (sql: string) => ({ rows: sql.includes('site_theme_layout_part') ? layout.parts : sql.includes('site_theme_layout_responsive') ? layout.responsive : [{ version: layout.version, theme_key: layout.theme_key, theme_version: layout.theme_version }], rowCount: 1 }) };
  assert.deepEqual(await readThemeLayout(read as never, tenant), layout);
  const queries: { sql: string; values?: unknown[] }[] = [];
  await writeThemeLayout(client(queries) as never, tenant, layout);
  assert.equal(queries.length, 4);
  assert.deepEqual(queries[1].values, ['3', '4', 1, 'twentytwentyfive', '1.0.0']);
  queries.length = 0;
  await writeThemeLayout(client(queries) as never, tenant, emptyThemeLayout());
  assert.equal(queries.length, 1);
  await assert.rejects(() => writeThemeLayout({ query: async () => { throw new Error('storage full'); } } as never, tenant, layout), /storage full/u);
});
test('preserves retired areas but disallows new unknown area assignments and authorizes numeric footer areas', () => {
  const widget = { placement_id: '11111111-1111-4111-8111-111111111111', widget_key: 'core.important', sidebar_id: 'retired.area', position: 0, visible: true, source_post_id: null, source_client_id: null };
  const previous = { widgets: [widget], navigation_items: [] };
  validateThemePlacementAreas(previous, previous);
  validateThemePlacementAreas(previous, { ...previous, widgets: [{ ...widget, sidebar_id: 'footer.column.4' }] });
  assert.throws(() => validateThemePlacementAreas(previous, { ...previous, widgets: [{ ...widget, sidebar_id: 'foreign.area' }] }), InvalidSettingsError);
  assert.throws(() => validateThemePlacementAreas(previous, { ...previous, navigation_items: [{ item_key: 'core.home', location_id: 'foreign', position: 0, visible: true }] }), InvalidSettingsError);
  const presentation = { homepage_mode: 'latest_posts' as const, homepage_post_id: null, cover_asset_id: null, posts_post_id: null, privacy_policy_post_id: null, navigation_items: [], widgets: [{ ...widget, sidebar_id: 'footer.column.4' }], theme_layout: layout, revision: 'A'.repeat(43) };
  assert.deepEqual(normalizePresentation(presentation).theme_layout, layout);
  const value = { ...presentation, archive_bases: { category: 'category', tag: 'tag', author: 'author' as const, search: 'search' as const } };
  assert.notEqual(presentationRevision(value), presentationRevision({ ...value, theme_layout: emptyThemeLayout() }));
});
