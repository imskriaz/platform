import { formDraftPolicy } from '@platform/api-client/form-draft-policy';
import { withTransaction } from '../../database/pool.ts';
import type { TaskHandlerDefinition } from '../../core/tasks/types.ts';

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
      await client.query(`
        DELETE FROM form_draft WHERE id IN (
          SELECT id FROM form_draft WHERE expires_at <= NOW()
          ORDER BY expires_at, id LIMIT $1::INTEGER FOR UPDATE SKIP LOCKED
        )
      `, [formDraftPolicy.cleanupBatch]);
    });
  },
};
