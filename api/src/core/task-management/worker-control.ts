import {
  NotificationWorkerUnavailableError,
  notificationWorkerStatus,
  requestNotificationWorkerShutdown,
  type NotificationWorkerStatus,
} from '../platform/notification-worker-health.ts';
import { taskWorkerConfiguration } from '../tasks/configuration.ts';
import { QueueTaskForbiddenError, type QueueTaskActor } from './service.ts';

export type QueueWorkerControlSnapshot = Readonly<{
  settings: {
    queueKey: string;
    batchSize: number;
    pollMs: number;
    heartbeatMs: number;
    heartbeatStaleMs: number;
  };
  worker: {
    state: 'running' | 'stale' | 'stopped' | 'unconfigured';
    healthy: boolean;
    processId?: number;
    heartbeatAt?: string;
    heartbeatAgeMs?: number;
  };
}>;

type StatusReader = (environment?: NodeJS.ProcessEnv, now?: number) => NotificationWorkerStatus;
type ShutdownRequester = (environment?: NodeJS.ProcessEnv, now?: number) => NotificationWorkerStatus;

export class QueueWorkerControlService {
  private readonly environment: NodeJS.ProcessEnv;
  private readonly statusReader: StatusReader;
  private readonly shutdownRequester: ShutdownRequester;
  private readonly clock: () => number;

  constructor(
    environment: NodeJS.ProcessEnv = process.env,
    statusReader: StatusReader = notificationWorkerStatus,
    shutdownRequester: ShutdownRequester = requestNotificationWorkerShutdown,
    clock: () => number = Date.now,
  ) {
    this.environment = environment;
    this.statusReader = statusReader;
    this.shutdownRequester = shutdownRequester;
    this.clock = clock;
  }

  inspect(actor: QueueTaskActor): QueueWorkerControlSnapshot {
    assertPlatformActor(actor);
    return snapshot(this.environment, this.statusReader(this.environment, this.clock()));
  }

  requestShutdown(actor: QueueTaskActor): QueueWorkerControlSnapshot {
    assertPlatformActor(actor);
    const status = this.shutdownRequester(this.environment, this.clock());
    return snapshot(this.environment, status);
  }
}

export { NotificationWorkerUnavailableError };

function snapshot(environment: NodeJS.ProcessEnv, status: NotificationWorkerStatus): QueueWorkerControlSnapshot {
  const settings = taskWorkerConfiguration(environment);
  return {
    settings,
    worker: {
      state: status.healthy ? 'running' : !status.configured ? 'unconfigured' : status.heartbeatAt ? 'stale' : 'stopped',
      healthy: status.healthy,
      ...(status.pid === undefined ? {} : { processId: status.pid }),
      ...(status.heartbeatAt === undefined ? {} : { heartbeatAt: new Date(status.heartbeatAt).toISOString() }),
      ...(status.ageMs === undefined ? {} : { heartbeatAgeMs: status.ageMs }),
    },
  };
}

function assertPlatformActor(actor: QueueTaskActor): void {
  if (!actor.userId || !actor.platformAdmin) throw new QueueTaskForbiddenError();
}
