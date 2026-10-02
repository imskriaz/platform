import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { SiteWidgetPlacement } from '@platform/api-client';
import type { BlockCatalog } from '../blocks/types.ts';
import { validateWidgetSources } from './application-contributions.ts';
import { pluginBlockDefinition } from './application-blocks.ts';
import { applicationManifest } from './application-test-fixture.mts';
import { InvalidSettingsError } from '../settings/validation.ts';

const definition = pluginBlockDefinition(applicationManifest, applicationManifest.blocks!.definitions[0]!);
const widget = definition.presentation!.widgets[0]!;
const catalog: BlockCatalog = { types: () => [definition], get: (key) => key === definition.key ? definition : undefined };
const placement: SiteWidgetPlacement = { placement_id: '11111111-1111-4111-8111-111111111111', widget_key: widget.key,
  sidebar_id: widget.sidebar_id, position: 0, visible: true, source_post_id: '12', source_client_id: 'callout' };
const tenant = { network_id: '3', site_id: '4' };

test('new and changed sources use one tenant-scoped public Post/block lookup, held until the placement transaction settles', async () => {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const other = { ...placement, placement_id: '22222222-2222-4222-8222-222222222222', source_client_id: 'second', position: 1 };
  const client = { query: async (sql: string, values: unknown[]) => {
    calls.push({ sql, values }); return { rows: [{ placement_id: placement.placement_id }, { placement_id: other.placement_id }] };
  } } as unknown as PoolClient;
  await validateWidgetSources(client, tenant, [], [placement, other], catalog);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0]!.values, ['3', '4', [placement.placement_id, other.placement_id], ['12', '12'], ['callout', 'second'], [definition.key, definition.key]]);
  assert.match(calls[0]!.sql, /effective_published_site_posts\(\$1::BIGINT, \$2::BIGINT\)/u);
  assert.match(calls[0]!.sql, /block\.network_id = source\.network_id/u);
  assert.match(calls[0]!.sql, /ORDER BY source\.id, block\.id\s+FOR SHARE OF source, block/u);
});

test('missing, unpublished, foreign or replaced sources fail closed without accepting a partial batch', async () => {
  const client = { query: async () => ({ rows: [] }) } as unknown as PoolClient;
  await assert.rejects(() => validateWidgetSources(client, tenant, [], [placement], catalog), InvalidSettingsError);
  await assert.rejects(() => validateWidgetSources(client, tenant, [], [placement]), InvalidSettingsError);
  await assert.rejects(() => validateWidgetSources(client, tenant, [], [{ ...placement, source_post_id: null, source_client_id: null }], catalog), InvalidSettingsError);
  const partial = { query: async () => ({ rows: [{ placement_id: placement.placement_id }] }) } as unknown as PoolClient;
  await assert.rejects(() => validateWidgetSources(partial, tenant, [], [placement, { ...placement, placement_id: '22222222-2222-4222-8222-222222222222' }], catalog), InvalidSettingsError);
});

test('unchanged broken locators survive edits, but a copied instance or changed locator must be reauthorized', async () => {
  const client = { query: async () => { throw new Error('No source reads for unchanged placements.'); } } as unknown as PoolClient;
  await validateWidgetSources(client, tenant, [placement], [{ ...placement, sidebar_id: 'new.area', visible: false, position: 3 }]);
  await assert.rejects(() => validateWidgetSources(client, tenant, [placement], [{ ...placement, placement_id: '22222222-2222-4222-8222-222222222222' }]), InvalidSettingsError);
  await assert.rejects(() => validateWidgetSources(client, tenant, [placement], [{ ...placement, source_client_id: 'changed' }]), InvalidSettingsError);
  await assert.rejects(() => validateWidgetSources(client, tenant, [], [{ ...placement, widget_key: 'core.important' }]), InvalidSettingsError);
  await validateWidgetSources(client, tenant, [], [{ ...placement, widget_key: 'core.important', source_post_id: null, source_client_id: null }]);
});

test('database cancellation, lock timeout and storage errors propagate without a second write authority', async () => {
  for (const code of ['57014', '55P03', '53100', '08006']) {
    const error = Object.assign(new Error('database unavailable'), { code });
    const client = { query: async () => { throw error; } } as unknown as PoolClient;
    await assert.rejects(() => validateWidgetSources(client, tenant, [], [placement], catalog), (caught) => caught === error);
  }
});
