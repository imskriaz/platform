import { formDuplicationCommandPolicy } from '@platform/api-client/form-duplication-command';
import { withTransaction } from '../../database/pool.ts';
import type { TaskHandlerDefinition } from '../../core/tasks/types.ts';

export const formDuplicationCleanupSchedule = Object.freeze({key:'forms.duplication.cleanup',taskType:'forms.duplication.cleanup',queueKey:'server',intervalMs:60_000,maxAttempts:5});
export const formDuplicationCleanupTask:TaskHandlerDefinition = {
  taskType:formDuplicationCleanupSchedule.taskType,
  handle:async(_task,signal)=>{
    if (signal.aborted) throw signal.reason;
    await withTransaction({taskWorker:true,signal},async client=>{
      await client.query(`
        DELETE FROM form_duplication_command WHERE (network_id,site_id,command_key) IN (
          SELECT network_id,site_id,command_key FROM form_duplication_command
          WHERE expires_at<=clock_timestamp() ORDER BY expires_at,network_id,site_id,command_key LIMIT $1::INTEGER
        )
      `,[formDuplicationCommandPolicy.cleanupBatch]);
    });
  },
};
