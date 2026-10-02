import type { SiteWidgetPlacement } from '@platform/api-client';
import { CORE_WIDGET_DEFINITIONS, MAX_SITE_WIDGET_PLACEMENTS } from '@platform/extensions';
import type { PoolClient } from 'pg';
import type { BlockCatalog } from '../blocks/types.ts';
import { InvalidSettingsError } from '../settings/validation.ts';

/** Validate locators without copying content or creating another content store.
 * Unchanged broken references remain editable after deactivation or deletion. */
export async function validateWidgetSources(client: PoolClient, tenant: { network_id: string; site_id: string },
  current: readonly SiteWidgetPlacement[], incoming: readonly SiteWidgetPlacement[], catalog?: BlockCatalog): Promise<void> {
  if (incoming.length > MAX_SITE_WIDGET_PLACEMENTS) throw new InvalidSettingsError('The widgets are invalid.');
  const previous = new Map(current.map((placement) => [placement.placement_id, placement]));
  const core = new Set<string>(CORE_WIDGET_DEFINITIONS.map(({ key }) => key));
  const definitions = new Map((catalog?.types() ?? []).flatMap((block) =>
    (block.presentation?.widgets ?? []).map(({ key }) => [key, block.key] as const)));
  const changed: Array<{ placement: SiteWidgetPlacement; blockKey: string }> = [];
  for (const placement of incoming) {
    const old = previous.get(placement.placement_id);
    if (old && old.widget_key === placement.widget_key && old.source_post_id === placement.source_post_id
      && old.source_client_id === placement.source_client_id) continue;
    if (core.has(placement.widget_key)) {
      if (placement.source_post_id !== null || placement.source_client_id !== null) throw new InvalidSettingsError('This widget does not use a content source.');
      continue;
    }
    const blockKey = definitions.get(placement.widget_key);
    if (!blockKey || !placement.source_post_id || !placement.source_client_id) throw new InvalidSettingsError('Choose an active widget and published content source.');
    changed.push({ placement, blockKey });
  }
  if (!changed.length) return;
  // At most 100 indexed Post/client-ID lookups, one round trip. Row locks keep
  // validation and placement writes atomic with content replacement/deletion.
  const sources = await client.query<{ placement_id: string }>(`
    SELECT requested.placement_id
    FROM unnest($3::UUID[], $4::BIGINT[], $5::TEXT[], $6::TEXT[])
      AS requested(placement_id, post_id, client_id, block_type)
    JOIN effective_published_site_posts($1::BIGINT, $2::BIGINT) effective ON effective.post_id = requested.post_id
    JOIN post source ON source.id = effective.post_id AND source.network_id = effective.source_network_id AND source.site_id = effective.source_site_id
      AND source.status = 'published' AND source.visibility = 'public' AND source.published_at <= NOW()
    JOIN page_block block ON block.post_id = source.id AND block.network_id = source.network_id AND block.site_id = source.site_id
      AND block.client_id = requested.client_id AND block.block_type = requested.block_type
    ORDER BY source.id, block.id
    FOR SHARE OF source, block`, [tenant.network_id, tenant.site_id,
    changed.map(({ placement }) => placement.placement_id), changed.map(({ placement }) => placement.source_post_id),
    changed.map(({ placement }) => placement.source_client_id), changed.map(({ blockKey }) => blockKey)]);
  const valid = new Set(sources.rows.map(({ placement_id }) => placement_id));
  if (changed.some(({ placement }) => !valid.has(placement.placement_id))) throw new InvalidSettingsError('The widget content source is missing or unavailable.');
}
