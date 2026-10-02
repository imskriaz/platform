import { TaskRegistry } from './registry.ts';
import { TaskQueueFullError, TaskRepository } from './repository.ts';
import type { BackgroundTask } from './types.ts';
import { TASK_WORKER_DEFAULT_BATCH_SIZE, TASK_WORKER_MAX_BATCH_SIZE, validateTaskResourceConfiguration, type TaskResourceConfiguration } from './configuration.ts';
import { MAX_TASK_TYPES, validateTaskInput, validateTaskQueue, validateTaskType } from './validation.ts';

export class TaskHandlerUnresponsiveError extends Error {
  readonly code = 'task_handler_unresponsive';
  constructor() { super('A task handler did not stop within its cancellation grace period. The worker must restart.'); }
}

class TaskExecutionAbortedError extends Error {
  readonly code: string;
  readonly retryable: boolean;
  constructor(code: string, retryable = true) { super(code); this.code = code; this.retryable = retryable; }
}

export type TaskWorkerOptions = {
  queueKey?: string;
  batchSize?: number;
  taskTypes?: readonly string[];
  repository?: TaskRepository;
  registry?: TaskRegistry;
  clock?: () => number;
  resources?: TaskResourceConfiguration;
};

export class TaskWorker {
  readonly queueKey: string;
  readonly batchSize: number;
  readonly repository: TaskRepository;
  readonly registry: TaskRegistry;
  readonly clock: () => number;
  readonly resources: TaskResourceConfiguration;
  readonly taskTypes: readonly string[] | undefined;
  #running = false;
  #fatal: TaskHandlerUnresponsiveError | undefined;

  constructor(options: TaskWorkerOptions = {}) {
    this.queueKey = options.queueKey ?? 'default';
    validateTaskQueue(this.queueKey);
    this.batchSize = boundedOption(options.batchSize, TASK_WORKER_DEFAULT_BATCH_SIZE, 1, TASK_WORKER_MAX_BATCH_SIZE, 'batch size');
    this.repository = options.repository ?? new TaskRepository();
    this.registry = options.registry ?? new TaskRegistry();
    // A worker starts only after its catalog is complete. Reconciliation uses
    // the stable Plugin dispatcher rather than transient handler registration.
    this.registry.seal();
    this.clock = options.clock ?? Date.now;
    this.resources = validateTaskResourceConfiguration(options.resources ?? this.repository.resources);
    this.taskTypes = options.taskTypes ? Object.freeze([...options.taskTypes]) : undefined;
    if (this.taskTypes && this.taskTypes.length > MAX_TASK_TYPES) throw new Error('Task type capacity exceeded');
    this.taskTypes?.forEach(validateTaskType);
  }

  async runBatch(signal?: AbortSignal): Promise<{ claimed: number; completed: number; retried: number; failed: number }> {
    if (this.#fatal) throw this.#fatal;
    if (this.#running) throw new Error('The task worker already has an active batch.');
    this.#running = true;
    let claimed = 0;
    let completed = 0;
    let retried = 0;
    let failed = 0;
    try {
      if (signal?.aborted) return { claimed, completed, retried, failed };
      await this.repository.cleanup(this.queueKey, new Date(this.clock()));
      for (let index = 0; index < this.batchSize && !signal?.aborted; index += 1) {
        // Lease only work that is about to execute. A sequential batch never
        // leaves later tasks waiting with an expiring lease.
        const tasks = await this.repository.claim(this.queueKey, this.taskTypes, 1, new Date(this.clock()));
        const task = tasks[0];
        if (!task) break;
        claimed += 1;
        const started = this.clock();
        try {
          await this.#execute(task, signal);
          if (await this.repository.complete(task, this.clock() - started, new Date(this.clock()))) completed += 1;
        } catch (error) {
          if (error instanceof TaskHandlerUnresponsiveError) {
            this.#fatal = error;
            // Leave the still-running attempt leased. The supervisor terminates
            // the process; crash recovery accounts for it, never a false success.
            throw error;
          }
          const retryable = !(error && typeof error === 'object' && 'retryable' in error && error.retryable === false);
          const outcome = await this.repository.fail(task, errorCode(error), new Date(this.clock()), this.clock() - started, retryable);
          if (outcome === 'retry') retried += 1; else if (outcome === 'failed') failed += 1;
        }
      }
      return { claimed, completed, retried, failed };
    } finally {
      this.#running = false;
    }
  }

  async #execute(task: BackgroundTask, signal?: AbortSignal): Promise<void> {
    const handler = this.registry.resolve(task.taskType);
    if (!handler) throw new TaskExecutionAbortedError('handler_unavailable', false);
    if (!task.leaseToken || !task.leaseExpiresAt || !Number.isFinite(task.leaseExpiresAt.getTime())
      || task.leaseExpiresAt.getTime() <= this.clock()) throw new TaskExecutionAbortedError('task_lease_lost');
    const controller = new AbortController();
    const abort = (code: string) => { if (!controller.signal.aborted) controller.abort(new TaskExecutionAbortedError(code)); };
    const externalAbort = () => abort('task_cancelled');
    signal?.addEventListener('abort', externalAbort, { once: true });
    if (signal?.aborted) externalAbort();
    let deadline: NodeJS.Timeout | undefined;
    let renewalTimer: NodeJS.Timeout | undefined;
    let renewal: Promise<void> | undefined;
    let leaseGuard: NodeJS.Timeout | undefined;
    let ownedUntil = task.leaseExpiresAt?.getTime() ?? this.clock();
    let leaseLost = false;
    let graceTimer: NodeJS.Timeout | undefined;
    let endGrace: ((value: false) => void) | undefined;
    let cancelListener: (() => void) | undefined;
    let stopped = false;
    let unresponsive = false;
    const loseLease = (code: string) => {
      leaseLost = true;
      abort(code);
      if (endGrace) {
        if (graceTimer) clearTimeout(graceTimer);
        graceTimer = setTimeout(() => endGrace!(false), 0);
      }
    };
    const guardLease = () => {
      if (leaseGuard) clearTimeout(leaseGuard);
      leaseGuard = setTimeout(() => {
        loseLease('task_lease_lost');
      }, Math.max(0, ownedUntil - this.clock() - this.resources.renewMs));
    };
    const scheduleRenewal = () => {
      renewalTimer = setTimeout(() => {
        const requestedAt = this.clock();
        renewal = this.repository.renew(task, new Date(requestedAt)).then((owned) => {
          if (!owned) loseLease('task_lease_lost');
          else if (!stopped) { ownedUntil = requestedAt + this.resources.leaseMs; guardLease(); }
        }).catch(() => loseLease('task_lease_renewal_failed')).finally(() => {
          if (!stopped) scheduleRenewal();
        });
      }, this.resources.renewMs);
    };
    type Settlement = { error?: unknown };
    try {
      if (controller.signal.aborted) throw controller.signal.reason;
      deadline = setTimeout(() => abort('task_deadline'), this.resources.deadlineMs);
      guardLease();
      scheduleRenewal();
      const settled: Promise<Settlement> = Promise.resolve().then(() => handler(task, controller.signal)).then(
        () => ({}), (error: unknown) => ({ error }),
      );
      const cancelled = new Promise<'cancelled'>((resolve) => {
        cancelListener = () => resolve('cancelled');
        controller.signal.addEventListener('abort', cancelListener, { once: true });
        if (controller.signal.aborted) resolve('cancelled');
      });
      const result = await Promise.race([settled, cancelled]);
      if (result === 'cancelled') {
        const acknowledged = await Promise.race([
          settled.then(() => true),
          new Promise<false>((resolve) => { endGrace = resolve; graceTimer = setTimeout(() => resolve(false), leaseLost ? 0
            : Math.min(this.resources.cancellationGraceMs, Math.max(0, ownedUntil - this.clock() - this.resources.renewMs))); }),
        ]);
        if (!acknowledged) { unresponsive = true; throw new TaskHandlerUnresponsiveError(); }
        throw controller.signal.reason;
      }
      if (controller.signal.aborted) throw controller.signal.reason;
      if ('error' in result) throw result.error;
    } finally {
      stopped = true;
      if (deadline) clearTimeout(deadline);
      if (renewalTimer) clearTimeout(renewalTimer);
      if (leaseGuard) clearTimeout(leaseGuard);
      if (graceTimer) clearTimeout(graceTimer);
      signal?.removeEventListener('abort', externalAbort);
      if (cancelListener) controller.signal.removeEventListener('abort', cancelListener);
      if (!unresponsive) await renewal;
    }
  }
}

export type TaskLoopOptions = Readonly<{
  scheduler: Pick<TaskScheduler, 'scheduleDue'>;
  worker: Pick<TaskWorker, 'runBatch'>;
  signal: AbortSignal;
  workerSignal?: AbortSignal;
  batchSize?: number;
  idleWaitMs?: number;
  maxErrorBackoffMs?: number;
  sleep?: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  onError?: (error: unknown, consecutiveFailures: number) => void;
}>;

/** Runs the durable scheduler/worker pair until cancellation, recovering from transient failures. */
export async function runTaskLoop(options: TaskLoopOptions): Promise<void> {
  const batchSize = boundedOption(options.batchSize, TASK_WORKER_DEFAULT_BATCH_SIZE, 1, TASK_WORKER_MAX_BATCH_SIZE, 'batch size');
  const idleWaitMs = boundedOption(options.idleWaitMs, 1_000, 0, 60_000, 'idle wait');
  const maxErrorBackoffMs = boundedOption(options.maxErrorBackoffMs, 30_000, 250, 15 * 60_000, 'error backoff');
  const sleep = options.sleep ?? defaultTaskLoopSleep;
  let consecutiveFailures = 0;
  while (!options.signal.aborted) {
    try {
      try { await options.scheduler.scheduleDue(); } catch (error) {
        // Saturated admission must still drain work and terminal retention;
        // retrying scheduling alone would leave the queue permanently full.
        if (!(error instanceof TaskQueueFullError)) throw error;
        options.onError?.(error, 1);
      }
      const result = await options.worker.runBatch(options.workerSignal ?? options.signal);
      consecutiveFailures = 0;
      await sleep(result.claimed === batchSize ? 0 : idleWaitMs, options.signal);
    } catch (error) {
      if (error instanceof TaskHandlerUnresponsiveError) throw error;
      if (options.signal.aborted) break;
      consecutiveFailures += 1;
      options.onError?.(error, consecutiveFailures);
      const delay = Math.min(maxErrorBackoffMs, 1_000 * (2 ** Math.min(14, consecutiveFailures - 1)));
      await sleep(delay, options.signal);
    }
  }
}

async function defaultTaskLoopSleep(milliseconds: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted || milliseconds <= 0) return;
  await new Promise<void>((resolve) => {
    let timeout: NodeJS.Timeout | undefined;
    const finish = () => {
      if (timeout) clearTimeout(timeout);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    timeout = setTimeout(finish, milliseconds);
    signal.addEventListener('abort', finish, { once: true });
  });
}

function errorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') return error.code;
  return 'handler_failed';
}

function boundedOption(value: number | undefined, fallback: number, minimum: number, maximum: number, name: string): number {
  const configured = value ?? fallback;
  if (!Number.isSafeInteger(configured) || configured < minimum || configured > maximum) throw new Error(`Invalid task ${name}`);
  return configured;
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
    if (schedules.length > MAX_TASK_TYPES) throw new Error('Task schedule capacity exceeded');
    const keys = new Set<string>();
    for (const schedule of schedules) {
      if (!/^[a-z][a-z0-9_.-]{0,119}$/u.test(schedule.key)) throw new Error('Invalid task schedule key');
      if (!Number.isSafeInteger(schedule.intervalMs) || schedule.intervalMs < 250 || schedule.intervalMs > 24 * 60 * 60_000) throw new Error('Task schedule interval must be 250ms-24h');
      if (keys.has(schedule.key)) throw new Error('Duplicate task schedule key');
      keys.add(schedule.key);
      validateTaskInput(schedule);
    }
    this.#schedules = Object.freeze(schedules.map((schedule) => Object.freeze(structuredClone(schedule))));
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
