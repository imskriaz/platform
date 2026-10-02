import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { AdminScope } from '../admin-control/types.ts';
import { resolveEffectiveLifecycle } from '../scoped-lifecycle/resolve.ts';
import type { PluginLifecycleRow, PluginManifest, PluginTransactionRunner } from './types.ts';

export type PluginActivationRepository = {
  enabled(
    scope: AdminScope,
    manifest: PluginManifest,
    client?: PoolClient,
  ): Promise<boolean>;
  enabledKeys(scope: AdminScope, client?: PoolClient): Promise<readonly string[]>;
};

export class PostgreSQLPluginActivationRepository implements PluginActivationRepository {
  readonly #manifests: ReadonlyMap<string, PluginManifest>;
  readonly #runTransaction: PluginTransactionRunner;

  constructor(manifests: readonly PluginManifest[], runTransaction: PluginTransactionRunner = withTransaction) {
    this.#manifests = new Map(manifests.map((manifest) => [manifest.key, manifest]));
    this.#runTransaction = runTransaction;
  }

  async enabled(
    scope: AdminScope,
    manifest: PluginManifest,
    client?: PoolClient,
  ): Promise<boolean> {
    if (client) return readEffectiveState(client, scope, manifest, this.#manifests, true);
    return this.#runTransaction(transactionContext(scope), (transactionClient) =>
      readEffectiveState(transactionClient, scope, manifest, this.#manifests, false));
  }

  enabledKeys(scope: AdminScope, client?: PoolClient): Promise<readonly string[]> {
    const pinned = client !== undefined;
    const operation = async (client: PoolClient) => {
      if (pinned) await lockActivationHierarchy(client, scope);
      const manifests = [...this.#manifests.values()];
      const rows = await readActivationRows(client, scope, manifests.map(({ key }) => key));
      return Object.freeze(manifests
        .filter((manifest) => resolveEffectiveLifecycle(scope, rows, manifest, this.#manifests).state === 'enabled')
        .map(({ key }) => key)
        .sort());
    };
    return client ? operation(client) : this.#runTransaction(transactionContext(scope), operation);
  }
}

async function readEffectiveState(
  client: PoolClient,
  scope: AdminScope,
  manifest: PluginManifest,
  manifests: ReadonlyMap<string, PluginManifest>,
  lockRows: boolean,
): Promise<boolean> {
  if (lockRows) await lockActivationHierarchy(client, scope);
  const pluginKeys = dependencyClosure(manifest, manifests);
  const rows = await readActivationRows(client, scope, pluginKeys);
  return resolveEffectiveLifecycle(
    scope,
    rows,
    manifest,
    manifests,
  ).state === 'enabled';
}

async function readActivationRows(client: PoolClient, scope: AdminScope, pluginKeys: readonly string[]): Promise<PluginLifecycleRow[]> {
  if (pluginKeys.length === 0) return [];
  const result = await client.query<{
    network_id: string | null; site_id: string | null; network_depth: number | null;
    plugin_key: string; status: string;
  }>(`
    WITH ancestors AS (
      SELECT network_id, depth FROM network_ancestor_chain($1::BIGINT)
      WHERE $1::BIGINT IS NOT NULL
    )
    SELECT plugin.network_id::TEXT, plugin.site_id::TEXT,
           ancestor.depth AS network_depth, plugin.plugin_key,
           plugin.status
    FROM plugins AS plugin
    LEFT JOIN ancestors AS ancestor ON ancestor.network_id=plugin.network_id
    WHERE plugin.plugin_key = ANY($3::TEXT[])
      AND (
        (plugin.network_id IS NULL AND plugin.site_id IS NULL)
        OR ($1::BIGINT IS NOT NULL AND ancestor.network_id IS NOT NULL AND plugin.site_id IS NULL)
        OR ($2::BIGINT IS NOT NULL AND plugin.network_id=$1::BIGINT AND plugin.site_id=$2::BIGINT)
      )
    ORDER BY plugin.plugin_key, ancestor.depth NULLS FIRST, plugin.site_id NULLS FIRST
  `, [scope.networkId ?? null, scope.siteId ?? null, pluginKeys]);
  return result.rows.flatMap(toLifecycleRow);
}

async function lockActivationHierarchy(client: PoolClient, scope: AdminScope): Promise<void> {
  await sharedAdvisoryLock(client, 'plugins:platform');
  if (scope.scopeType === 'platform') return;
  const ancestors = await client.query<{ network_id: string }>(`
    SELECT network_id::TEXT
    FROM network_ancestor_chain($1::BIGINT)
    ORDER BY depth
  `, [scope.networkId]);
  for (const ancestor of ancestors.rows) {
    await sharedAdvisoryLock(client, `plugins:network:${ancestor.network_id}`);
  }
  if (scope.scopeType === 'site') {
    await sharedAdvisoryLock(client, `plugins:site:${scope.networkId}:${scope.siteId}`);
  }
}

async function sharedAdvisoryLock(client: PoolClient, key: string): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock_shared(hashtextextended($1::TEXT, 0))', [key]);
}

function toLifecycleRow(row: {
  network_id: string | null;
  site_id: string | null;
  network_depth: number | null;
  plugin_key: string;
  status: string;
}): PluginLifecycleRow[] {
  if (row.status !== 'enabled' && row.status !== 'disabled') return [];
  return [{
    networkId: row.network_id,
    siteId: row.site_id,
    ...(row.network_depth === null ? {} : { networkDepth: row.network_depth }),
    key: row.plugin_key,
    status: row.status,
  }];
}

function dependencyClosure(
  manifest: PluginManifest,
  manifests: ReadonlyMap<string, PluginManifest>,
): string[] {
  const keys = new Set<string>();
  const visit = (candidate: PluginManifest): void => {
    if (keys.has(candidate.key)) return;
    keys.add(candidate.key);
    for (const dependency of candidate.dependencies ?? []) {
      const dependencyManifest = manifests.get(dependency.key);
      if (dependencyManifest) visit(dependencyManifest);
    }
  };
  visit(manifest);
  return [...keys].sort();
}

function transactionContext(scope: AdminScope): TransactionContext {
  return { networkId: scope.networkId, siteId: scope.siteId };
}
