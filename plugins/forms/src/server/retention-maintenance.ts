import type { PoolClient } from 'pg';
import type { TaskHandlerDefinition } from '@platform/api/tasks/types';
import { withTransaction } from '@platform/api/database';
import { redactSubmission } from './lifecycle.ts';

export const formSubmissionRetentionSchedule = Object.freeze({
  key: 'forms.submissions.retention', taskType: 'forms.submissions.retention', queueKey: 'server', intervalMs: 60_000, maxAttempts: 5,
});

export const formSubmissionRetentionTask: TaskHandlerDefinition = {
  taskType: formSubmissionRetentionSchedule.taskType,
  handle: async (_task, signal) => {
    if (signal.aborted) throw signal.reason;
    await withTransaction({ taskWorker: true, signal }, async (client) => {
      await redactExpiredSubmissions(client, signal);
    });
  },
};

/** One bounded batch; the existing task transaction owns rollback and retry. */
export async function redactExpiredSubmissions(client: PoolClient, signal: AbortSignal): Promise<number> {
  if (signal.aborted) throw signal.reason;
  const candidates = await client.query<{ network_id: string; site_id: string; form_id: string; submission_key: string }>(`
    SELECT network_id::TEXT, site_id::TEXT, form_id::TEXT, submission_key::TEXT
    FROM lock_expired_form_submission_batch()
  `);
  for (const row of candidates.rows) {
    if (signal.aborted) throw signal.reason;
    await redactSubmission(client, { network_id: row.network_id, site_id: row.site_id }, row.form_id, row.submission_key, null, 'retention');
  }
  return candidates.rows.length;
}
