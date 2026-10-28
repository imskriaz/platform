import { formDraftPolicy } from '@platform/api-client/form-draft-policy';
import { withTransaction } from '@platform/api/database';
import type { TaskHandlerDefinition } from '@platform/api/tasks/types';
import type { PoolClient } from 'pg';

export const formDraftCleanupSchedule = Object.freeze({
  key: 'forms.drafts.cleanup', taskType: 'forms.drafts.cleanup', queueKey: 'server',
  intervalMs: 60_000, maxAttempts: 5,
});

export const formDraftCleanupTask: TaskHandlerDefinition = {
  taskType: formDraftCleanupSchedule.taskType,
  handle: async (_task, signal) => {
    if (signal.aborted) throw signal.reason;
    await withTransaction({ taskWorker: true, signal }, async (client) => {
      if (signal.aborted) throw signal.reason;
      await deleteExpiredFormDrafts(client, signal);
    });
  },
};

export async function deleteExpiredFormDrafts(client: PoolClient, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  const candidates = await client.query<{ id: string; network_id: string; site_id: string; owner_user_id: string }>(`
    SELECT id::TEXT,network_id::TEXT,site_id::TEXT,owner_user_id::TEXT FROM form_draft
    WHERE expires_at <= NOW() ORDER BY expires_at,id LIMIT $1::INTEGER`, [formDraftPolicy.cleanupBatch]);
  for (const row of candidates.rows) {
    signal.throwIfAborted();
    const lock = await client.query<{ acquired: boolean }>('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS acquired', [`form-draft:${row.network_id}:${row.site_id}:${row.owner_user_id}`]);
    if (lock.rows[0]?.acquired) await client.query('DELETE FROM form_draft WHERE id=$1::BIGINT AND expires_at <= NOW()', [row.id]);
  }
}
