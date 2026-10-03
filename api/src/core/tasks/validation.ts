import type { EnqueueTaskInput, TaskScope } from './types.ts';
import { CONNECTION_TASK_TYPE, CONNECTION_TASK_QUEUE } from '../channels/connection-task-configuration.ts';

export const MAX_TASK_PAYLOAD_BYTES = 64 * 1024;
export const MAX_TASK_ATTEMPTS = 20;
export const MAX_TASK_TYPES = 1_024;

const TASK_NAME = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const QUEUE_NAME = /^[a-z][a-z0-9_-]{0,47}$/u;
const DEDUP_KEY = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,191}$/u;

export function validateTaskType(value: string): void {
  if (typeof value !== 'string' || !TASK_NAME.test(value) || value.length > 120) throw new Error('Invalid task type');
}

export function validateTaskQueue(value: string): void {
  if (typeof value !== 'string' || !QUEUE_NAME.test(value)) throw new Error('Invalid task queue');
}

export function validateTaskDate(value: Date): void {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) throw new Error('Invalid task availability date');
}

export function validateTaskInput(input: EnqueueTaskInput): EnqueueTaskInput {
  validateTaskType(input.taskType);
  const queueKey = input.queueKey ?? 'default';
  validateTaskQueue(queueKey);
  const payload = input.payload ?? {};
  if (!payload || Array.isArray(payload) || typeof payload !== 'object') throw new Error('Task payload must be an object');
  const bytes = Buffer.byteLength(JSON.stringify(payload), 'utf8');
  if (bytes > MAX_TASK_PAYLOAD_BYTES) throw new Error('Task payload exceeds 64 KiB');
  const priority = input.priority ?? 5;
  if (!Number.isSafeInteger(priority) || priority < 1 || priority > 10) throw new Error('Task priority must be 1-10');
  const maxAttempts = input.maxAttempts ?? 5;
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > MAX_TASK_ATTEMPTS) throw new Error('Task maxAttempts must be 1-20');
  if (input.deduplicationKey !== undefined && !DEDUP_KEY.test(input.deduplicationKey)) throw new Error('Invalid task deduplication key');
  if (input.availableAt !== undefined) validateTaskDate(input.availableAt);
  validateScope(input);
  if (input.pluginAuthority) {
    const authority = input.pluginAuthority;
    if (!['plugins.dispatch', CONNECTION_TASK_TYPE].includes(input.taskType) || !['requester', 'scheduled'].includes(authority.origin)
      || (input.taskType === CONNECTION_TASK_TYPE && (authority.origin !== 'requester' || input.siteId !== undefined
        || queueKey !== CONNECTION_TASK_QUEUE || maxAttempts !== 1))
      || !/^[a-z][a-z0-9_-]{0,63}$/.test(authority.ownerKey) || !authority.taskKey.startsWith(`${authority.ownerKey}.`)
      || !/^[a-z][a-z0-9_-]{0,63}\.[a-z][a-z0-9_-]{0,63}$/.test(authority.taskKey)
      || !/^[1-9][0-9]{0,18}$/.test(authority.generation) || !authority.version || authority.version.length > 64
      || (authority.origin === 'requester' && !/^[1-9][0-9]*$/.test(authority.requesterUserId ?? ''))
      || (authority.origin === 'scheduled' && authority.requesterUserId !== undefined)) throw new Error('Invalid Plugin task authority');
  } else if (['plugins.dispatch', CONNECTION_TASK_TYPE].includes(input.taskType)) throw new Error('Plugin tasks require host authority');
  return { ...input, queueKey, payload: structuredClone(payload), priority, maxAttempts };
}

function validateScope(scope: TaskScope): void {
  if (scope.siteId && !scope.networkId) throw new Error('Site-scoped tasks require a network');
  for (const value of [scope.networkId, scope.siteId]) {
    if (value !== undefined && !/^[1-9][0-9]*$/u.test(value)) throw new Error('Task scope IDs must be positive integers');
  }
}
