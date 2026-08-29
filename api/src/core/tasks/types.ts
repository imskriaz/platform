export type TaskStatus = 'pending' | 'running' | 'completed' | 'failed';

export type TaskScope = { networkId?: string; siteId?: string };

export type BackgroundTask = TaskScope & {
  id: string;
  taskType: string;
  queueKey: string;
  payload: Record<string, unknown>;
  priority: number;
  status: TaskStatus;
  attemptCount: number;
  maxAttempts: number;
  availableAt: Date;
  leaseToken?: string;
  leaseExpiresAt?: Date;
  deduplicationKey?: string;
  lastErrorCode?: string;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
};

export type EnqueueTaskInput = TaskScope & {
  taskType: string;
  queueKey?: string;
  payload?: Record<string, unknown>;
  priority?: number;
  maxAttempts?: number;
  availableAt?: Date;
  deduplicationKey?: string;
};

export type TaskHandler = (task: BackgroundTask, signal: AbortSignal) => Promise<void>;

export type TaskHandlerDefinition = {
  taskType: string;
  handle: TaskHandler;
};

export type TaskQueueSnapshot = {
  queueKey: string;
  pending: number;
  running: number;
  failed: number;
  completedLastHour: number;
  oldestPendingAt?: Date;
};

export type TaskAttemptLog = {
  id: string;
  taskId: string;
  attemptNumber: number;
  outcome: 'completed' | 'retry' | 'failed';
  errorCode?: string;
  durationMs: number;
  createdAt: Date;
};
