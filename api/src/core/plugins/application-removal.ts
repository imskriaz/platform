import { randomUUID } from 'node:crypto';
import { validExtensionKey } from '@platform/extensions';
import { withTransaction } from '../../database/pool.ts';
import type { PoolClient } from 'pg';
import type { AdminRequestContext } from '../admin-control/types.ts';
import { TaskRepository } from '../tasks/repository.ts';
import { taskResourceConfiguration, taskWorkerConfiguration } from '../tasks/configuration.ts';
import type { BackgroundTask, TaskHandlerDefinition } from '../tasks/types.ts';
import type { PluginTransactionRunner } from './types.ts';
import { PluginApplicationConflictError, PluginApplicationUnavailableError, PluginApplicationForbiddenError } from './application-settings.ts';
import { stopMarketplacePlugin } from './registry.ts';

export type PluginApplicationRemoval = Readonly<{ plugin_key: string; status: 'removing' | 'removed'; task_id: string | null }>;
type RemovalRow = { removal_requested_at: Date | null; removed_at: Date | null; removal_task_id: string | null };
const CLEANUP_BATCH = 100;

export class PluginApplicationRemovalService {
  readonly #runTransaction: PluginTransactionRunner;
  readonly #stop: (key: string) => Promise<void>;
  constructor(runTransaction: PluginTransactionRunner = withTransaction, stop: (key: string) => Promise<void> = stopMarketplacePlugin) {
    this.#runTransaction = runTransaction;
    this.#stop = stop;
  }
  async request(context: AdminRequestContext, key: string): Promise<PluginApplicationRemoval> {
    if (!context.actor.platformAdmin) throw new PluginApplicationForbiddenError();
    if (!validExtensionKey(key)) throw new PluginApplicationUnavailableError();
    const result = await this.#runTransaction({ userId: context.actor.userId, platformAdmin: true, taskProducer: true }, async (client) => {
      await removalLock(client, key);
      const row = (await client.query<RemovalRow>(`
        SELECT removal_requested_at, removed_at, removal_task_id::TEXT
        FROM plugin_installations WHERE plugin_key = $1 FOR UPDATE`, [key])).rows[0];
      if (!row) throw new PluginApplicationUnavailableError();
      if (row.removed_at) return { plugin_key: key, status: 'removed' as const, task_id: row.removal_task_id };
      const application = await client.query<{ manifest: unknown }>(`SELECT manifest FROM plugin_installation_releases
        WHERE plugin_key = $1 AND state IN ('active', 'staged', 'quarantined') ORDER BY id DESC LIMIT 1`, [key]);
      if (!row.removal_requested_at && (!application.rows[0]?.manifest || typeof application.rows[0].manifest !== 'object'
        || !Object.hasOwn(application.rows[0].manifest, 'serverEntry'))) throw new PluginApplicationUnavailableError();
      const dependencies = await client.query(`
        SELECT 1 FROM plugin_installation_releases candidate
        JOIN plugin_installations installation USING (plugin_key)
        WHERE candidate.plugin_key <> $1 AND candidate.state IN ('active', 'staged')
          AND installation.removal_requested_at IS NULL
          AND candidate.manifest->'dependencies' @> $2::JSONB LIMIT 1`, [key, JSON.stringify([{ key }])]);
      if (dependencies.rows.length) throw new PluginApplicationConflictError();
      if (row.removal_requested_at && row.removal_task_id) {
        const task = await client.query<{ status: string }>('SELECT status FROM background_tasks WHERE id = $1::BIGINT', [row.removal_task_id]);
        if (['pending', 'running'].includes(task.rows[0]?.status ?? '')) return { plugin_key: key, status: 'removing' as const, task_id: row.removal_task_id };
      }
      const tasks = new TaskRepository(taskResourceConfiguration(), { write: (_context, operation) => operation(client) });
      const taskId = await tasks.enqueue({ taskType: 'plugins.remove', queueKey: taskWorkerConfiguration(process.env).queueKey, payload: { pluginKey: key },
        maxAttempts: 20, deduplicationKey: `plugins.remove:${key}:${randomUUID()}` });
      if (!taskId) throw new Error('The removal task could not be recorded.');
      await client.query(`UPDATE plugin_installations SET removal_requested_at = COALESCE(removal_requested_at, NOW()),
        removal_task_id = $2::BIGINT, auto_update = false WHERE plugin_key = $1`, [key, taskId]);
      return { plugin_key: key, status: 'removing' as const, task_id: taskId };
    }).catch((error: unknown) => {
      if (error && typeof error === 'object' && 'constraint' in error && error.constraint === 'plugin_contribution_references') throw new PluginApplicationConflictError();
      throw error;
    });
    // The committed tombstone blocks requests even if process shutdown fails;
    // the durable task repeats shutdown and cleanup after process restart.
    await this.#stop(key).catch(() => undefined);
    return Object.freeze(result);
  }
  task(): TaskHandlerDefinition {
    return { taskType: 'plugins.remove', handle: (task, signal) => this.#cleanup(task, signal) };
  }
  async #cleanup(task: BackgroundTask, signal: AbortSignal): Promise<void> {
    const key = task.payload.pluginKey;
    if (typeof key !== 'string' || !validExtensionKey(key)) throw new TypeError('The removal task payload is invalid.');
    await this.#stop(key);
    for (let batch = 0; batch < 100; batch += 1) {
      if (signal.aborted) throw signal.reason;
      const complete = await this.#runTransaction({ platformAdmin: true, taskWorker: true }, async (client) => {
        await removalLock(client, key);
        const row = (await client.query<RemovalRow>(`SELECT removal_requested_at, removed_at, removal_task_id::TEXT
          FROM plugin_installations WHERE plugin_key = $1 FOR UPDATE`, [key])).rows[0];
        if (!row || row.removed_at || !row.removal_requested_at || row.removal_task_id !== task.id) return true;
        const pending = await client.query(`WITH doomed AS (
          SELECT id FROM background_tasks WHERE status = 'pending' AND (
            (task_type = 'plugins.dispatch' AND payload->>'pluginKey' = $1)
            OR (task_type = 'channels.connect' AND plugin_owner_key = $1))
          ORDER BY id LIMIT $2 FOR UPDATE
        ) UPDATE background_tasks job SET status = 'failed', last_error_code = 'plugin_removed'
          FROM doomed WHERE job.id = doomed.id RETURNING job.id`, [key, CLEANUP_BATCH]);
        const settings = await client.query(`WITH doomed AS (
          SELECT id FROM setting WHERE setting_key LIKE $1 ORDER BY id LIMIT $2 FOR UPDATE
        ) DELETE FROM setting USING doomed WHERE setting.id = doomed.id RETURNING setting.id`, [`plugin.${key}.setting.%`, CLEANUP_BATCH]);
        const activation = await client.query(`WITH doomed AS (
          SELECT id FROM plugins WHERE plugin_key = $1 ORDER BY id LIMIT $2 FOR UPDATE
        ) DELETE FROM plugins USING doomed WHERE plugins.id = doomed.id RETURNING plugins.id`, [key, CLEANUP_BATCH]);
        const widgets = await client.query(`WITH doomed AS (
          SELECT network_id, site_id, placement_id FROM site_widget_placement
          WHERE starts_with(widget_key, $1) ORDER BY network_id, site_id, placement_id LIMIT $2 FOR UPDATE
        ) DELETE FROM site_widget_placement placement USING doomed
          WHERE placement.network_id = doomed.network_id AND placement.site_id = doomed.site_id
            AND placement.placement_id = doomed.placement_id RETURNING placement.placement_id`, [`${key}.`, CLEANUP_BATCH]);
        const storage = await client.query<{ complete: boolean }>('SELECT plugin_schema_cleanup($1, $2) AS complete', [key, CLEANUP_BATCH]);
        if (storage.rows[0]?.complete !== true || pending.rowCount === CLEANUP_BATCH || settings.rowCount === CLEANUP_BATCH || activation.rowCount === CLEANUP_BATCH || widgets.rowCount === CLEANUP_BATCH) return false;
        signal.throwIfAborted();
        await client.query(`UPDATE plugin_installation_releases
          SET state = 'retired', retired_at = NOW(), quarantined_at = NULL, diagnostic_code = NULL
          WHERE plugin_key = $1 AND state IN ('active', 'staged')`, [key]);
        await client.query('UPDATE plugin_installations SET removed_at = NOW() WHERE plugin_key = $1', [key]);
        return true;
      });
      if (complete) return;
    }
    // Persisted deletions are resumable. The existing queue retries and fences
    // this task; no in-memory cursor or second cleanup authority is introduced.
    throw new Error('Plugin removal cleanup requires another bounded attempt.');
  }
}

async function removalLock(client: PoolClient, key: string) {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', ['plugin-reconciliation']);
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`plugin-installation:${key}`]);
}
