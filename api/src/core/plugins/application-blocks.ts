import type { BlockTypeDefinition } from '@platform/api-client';
import type { PoolClient } from 'pg';
import { createFieldDefinition, createFieldGroupDefinition } from '@platform/field';
import { MAX_EXTENSION_RUNTIME_RELEASES, type PluginBlock } from '@platform/extensions';
import type { BlockCatalog, ScopedBlockCatalog } from '../blocks/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { PluginManifest, PluginTransactionRunner } from './types.ts';
import type { PluginActivationRepository } from './activation.ts';
import { withTransaction } from '../../database/pool.ts';
import { lockActiveSite } from '../tenancy/active-site-lock.ts';

export function pluginBlockDefinition(manifest: PluginManifest, block: PluginBlock): BlockTypeDefinition {
  const fields = [...block.fields]; Object.freeze(fields);
  return Object.freeze({ key: block.key, owner: manifest.key, label: block.label, category: block.category, icon: block.icon,
    supports: [...block.supports], render_type: 'component',
    editor_schema: { groups: [createFieldGroupDefinition({ key: 'content', label: block.category,
      fields: block.fields.map((field, sort_order) => createFieldDefinition({ key: field.key, label: field.label, sort_order,
        field_type: field.kind === 'integer' ? 'number' : field.kind === 'boolean' ? 'toggle' : 'textarea',
        value_kind: field.kind === 'integer' ? 'integer' : field.kind === 'boolean' ? 'boolean' : 'text',
        default: { type: 'custom', value: block.defaults[field.key] } })) })] },
    // This internal catalog marker is replaced with the active installation
    // generation before any scoped descriptor leaves the host.
    presentation: Object.freeze({ sdk_version: 1, text_domain: manifest.translation!.textDomain, generation: manifest.version,
      fields, defaults: Object.freeze({ ...block.defaults }), templates: Object.freeze({ ...block.templates }), entry: block.entry,
      ...(block.shortcode ? { shortcode_tag: block.key } : {}),
      widgets: block.widgets.map(({ key, label, sidebarId }) => ({ key, label, sidebar_id: sidebarId })) }),
  });
}

/** One pinned activation/generation snapshot for descriptors and block writes.
 * Inherited Site activation and the canonical installation lock order apply to
 * all owners; downloaded code receives neither this client nor SQL. */
export class InstalledPluginBlockCatalog implements ScopedBlockCatalog {
  readonly catalog: BlockCatalog;
  readonly manifests: readonly PluginManifest[];
  readonly activation: PluginActivationRepository;
  readonly runTransaction: PluginTransactionRunner;
  constructor(catalog: BlockCatalog, manifests: readonly PluginManifest[], activation: PluginActivationRepository,
    runTransaction: PluginTransactionRunner = withTransaction) {
    if (manifests.length > MAX_EXTENSION_RUNTIME_RELEASES || new Set(manifests.map(({ key }) => key)).size !== manifests.length) throw new TypeError('The installed block catalog is invalid.');
    this.catalog = catalog; this.manifests = Object.freeze(manifests.filter(({ blocks }) => blocks !== undefined).sort((left, right) => left.key.localeCompare(right.key)));
    this.activation = activation; this.runTransaction = runTransaction;
  }
  async withCatalog<T>(tenant: Pick<TenantContext, 'network_id' | 'site_id'>, operation: (catalog: BlockCatalog, client?: PoolClient) => Promise<T>,
    options: Readonly<{ client?: PoolClient; siteLock?: 'share' | 'none' }> = {}): Promise<T> {
    if (!this.manifests.length) return operation(this.catalog, options.client);
    if (!tenant.network_id || !tenant.site_id) return operation(this.#effective(new Map()), options.client);
    const run = async (client: PoolClient) => {
      await client.query(`SELECT pg_advisory_xact_lock_shared(hashtextextended(installation_key, 0))
        FROM unnest($1::TEXT[]) WITH ORDINALITY AS locks(installation_key, position) ORDER BY position`,
      [this.manifests.map(({ key }) => `plugin-installation:${key}`)]);
      const enabled = new Set(await this.activation.enabledKeys({ scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id }, client));
      const active = options.siteLock === 'none' ? (await client.query(`SELECT 1 FROM sites site JOIN networks network ON network.id = site.network_id
        WHERE site.id = $1::BIGINT AND site.network_id = $2::BIGINT AND site.status IN ('public', 'private')
          AND network.status = 'active'`, [tenant.site_id, tenant.network_id])).rowCount === 1 : await lockActiveSite(client, tenant);
      if (!active) return operation(this.#effective(new Map()), client);
      const generations = await client.query<{ plugin_key: string; generation: string | null }>(`
        SELECT plugin_key, plugin_application_generation(plugin_key, version) AS generation
        FROM unnest($1::TEXT[], $2::TEXT[]) AS identities(plugin_key, version) LIMIT $3`,
      [this.manifests.map(({ key }) => key), this.manifests.map(({ version }) => version), MAX_EXTENSION_RUNTIME_RELEASES]);
      const live = new Map(generations.rows.flatMap(({ plugin_key, generation }) => generation && enabled.has(plugin_key) ? [[plugin_key, generation] as const] : []));
      return operation(this.#effective(live), client);
    };
    return options.client ? run(options.client) : this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, run);
  }
  #effective(generations: ReadonlyMap<string, string>): BlockCatalog {
    const installed = new Set(this.manifests.map(({ key }) => key));
    const types = this.catalog.types().flatMap((definition) => {
      if (!installed.has(definition.owner)) return [definition];
      const generation = generations.get(definition.owner);
      return generation && definition.presentation ? [Object.freeze({ ...definition, presentation: Object.freeze({ ...definition.presentation, generation }) })] : [];
    });
    const byKey = new Map(types.map((definition) => [definition.key, definition]));
    return Object.freeze({ types: () => Object.freeze(types), get: (key: string) => byKey.get(key) });
  }
}
