import { compareExtensionVersions, type ExtensionIdentity } from '@platform/extensions';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import type { PluginTransactionRunner } from './types.ts';
import { PluginLifecycleError, PluginLifecycleRegistry } from './lifecycle.ts';

const MAX_COMPILED_PLUGINS = 100;

type InstalledRow = Readonly<{ plugin_key: string; installed_version: string }>;
type MigrationRow = Readonly<{ migration_id: string; migration_order: number }>;

export type PluginLifecycleLedger = Readonly<{
  reconcile(manifests: readonly ExtensionIdentity[], lifecycle: PluginLifecycleRegistry): Promise<void>;
  uninstall(manifest: ExtensionIdentity, lifecycle: PluginLifecycleRegistry): Promise<void>;
}>;

/**
 * Global release-level ledger for trusted compiled Plugins. A PostgreSQL
 * advisory lock serializes application processes; the forced-RLS tables are
 * accessible only through the platform-admin transaction context.
 */
export class PostgreSQLPluginLifecycleLedger implements PluginLifecycleLedger {
  readonly #runTransaction: PluginTransactionRunner;

  constructor(runTransaction: PluginTransactionRunner = withTransaction) {
    this.#runTransaction = runTransaction;
  }

  async reconcile(manifests: readonly ExtensionIdentity[], lifecycle: PluginLifecycleRegistry): Promise<void> {
    if (manifests.length > MAX_COMPILED_PLUGINS) throw new Error(`The compiled Plugin ledger supports at most ${MAX_COMPILED_PLUGINS} Plugins.`);
    const ordered = dependencyOrder(manifests);
    await this.#runTransaction({ platformAdmin: true }, async (client) => {
      await lifecycleLock(client);
      const installed = await client.query<InstalledRow>(`
        SELECT plugin_key, installed_version
        FROM compiled_plugin_lifecycle
        ORDER BY plugin_key
        LIMIT $1
        FOR UPDATE`, [MAX_COMPILED_PLUGINS + 1]);
      if (installed.rows.length > MAX_COMPILED_PLUGINS) throw new Error(`The compiled Plugin ledger exceeds ${MAX_COMPILED_PLUGINS} Plugins.`);
      const manifestsByKey = new Map(ordered.map((manifest) => [manifest.key, manifest]));
      const removed = installed.rows.find(({ plugin_key }) => !manifestsByKey.has(plugin_key));
      if (removed) {
        throw new PluginLifecycleError('uninstall_required');
      }
      const installedByKey = new Map(installed.rows.map((row) => [row.plugin_key, row]));
      for (const manifest of ordered) {
        await reconcileOne(client, manifest, installedByKey.get(manifest.key), lifecycle);
      }
    });
  }

  async uninstall(manifest: ExtensionIdentity, lifecycle: PluginLifecycleRegistry): Promise<void> {
    await this.#runTransaction({ platformAdmin: true }, async (client) => {
      await lifecycleLock(client);
      const installed = await client.query<InstalledRow>(`
        SELECT plugin_key, installed_version
        FROM compiled_plugin_lifecycle
        WHERE plugin_key = $1
        FOR UPDATE`, [manifest.key]);
      const current = installed.rows[0];
      if (!current) return;
      if (manifest.version !== current.installed_version) {
        throw new PluginLifecycleError('migration_ledger_conflict');
      }
      await lifecycle.run('uninstall', manifest.key, current.installed_version);
      const removed = await client.query(
        'DELETE FROM compiled_plugin_lifecycle WHERE plugin_key = $1 AND installed_version = $2',
        [manifest.key, current.installed_version],
      );
      if (removed.rowCount !== 1) throw new PluginLifecycleError('migration_ledger_conflict');
    });
  }
}

async function reconcileOne(
  client: PoolClient,
  manifest: ExtensionIdentity,
  installed: InstalledRow | undefined,
  lifecycle: PluginLifecycleRegistry,
): Promise<void> {
  if (!installed) {
    const inserted = await client.query(`
      INSERT INTO compiled_plugin_lifecycle (plugin_key, installed_version)
      VALUES ($1, $2)
      ON CONFLICT (plugin_key) DO NOTHING`, [manifest.key, manifest.version]);
    if (inserted.rowCount !== 1) throw new PluginLifecycleError('migration_ledger_conflict');
    await lifecycle.run('install', manifest.key, manifest.version, {
      appliedMigrationIds: [],
      migrationApplied: async (id, order) => {
        const recorded = await client.query(`
          INSERT INTO compiled_plugin_migrations (plugin_key, migration_id, migration_order, applied_for_version)
          VALUES ($1, $2, $3, $4)`, [manifest.key, id, order, manifest.version]);
        if (recorded.rowCount !== 1) throw new PluginLifecycleError('migration_ledger_conflict');
      },
    });
    return;
  }

  const comparison = compareExtensionVersions(manifest.version, installed.installed_version);
  if (comparison < 0) throw new PluginLifecycleError('downgrade_not_supported');
  const migrations = await client.query<MigrationRow>(`
    SELECT migration_id, migration_order
    FROM compiled_plugin_migrations
    WHERE plugin_key = $1
    ORDER BY migration_order
    FOR UPDATE`, [manifest.key]);
  const appliedIds = migrations.rows.map(({ migration_id }) => migration_id);
  if (migrations.rows.some((row, index) => row.migration_order !== index
    || lifecycle.migrationIds(manifest.key)[index] !== row.migration_id)) {
    throw new PluginLifecycleError('migration_ledger_conflict');
  }
  if (comparison === 0) {
    if (appliedIds.length !== lifecycle.migrationIds(manifest.key).length) {
      throw new PluginLifecycleError('migration_ledger_conflict');
    }
    return;
  }

  await lifecycle.run('upgrade', manifest.key, manifest.version, {
    previousVersion: installed.installed_version,
    appliedMigrationIds: appliedIds,
    migrationApplied: async (id, order) => {
      const inserted = await client.query(`
        INSERT INTO compiled_plugin_migrations (plugin_key, migration_id, migration_order, applied_for_version)
        VALUES ($1, $2, $3, $4)`, [manifest.key, id, order, manifest.version]);
      if (inserted.rowCount !== 1) throw new PluginLifecycleError('migration_ledger_conflict');
    },
  });
  const updated = await client.query(`
    UPDATE compiled_plugin_lifecycle
    SET installed_version = $2, updated_at = NOW()
    WHERE plugin_key = $1 AND installed_version = $3`,
  [manifest.key, manifest.version, installed.installed_version]);
  if (updated.rowCount !== 1) throw new PluginLifecycleError('migration_ledger_conflict');
}

function dependencyOrder(manifests: readonly ExtensionIdentity[]): readonly ExtensionIdentity[] {
  const byKey = new Map(manifests.map((manifest) => [manifest.key, manifest]));
  if (byKey.size !== manifests.length) throw new Error('Compiled Plugin keys must be unique.');
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const ordered: ExtensionIdentity[] = [];
  const visit = (manifest: ExtensionIdentity): void => {
    if (visiting.has(manifest.key)) throw new Error(`Compiled Plugin dependency cycle includes ${manifest.key}.`);
    if (visited.has(manifest.key)) return;
    visiting.add(manifest.key);
    for (const dependency of manifest.dependencies) {
      const target = byKey.get(dependency.key);
      if (target) {
        if (target.version !== dependency.version) throw new Error(`Compiled Plugin ${manifest.key} requires unavailable dependency ${dependency.key}.`);
        visit(target);
      }
    }
    visiting.delete(manifest.key);
    visited.add(manifest.key);
    ordered.push(manifest);
  };
  for (const manifest of manifests) visit(manifest);
  return Object.freeze(ordered);
}

function lifecycleLock(client: PoolClient): Promise<unknown> {
  return client.query("SELECT pg_advisory_xact_lock(hashtextextended('compiled-plugin-lifecycle', 0))");
}
