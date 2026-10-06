import { promises as fs } from 'node:fs';
import path from 'node:path';
import { withTransaction } from '../../database/pool.ts';
import { taskWorkerConfiguration } from '../tasks/configuration.ts';
import type { TaskHandlerDefinition } from '../tasks/types.ts';
import type { TaskSchedule } from '../tasks/worker.ts';
import { AssetContentUnavailableError, CANONICAL_ASSET_OBJECT_KEY, FileAssetObjectStore } from './assets.ts';
import type { TransactionRunner } from './types.ts';

export type AssetRecoveryConfiguration = Readonly<{ batchSize: number; scanEntries: number; staleMs: number; intervalMs: number }>;

export function assetRecoveryConfiguration(environment: NodeJS.ProcessEnv = process.env): AssetRecoveryConfiguration {
  const integer = (key: string, fallback: number, minimum: number, maximum: number) => {
    const value = environment[key] === undefined || environment[key] === '' ? fallback : Number(environment[key]);
    if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw new Error(`${key} is outside its resource bounds.`);
    return value;
  };
  return Object.freeze({
    batchSize: integer('ASSET_RECOVERY_BATCH_SIZE', 100, 1, 1_000),
    scanEntries: integer('ASSET_RECOVERY_SCAN_ENTRIES', 1_000, 1, 10_000),
    staleMs: integer('ASSET_RECOVERY_STALE_MS', 60 * 60_000, 10 * 60_000, 7 * 24 * 60 * 60_000),
    intervalMs: integer('ASSET_RECOVERY_INTERVAL_MS', 60_000, 1_000, 60 * 60_000),
  });
}

type RecoveryRow = { id: string; object_key: string; storage_state: 'staged' | 'ready'; status: 'active' | 'deleted';
  size_bytes: string; checksum_sha256: string; purge_started_at: Date | null };
type ScanEntry = { key: string; regular: boolean };

/** Recovery uses assets.storage_state/purge_started_at; file names are never another metadata authority. */
export class AssetStorageRecovery {
  readonly store: FileAssetObjectStore;
  readonly root: string;
  readonly configuration: AssetRecoveryConfiguration;
  readonly transaction: TransactionRunner;
  #scanner: AsyncGenerator<ScanEntry> | undefined;
  #busy = false;

  constructor(root: string, configuration = assetRecoveryConfiguration(), transaction: TransactionRunner = withTransaction) {
    if (!root) throw new Error('ASSET_STORAGE_ROOT is required.');
    if (!Number.isSafeInteger(configuration.batchSize) || configuration.batchSize < 1 || configuration.batchSize > 1_000
      || !Number.isSafeInteger(configuration.scanEntries) || configuration.scanEntries < 1 || configuration.scanEntries > 10_000
      || !Number.isSafeInteger(configuration.staleMs) || configuration.staleMs < 10 * 60_000 || configuration.staleMs > 7 * 24 * 60 * 60_000
      || !Number.isSafeInteger(configuration.intervalMs) || configuration.intervalMs < 1_000 || configuration.intervalMs > 60 * 60_000) throw new Error('Invalid asset recovery resource limits.');
    this.root = path.resolve(root);
    this.store = new FileAssetObjectStore(this.root);
    this.configuration = Object.freeze({ ...configuration });
    this.transaction = transaction;
  }

  async run(signal: AbortSignal, now = new Date()): Promise<{ finalized: number; purged: number; orphans: number; deferred: number }> {
    if (this.#busy) throw new Error('Asset recovery is already running.');
    this.#busy = true;
    const counts = { finalized: 0, purged: 0, orphans: 0, deferred: 0 };
    const cutoff = new Date(now.getTime() - this.configuration.staleMs);
    try {
      signal.throwIfAborted();
      const candidates = await this.transaction({ platformAdmin: true }, async (client) => {
        const result = await client.query<{ id: string }>(`SELECT id::text FROM assets
          WHERE (storage_state='staged' AND updated_at <= $1) OR purge_started_at IS NOT NULL
          ORDER BY updated_at, id LIMIT $2`, [cutoff, this.configuration.batchSize]);
        return result.rows;
      });
      for (const candidate of candidates) {
        signal.throwIfAborted();
        try { await this.transaction({ platformAdmin: true }, async (client) => {
          const claimed = await client.query<RecoveryRow>(`SELECT id::text, object_key, storage_state, status,
            size_bytes::text, checksum_sha256, purge_started_at FROM assets
            WHERE id=$1::bigint AND ((storage_state='staged' AND updated_at <= $2) OR purge_started_at IS NOT NULL)
            FOR UPDATE SKIP LOCKED`, [candidate.id, cutoff]);
          const row = claimed.rows[0];
          if (!row) return;
          if (row.storage_state === 'staged' && row.purge_started_at === null) {
            const valid = await this.store.verify(row.object_key, Number(row.size_bytes), row.checksum_sha256);
            signal.throwIfAborted();
            if (valid && row.status === 'active') {
              await client.query("UPDATE assets SET storage_state='ready' WHERE id=$1::bigint", [row.id]);
              counts.finalized += 1;
              return;
            }
            // Commit purge intent separately before removing an object. A
            // failure or cancellation cannot make an object restorable again.
            await client.query("UPDATE assets SET status='deleted', purge_started_at=NOW() WHERE id=$1::bigint", [row.id]);
            return;
          }
          if (row.status !== 'deleted' || row.purge_started_at === null) return;
          await this.store.remove(row.object_key);
          signal.throwIfAborted();
          await client.query("DELETE FROM assets WHERE id=$1::bigint AND status='deleted' AND purge_started_at IS NOT NULL", [row.id]);
          counts.purged += 1;
        }); } catch (error) {
          if (signal.aborted || !isStorageFailure(error)) throw error;
          counts.deferred += 1;
        }
      }
      this.#scanner ??= walkStorage(this.root);
      for (let index = 0; index < this.configuration.scanEntries; index += 1) {
        signal.throwIfAborted();
        const entry = await this.#scanner.next();
        if (entry.done) { this.#scanner = undefined; break; }
        if (!entry.value.regular) continue;
        const key = entry.value.key;
        const canonicalKey = key.replace(/\.upload-[0-9a-f-]{36}$/u, '');
        if (!CANONICAL_ASSET_OBJECT_KEY.test(canonicalKey)) continue;
        try {
        const info = await fs.lstat(path.join(this.root, ...key.split('/'))).catch((error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT') return undefined;
          throw error;
        });
        if (!info || !info.isFile() || info.mtimeMs > cutoff.getTime()) continue;
        await this.transaction({ platformAdmin: true }, async (client) => {
          // Publication always reserves metadata first. Check the canonical
          // object and any temporary upload against the same durable intent.
          const attached = await client.query<{ storage_state: string }>('SELECT storage_state FROM assets WHERE object_key=$1 LIMIT 1', [canonicalKey]);
          if (attached.rowCount !== 0 && (key === canonicalKey || attached.rows[0]?.storage_state !== 'ready')) return;
          signal.throwIfAborted();
          await this.store.remove(key);
          counts.orphans += 1;
        });
        } catch (error) {
          if (signal.aborted || !isStorageFailure(error)) throw error;
          counts.deferred += 1;
        }
      }
      return counts;
    } catch (error) {
      await this.close();
      throw error;
    } finally { this.#busy = false; }
  }

  async close(): Promise<void> {
    const scanner = this.#scanner;
    this.#scanner = undefined;
    await scanner?.return(undefined);
  }
}

export function isStorageFailure(error: unknown): boolean {
  if (error instanceof Error && error.name === 'TimeoutError') return true;
  if (error instanceof AssetContentUnavailableError) return true;
  return Boolean(error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    && ['EACCES', 'EPERM', 'EIO', 'ENOSPC', 'EMFILE', 'ENFILE', 'EROFS', 'ENOTDIR', 'EISDIR', 'asset_operation_timeout'].includes(error.code));
}

// At most five open directories are retained between bounded scan pages. Each
// enumeration yields, including directories, so broad/empty trees are bounded.
export async function* walkStorage(root: string, relative = '', depth = 0): AsyncGenerator<ScanEntry> {
  let directory: Awaited<ReturnType<typeof fs.opendir>>;
  try { directory = await fs.opendir(path.join(root, relative)); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
  for await (const entry of directory) {
    const key = relative ? `${relative}/${entry.name}` : entry.name;
    yield { key, regular: entry.isFile() && !entry.isSymbolicLink() };
    if (entry.isDirectory() && !entry.isSymbolicLink() && depth < 4) yield* walkStorage(root, key, depth + 1);
  }
}

export function assetStorageRecoveryTask(environment: NodeJS.ProcessEnv = process.env, transaction: TransactionRunner = withTransaction): {
  definition: TaskHandlerDefinition; schedule: TaskSchedule; recovery: AssetStorageRecovery;
} {
  if (!environment.ASSET_STORAGE_ROOT) throw new Error('ASSET_STORAGE_ROOT is required.');
  const configuration = assetRecoveryConfiguration(environment);
  const recovery = new AssetStorageRecovery(environment.ASSET_STORAGE_ROOT, configuration, transaction);
  return {
    definition: { taskType: 'assets.recover', handle: async (_task, signal) => {
      const result = await recovery.run(signal);
      if (result.deferred > 0) throw Object.assign(new Error('Asset storage recovery deferred unavailable objects.'), { code: 'asset_recovery_deferred' });
    } },
    schedule: { key: 'assets.recovery', taskType: 'assets.recover', queueKey: taskWorkerConfiguration(environment).queueKey, intervalMs: configuration.intervalMs, maxAttempts: 5 },
    recovery,
  };
}
