import type { PoolClient } from 'pg';
import { MAX_EXTENSION_RUNTIME_RELEASES, validPluginActivationGeneration } from '@platform/extensions';
import type { PluginManifest } from './types.ts';
import type { PluginActivationRepository } from './activation.ts';
import type { AdminScope } from '../admin-control/types.ts';
import { lockActiveSite } from '../tenancy/active-site-lock.ts';
import type { StoredRoleDefinitionRow } from '../admin-control/types.ts';

/** Contribution visibility is admitted inside its caller's trusted transaction.
 * Installation and hierarchy locks remain held through the caller's effect. */
export class InstalledPluginContributions {
  readonly manifests: readonly PluginManifest[];
  readonly activation: PluginActivationRepository;
  readonly #installedDependencies: readonly PluginManifest[];
  readonly #dependenciesByOwner: ReadonlyMap<string, readonly string[]>;
  constructor(manifests: readonly PluginManifest[], activation: PluginActivationRepository) {
    if (manifests.length > MAX_EXTENSION_RUNTIME_RELEASES || new Set(manifests.map(({ key }) => key)).size !== manifests.length) throw new TypeError('The Plugin contribution catalog is invalid.');
    this.manifests = Object.freeze(manifests.filter(({ contributions }) => contributions !== undefined).sort((left, right) => left.key.localeCompare(right.key)));
    const known = new Map(manifests.map((manifest) => [manifest.key, manifest]));
    const installed = new Map<string, PluginManifest>();
    const dependencies = new Map<string, readonly string[]>();
    for (const owner of this.manifests) {
      const visited = new Set<string>(); const required: string[] = [];
      const visit = (manifest: PluginManifest): void => {
        if (visited.has(manifest.key)) return;
        visited.add(manifest.key);
        if (manifest === owner || Object.hasOwn(manifest, 'serverEntry')) { installed.set(manifest.key, manifest); required.push(manifest.key); }
        for (const dependency of manifest.dependencies) {
          const candidate = known.get(dependency.key);
          if (!candidate || candidate.version !== dependency.version) throw new TypeError('The Plugin contribution dependency is unavailable.');
          visit(candidate);
        }
      };
      visit(owner); dependencies.set(owner.key, Object.freeze(required.sort()));
    }
    this.#installedDependencies = Object.freeze([...installed.values()].sort((left, right) => left.key.localeCompare(right.key)));
    this.#dependenciesByOwner = dependencies;
    this.activation = activation;
  }
  async available(scope: AdminScope, client: PoolClient): Promise<ReadonlyMap<string, PluginManifest>> {
    return new Map([...(await this.snapshot(scope, client))].map(([key, release]) => [key, release.manifest]));
  }
  async snapshot(scope: AdminScope, client: PoolClient): Promise<ReadonlyMap<string, Readonly<{ manifest: PluginManifest; generation: string }>>> {
    if (!this.manifests.length || scope.scopeType === 'platform') return new Map();
    if (!scope.networkId || scope.scopeType === 'site' && !scope.siteId) throw new TypeError('The contribution scope is invalid.');
    await client.query(`SELECT pg_advisory_xact_lock_shared(hashtextextended(installation_key, 0))
      FROM unnest($1::TEXT[]) WITH ORDINALITY AS locks(installation_key, position) ORDER BY position`,
    [this.#installedDependencies.map(({ key }) => `plugin-installation:${key}`)]);
    const enabled = new Set(await this.activation.enabledKeys(scope, client));
    const active = scope.scopeType === 'site'
      ? await lockActiveSite(client, { network_id: scope.networkId, site_id: scope.siteId! })
      : (await client.query('SELECT 1 FROM networks WHERE id=$1::BIGINT AND status=\'active\' FOR SHARE', [scope.networkId])).rowCount === 1;
    if (!active) return new Map();
    const rows = (await client.query<{ plugin_key: string; generation: string | null }>(`
      SELECT plugin_key, plugin_application_generation(plugin_key, version) AS generation
      FROM unnest($1::TEXT[], $2::TEXT[]) AS identities(plugin_key, version) LIMIT $3`,
    [this.#installedDependencies.map(({ key }) => key), this.#installedDependencies.map(({ version }) => version), MAX_EXTENSION_RUNTIME_RELEASES])).rows;
    if (rows.length !== this.#installedDependencies.length) throw new Error('Plugin contribution activation metadata is invalid.');
    const requested = new Map(this.#installedDependencies.map((manifest) => [manifest.key, manifest]));
    const seen = new Set<string>(); const result = new Map<string, Readonly<{ manifest: PluginManifest; generation: string }>>();
    for (const row of rows) {
      const manifest = requested.get(row.plugin_key);
      if (!manifest || seen.has(row.plugin_key) || row.generation !== null && !validPluginActivationGeneration(row.generation)) throw new Error('Plugin contribution activation metadata is invalid.');
      seen.add(row.plugin_key);
      if (row.generation !== null && enabled.has(row.plugin_key)) result.set(row.plugin_key, Object.freeze({ manifest, generation: row.generation }));
    }
    return new Map(this.manifests.flatMap((manifest) => {
      const owner = result.get(manifest.key);
      return owner && this.#dependenciesByOwner.get(manifest.key)!.every((key) => result.has(key)) ? [[manifest.key, owner] as const] : [];
    }));
  }
  async roles(scope: AdminScope, client: PoolClient): Promise<readonly StoredRoleDefinitionRow[]> {
    const releases = await this.snapshot(scope, client);
    return Object.freeze([...releases.values()].flatMap(({ manifest, generation }) => manifest.contributions!.roles
      .filter(({ scopes }) => scopes.includes(scope.scopeType as 'network' | 'site'))
      .map((role) => Object.freeze({ scope, roleKey: role.key, state: 'defined' as const, default: false,
        pluginOwner: manifest.key, pluginVersion: manifest.version, pluginGeneration: generation, pluginMaterialized: false,
        textDomain: manifest.translation!.textDomain,
        name: manifest.contributions!.messages[role.name]!, description: role.description ? manifest.contributions!.messages[role.description]! : '' }))));
  }
  roleOwner(key: string): string | undefined {
    return this.manifests.find(({ contributions }) => contributions!.roles.some((role) => role.key === key))?.key;
  }
  async effectiveRoles(scope: AdminScope, client: PoolClient, rows: readonly StoredRoleDefinitionRow[]): Promise<readonly StoredRoleDefinitionRow[]> {
    const declared = new Map((await this.roles(scope, client)).map((role) => [role.roleKey, role]));
    const materialized = new Set<string>();
    const result = rows.flatMap((row) => {
      if (!row.pluginOwner && !this.roleOwner(row.roleKey)) return [row];
      const role = declared.get(row.roleKey);
      if (!role || row.pluginOwner !== role.pluginOwner) return [];
      materialized.add(row.roleKey);
      return [{ ...row, ...role, scope: row.scope, state: row.state, pluginMaterialized: row.pluginMaterialized ?? true }];
    });
    return Object.freeze([...result, ...[...declared.values()].filter((role) => !materialized.has(role.roleKey))]);
  }
}
