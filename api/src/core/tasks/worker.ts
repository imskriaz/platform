import { TaskRegistry } from './registry.ts';
import { TaskRepository } from './repository.ts';
import type { BackgroundTask } from './types.ts';

export type TaskWorkerOptions = {
  queueKey?: string;
  batchSize?: number;
  taskTypes?: readonly string[];
  repository?: TaskRepository;
  registry?: TaskRegistry;
  clock?: () => number;
};

export class TaskWorker {
  readonly queueKey: string;
  readonly batchSize: number;
  readonly repository: TaskRepository;
  readonly registry: TaskRegistry;
  readonly clock: () => number;

  constructor(options: TaskWorkerOptions = {}) {
    this.queueKey = options.queueKey ?? 'default';
    this.batchSize = Math.min(64, Math.max(1, Math.trunc(options.batchSize ?? 16)));
    this.repository = options.repository ?? new TaskRepository();
    this.registry = options.registry ?? new TaskRegistry();
    this.clock = options.clock ?? Date.now;
  }

  async runBatch(signal?: AbortSignal): Promise<{ claimed: number; completed: number; retried: number; failed: number }> {
    const types = this.registry.types();
    const claimed = await this.repository.claim(this.queueKey, types, this.batchSize, new Date(this.clock()));
    let completed = 0;
    let retried = 0;
    let failed = 0;
    for (const task of claimed) {
      if (signal?.aborted) break;
      const handler = this.registry.resolve(task.taskType);
      const started = this.clock();
      if (!handler) {
        const outcome = await this.repository.fail(task, 'handler_unavailable', new Date(this.clock()));
        if (outcome === 'retry') retried += 1; else if (outcome === 'failed') failed += 1;
        continue;
      }
      try {
        await handler(task, signal ?? new AbortController().signal);
        if (await this.repository.complete(task)) {
          completed += 1;
          await this.repository.logAttempt(task.id, task.attemptCount + 1, 'completed', this.clock() - started);
        }
      } catch (error) {
        const code = errorCode(error);
        const outcome = await this.repository.fail(task, code, new Date(this.clock()));
        if (outcome === 'retry') retried += 1; else if (outcome === 'failed') failed += 1;
      }
    }
    return { claimed: claimed.length, completed, retried, failed };
  }
}

function errorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') return error.code;
  return 'handler_failed';
}

export type TaskSchedule = {
  key: string;
  taskType: string;
  queueKey?: string;
  intervalMs: number;
  payload?: Record<string, unknown>;
  networkId?: string;
  siteId?: string;
  priority?: number;
  maxAttempts?: number;
};

export class TaskScheduler {
  #lastRun = new Map<string, number>();
  #repository: TaskRepository;
  #schedules: readonly TaskSchedule[];

  constructor(schedules: readonly TaskSchedule[], repository = new TaskRepository()) {
    for (const schedule of schedules) {
      if (!/^[a-z][a-z0-9_.-]{0,119}$/u.test(schedule.key)) throw new Error('Invalid task schedule key');
      if (!Number.isSafeInteger(schedule.intervalMs) || schedule.intervalMs < 250 || schedule.intervalMs > 24 * 60 * 60_000) throw new Error('Task schedule interval must be 250ms-24h');
    }
    this.#schedules = Object.freeze([...schedules]);
    this.#repository = repository;
  }

  async scheduleDue(now = Date.now()): Promise<number> {
    let enqueued = 0;
    for (const schedule of this.#schedules) {
      const last = this.#lastRun.get(schedule.key) ?? 0;
      if (now - last < schedule.intervalMs) continue;
      const bucket = Math.floor(now / schedule.intervalMs);
      const id = await this.#repository.enqueue({ ...schedule, queueKey: schedule.queueKey, deduplicationKey: `schedule:${schedule.key}:${bucket}` });
      this.#lastRun.set(schedule.key, now);
      if (id) enqueued += 1;
    }
    return enqueued;
  }
}

export function taskPayload(task: BackgroundTask): Readonly<Record<string, unknown>> {
  return Object.freeze({ ...task.payload });
}
