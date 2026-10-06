import { promises as fs } from 'node:fs';
import path from 'node:path';
import { withTransaction } from '../../database/pool.ts';
import { assetRecoveryConfiguration, isStorageFailure, walkStorage, type AssetRecoveryConfiguration } from '../../core/admin-assets-network/asset-recovery.ts';
import { assetStorageConfiguration, CANONICAL_ASSET_OBJECT_KEY, FileAssetObjectStore, withTimeout } from '../../core/admin-assets-network/assets.ts';
import type { TransactionRunner } from '../../core/admin-assets-network/types.ts';
import type { TaskHandlerDefinition } from '../../core/tasks/types.ts';
import type { TaskSchedule } from '../../core/tasks/worker.ts';

type AttachmentRow = { id: string; object_key: string; state: string; size_bytes: string; checksum_sha256: string; expires_at: Date };

/** Private storage has the same Core confinement/recovery limits as public assets. */
export class FormAttachmentRecovery {
  readonly root: string;
  readonly store: FileAssetObjectStore;
  readonly configuration: AssetRecoveryConfiguration;
  readonly transaction: TransactionRunner;
  readonly operationTimeoutMs: number;
  #scanner: ReturnType<typeof walkStorage> | undefined;
  #busy = false;
  #pending = new Set<Promise<unknown>>();

  constructor(root: string, configuration = assetRecoveryConfiguration(), transaction: TransactionRunner = withTransaction,
    operationTimeoutMs = assetStorageConfiguration().operationTimeoutMs) {
    if (!root) throw new Error('ASSET_STORAGE_ROOT is required.');
    if (!Number.isSafeInteger(operationTimeoutMs) || operationTimeoutMs < 1 || operationTimeoutMs > 30_000) throw new Error('Invalid attachment operation deadline.');
    // Validate the supplied policy through its existing typed bounds.
    this.configuration = assetRecoveryConfiguration({ ASSET_RECOVERY_BATCH_SIZE: String(configuration.batchSize),
      ASSET_RECOVERY_SCAN_ENTRIES: String(configuration.scanEntries), ASSET_RECOVERY_STALE_MS: String(configuration.staleMs),
      ASSET_RECOVERY_INTERVAL_MS: String(configuration.intervalMs) });
    this.root = path.resolve(root, '.private', 'forms');
    this.store = new FileAssetObjectStore(this.root);
    this.transaction = transaction;
    this.operationTimeoutMs = operationTimeoutMs;
  }

  async run(signal: AbortSignal, now = new Date()): Promise<{ finalized: number; purged: number; deleted: number; orphans: number; deferred: number }> {
    if (this.#busy || this.#pending.size > 0) throw new Error('Attachment recovery is already running.');
    this.#busy = true;
    const counts = { finalized: 0, purged: 0, deleted: 0, orphans: 0, deferred: 0 };
    const cutoff = new Date(now.getTime() - this.configuration.staleMs);
    try {
      signal.throwIfAborted();
      const candidates = await this.transaction({ taskWorker: true, signal }, async (client) => {
        const result = await client.query<{ id: string }>(`SELECT id::text FROM form_attachment
          WHERE state='purging' OR (state IN ('staged','ready','purged') AND expires_at <= $1)
            OR (state='staged' AND updated_at <= $2)
          ORDER BY updated_at, id LIMIT $3`, [now, cutoff, this.configuration.batchSize]);
        return result.rows;
      });
      for (const candidate of candidates) {
        signal.throwIfAborted();
        try { await this.transaction({ taskWorker: true, signal }, async (client) => {
          const selected = await client.query<AttachmentRow>(`SELECT id::text, object_key, state, size_bytes::text, checksum_sha256, expires_at
            FROM form_attachment WHERE id=$1::uuid AND (state='purging'
              OR (state IN ('staged','ready','purged') AND expires_at <= $2)
              OR (state='staged' AND updated_at <= $3)) FOR UPDATE SKIP LOCKED`, [candidate.id, now, cutoff]);
          const row = selected.rows[0];
          if (!row) return;
          if (row.state === 'purged') {
            const deleted = await client.query("DELETE FROM form_attachment WHERE id=$1::uuid AND state='purged' AND expires_at <= NOW()", [row.id]);
            counts.deleted += deleted.rowCount ?? 0;
            return;
          }
          if (row.state === 'staged' && row.expires_at > now) {
            const valid = await this.#storage(this.store.verify(row.object_key, Number(row.size_bytes), row.checksum_sha256,
              AbortSignal.any([signal, AbortSignal.timeout(this.operationTimeoutMs)])));
            signal.throwIfAborted();
            if (valid) {
              await client.query("UPDATE form_attachment SET state='ready' WHERE id=$1::uuid", [row.id]);
              counts.finalized += 1;
              return;
            }
          }
          if (row.state !== 'purging') {
            // Commit irreversible purge intent before touching bytes. Recovery
            // resumes safely after a reboot or an ambiguous commit reply.
            await client.query("UPDATE form_attachment SET state='purging' WHERE id=$1::uuid", [row.id]);
            return;
          }
          await this.#storage(this.store.remove(row.object_key));
          signal.throwIfAborted();
          await client.query("UPDATE form_attachment SET state='purged', file_name=NULL, mime_type=NULL WHERE id=$1::uuid AND state='purging'", [row.id]);
          counts.purged += 1;
        }); } catch (error) {
          if (signal.aborted || !isStorageFailure(error)) throw error;
          counts.deferred += 1;
        }
      }
      this.#scanner ??= walkStorage(this.root);
      for (let index = 0; index < this.configuration.scanEntries; index += 1) {
        signal.throwIfAborted();
        const entry = await this.#storage(this.#scanner.next());
        if (entry.done) { this.#scanner = undefined; break; }
        if (!entry.value.regular) continue;
        const key = entry.value.key;
        const canonical = key.replace(/\.upload-[0-9a-f-]{36}$/u, '');
        if (!CANONICAL_ASSET_OBJECT_KEY.test(canonical)) continue;
        try {
          const info = await this.#storage(fs.lstat(path.join(this.root, ...key.split('/'))).catch((error: NodeJS.ErrnoException) => {
            if (error.code === 'ENOENT') return undefined;
            throw error;
          }));
          if (!info?.isFile() || info.mtimeMs > cutoff.getTime()) continue;
          await this.transaction({ taskWorker: true, signal }, async (client) => {
            const attached = await client.query<{ state: string }>('SELECT state FROM form_attachment WHERE object_key=$1 LIMIT 1', [canonical]);
            if (attached.rowCount !== 0 && (key === canonical && attached.rows[0]?.state !== 'purged' || attached.rows[0]?.state === 'staged')) return;
            signal.throwIfAborted();
            await this.#storage(this.store.remove(key));
            counts.orphans += 1;
          });
        } catch (error) {
          if (signal.aborted || !isStorageFailure(error)) throw error;
          counts.deferred += 1;
        }
      }
      return counts;
    } catch (error) { await this.close(); throw error; }
    finally { this.#busy = false; }
  }

  async close(): Promise<void> {
    const scanner = this.#scanner;
    this.#scanner = undefined;
    if (scanner) await this.#storage(scanner.return(undefined));
    if (this.#pending.size > 0) await withTimeout(Promise.allSettled([...this.#pending]), this.operationTimeoutMs);
  }

  #storage<T>(operation: Promise<T>): Promise<T> {
    // Native unlink/stat cannot be cancelled. Keep retry admission closed until
    // the original operation physically settles, including after its deadline.
    this.#pending.add(operation);
    void operation.then(() => this.#pending.delete(operation), () => this.#pending.delete(operation));
    return withTimeout(operation, this.operationTimeoutMs);
  }
}

export function formAttachmentRecoveryTask(environment: NodeJS.ProcessEnv = process.env, transaction: TransactionRunner = withTransaction): {
  definition: TaskHandlerDefinition; schedule: TaskSchedule; recovery: FormAttachmentRecovery;
} {
  if (!environment.ASSET_STORAGE_ROOT) throw new Error('ASSET_STORAGE_ROOT is required.');
  const configuration = assetRecoveryConfiguration(environment);
  const recovery = new FormAttachmentRecovery(environment.ASSET_STORAGE_ROOT, configuration, transaction, assetStorageConfiguration(environment).operationTimeoutMs);
  return {
    definition: { taskType: 'forms.attachments.recover', handle: async (_task, signal) => {
      const result = await recovery.run(signal);
      if (result.deferred > 0) throw Object.assign(new Error('Private attachment storage recovery deferred unavailable objects.'), { code: 'form_attachment_recovery_deferred' });
    } },
    schedule: { key: 'forms.attachments.recovery', taskType: 'forms.attachments.recover', queueKey: 'server', intervalMs: configuration.intervalMs, maxAttempts: 5 },
    recovery,
  };
}
