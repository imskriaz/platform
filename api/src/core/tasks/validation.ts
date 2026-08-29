import type { EnqueueTaskInput, TaskScope } from './types.ts';

export const MAX_TASK_PAYLOAD_BYTES = 64 * 1024;
export const MAX_TASK_ATTEMPTS = 20;

const TASK_NAME = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const QUEUE_NAME = /^[a-z][a-z0-9_-]{0,47}$/u;
const DEDUP_KEY = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,191}$/u;

export function validateTaskInput(input: EnqueueTaskInput): EnqueueTaskInput {
  if (!TASK_NAME.test(input.taskType) || input.taskType.length > 120) throw new Error('Invalid task type');
  const queueKey = input.queueKey ?? 'default';
  if (!QUEUE_NAME.test(queueKey)) throw new Error('Invalid task queue');
  const payload = input.payload ?? {};
  if (!payload || Array.isArray(payload) || typeof payload !== 'object') throw new Error('Task payload must be an object');
  const bytes = Buffer.byteLength(JSON.stringify(payload), 'utf8');
  if (bytes > MAX_TASK_PAYLOAD_BYTES) throw new Error('Task payload exceeds 64 KiB');
  const priority = input.priority ?? 5;
  if (!Number.isSafeInteger(priority) || priority < 1 || priority > 10) throw new Error('Task priority must be 1-10');
  const maxAttempts = input.maxAttempts ?? 5;
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > MAX_TASK_ATTEMPTS) throw new Error('Task maxAttempts must be 1-20');
  if (input.deduplicationKey !== undefined && !DEDUP_KEY.test(input.deduplicationKey)) throw new Error('Invalid task deduplication key');
  validateScope(input);
  return { ...input, queueKey, payload: structuredClone(payload), priority, maxAttempts };
}

function validateScope(scope: TaskScope): void {
  if (scope.siteId && !scope.networkId) throw new Error('Site-scoped tasks require a network');
  for (const value of [scope.networkId, scope.siteId]) {
    if (value !== undefined && !/^[1-9][0-9]*$/u.test(value)) throw new Error('Task scope IDs must be positive integers');
  }
}
