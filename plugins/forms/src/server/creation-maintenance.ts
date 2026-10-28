import { formCreationCommandPolicy } from '@platform/api-client/form-creation-command';
import { withTransaction } from '@platform/api/database';
import type { TaskHandlerDefinition } from '@platform/api/tasks/types';

export const formCreationCleanupSchedule = Object.freeze({key:'forms.creations.cleanup',taskType:'forms.creations.cleanup',queueKey:'server',intervalMs:60_000,maxAttempts:5});
export const formCreationCleanupTask:TaskHandlerDefinition = {
  taskType:formCreationCleanupSchedule.taskType,
  handle:async(_task,signal)=>{
    if (signal.aborted) throw signal.reason;
    await withTransaction({taskWorker:true,signal},async client=>{
      await client.query(`
        DELETE FROM form_creation_command WHERE (network_id,site_id,command_key) IN (
          SELECT network_id,site_id,command_key FROM form_creation_command
          WHERE expires_at<=clock_timestamp() ORDER BY expires_at,network_id,site_id,command_key LIMIT $1::INTEGER
        )
      `,[formCreationCommandPolicy.cleanupBatch]);
    });
  },
};
