import { createHash } from 'node:crypto';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';
import { createCoreHooks } from '../extensions/core-hooks.ts';
import {
  NotificationEncryptionKeyUnavailableError,
} from './errors.ts';
import {
  NotificationSendFailedError,
  type NotificationChannelDriver,
  type DriverSendContext,
  type NotificationDriverRegistrationScope,
  type NotificationTransactionRunner,
  type NotificationTransport,
} from '@platform/notification-contracts';
import { HttpJsonNotificationDriver } from './http-driver.ts';
import { DeliveryPayloadVault } from './payload-vault.ts';
import { NotificationDeliveryRepository } from './repository.ts';
import { NotificationChannelDriverRegistry } from './registry.ts';
import type {
  DeliveryClaim, MailInput, NotificationDeliveryContract,
  NotificationDeliveryRepositoryContract, OutboxBatchResult,
  PushInput, SendNotificationInput, SendNotificationResult, SmsInput, UnboundNotificationInput,
  UnboundPreparedQueuedNotification, WhatsAppInput,
} from './types.ts';
import { bindNotificationRecipientUser, normalizeNotification } from './validation.ts';
import { withTransaction } from '../../database/pool.ts';
import type { PoolClient } from 'pg';

const MAXIMUM_BATCH = 64;
const DELIVERY_CONCURRENCY = 8;
const MAXIMUM_DRIVER_ATTEMPT_MS = 75_000;

type DeliveryClock = { now(): number; random(): number };

export class NotificationDeliveryService implements NotificationDeliveryContract {
  private readonly repository: NotificationDeliveryRepositoryContract;
  private readonly drivers: NotificationChannelDriverRegistry;
  private readonly requestHashKey?: Uint8Array;
  private readonly payloadVault: DeliveryPayloadVault;
  private readonly clock: DeliveryClock;
  private readonly hooks: CoreHooks;
  private readonly driverAttemptTimeoutMs: number;
  private dueNetworkCursor?: string;
  private cleanupNetworkCursor?: string;

  constructor(
    repository: NotificationDeliveryRepositoryContract = new NotificationDeliveryRepository(),
    drivers: NotificationChannelDriverRegistry = coreNotificationDrivers(),
    environment: NodeJS.ProcessEnv = process.env,
    clock: DeliveryClock = { now: Date.now, random: Math.random },
    hooks: CoreHooks = createCoreHooks(),
    driverAttemptTimeoutMs = MAXIMUM_DRIVER_ATTEMPT_MS,
  ) {
    this.repository = repository;
    this.drivers = drivers;
    this.payloadVault = new DeliveryPayloadVault(environment);
    this.clock = clock;
    this.hooks = hooks;
    if (!Number.isSafeInteger(driverAttemptTimeoutMs)
      || driverAttemptTimeoutMs < 10
      || driverAttemptTimeoutMs > MAXIMUM_DRIVER_ATTEMPT_MS) {
      throw new Error('Notification driver attempt timeout is invalid.');
    }
    this.driverAttemptTimeoutMs = driverAttemptTimeoutMs;
    const hashKey = environment.NOTIFICATION_REQUEST_HASH_KEY ?? '';
    this.requestHashKey = Buffer.byteLength(hashKey, 'utf8') >= 32 ? Buffer.from(hashKey) : undefined;
  }

  async available(tenant: TenantContext, type: NotificationTransport, sensitive = false): Promise<boolean> {
    if (!this.payloadVault.ready() || (sensitive && !this.requestHashKey)) return false;
    try {
      const channel = await this.repository.resolveChannel(tenant.network_id, type);
      if (!channel) return false;
      return this.drivers.resolve(channel.driverKey, channel.type).ready(channel);
    } catch {
      return false;
    }
  }

  async sendNotification(tenant: TenantContext, input: SendNotificationInput): Promise<SendNotificationResult> {
    const notification = await this.normalizeForReservation(tenant, input);
    const reservation = await this.repository.reserve(
      tenant,
      notification,
      notification.deliveryMode === 'sync',
    );
    if (!reservation.claimed || !reservation.claim) return storedResult(reservation);
    let providerMessageId: string | undefined;
    try {
      providerMessageId = await this.deliver(reservation.claim);
    } catch (error) {
      const sendError = deliveryError(error);
      if (sendError.retryable) {
        await this.repository.scheduleRetry(reservation.claim, this.retryAt(reservation.claim.attemptCount));
      } else {
        await this.repository.markFailed(reservation.claim);
      }
      throw sendError;
    }
    // Provider acceptance and durable acknowledgement are separate failure
    // domains. An acknowledgement failure leaves the lease recoverable and
    // reuses the same provider idempotency key after expiry.
    await this.repository.markSent(reservation.claim, providerMessageId);
    return {
      notificationId: reservation.id, status: 'sent',
      ...(providerMessageId === undefined ? {} : { providerMessageId }),
      deduplicated: !reservation.created,
    };
  }

  async prepareQueuedNotification(
    tenant: TenantContext,
    input: UnboundNotificationInput,
  ): Promise<UnboundPreparedQueuedNotification> {
    const filteredInput = await this.hooks.applyFilters(
      'core.notifications.delivery.before_enqueue',
      input,
      tenant,
    );
    if (filteredInput.recipientUserId !== undefined) {
      throw new NotificationSendFailedError('A prepared notification cannot bind its recipient user.');
    }
    const notification = this.normalizeForStorage(filteredInput);
    if (notification.deliveryMode !== 'queued') {
      throw new NotificationSendFailedError('Transactional notification reservation must be queued.');
    }
    const { requestHash: _requestHash, ...prepared } = notification;
    return Object.freeze({ ...prepared, deliveryMode: 'queued' as const });
  }

  async reservePreparedQueuedInTransaction(
    client: PoolClient,
    tenant: TenantContext,
    notification: UnboundPreparedQueuedNotification,
    recipientUserId: string,
  ): Promise<SendNotificationResult> {
    const boundNotification = bindNotificationRecipientUser(notification, recipientUserId, this.requestHashKey);
    const reservation = await this.repository.reserveInTransaction(
      client,
      tenant,
      boundNotification,
      false,
    );
    return storedResult(reservation);
  }

  async processOutboxBatch(rawLimit: number): Promise<OutboxBatchResult> {
    const limit = Number.isSafeInteger(rawLimit) && rawLimit >= 1 && rawLimit <= MAXIMUM_BATCH
      ? rawLimit
      : 16;
    const networkIds = await this.repository.discoverDueNetworks(Math.min(16, limit), this.dueNetworkCursor);
    if (networkIds.length > 0) this.dueNetworkCursor = networkIds.at(-1);
    let candidates = [...networkIds];
    let summary: OutboxBatchResult = {
      processed: 0, sent: 0, terminalFailures: 0, retryableFailures: 0,
    };
    const cleanupNetworks = await this.repository.discoverCleanupNetworks(4, this.cleanupNetworkCursor);
    if (cleanupNetworks.length > 0) this.cleanupNetworkCursor = cleanupNetworks.at(-1);
    for (const networkId of cleanupNetworks) {
      await this.repository.cleanupTerminal(networkId, Math.max(16, limit));
    }
    while (summary.processed < limit && candidates.length > 0) {
      const waveLimit = Math.min(DELIVERY_CONCURRENCY, limit - summary.processed);
      const claims: DeliveryClaim[] = [];
      const nextRound: string[] = [];
      for (let index = 0; index < candidates.length && claims.length < waveLimit; index += 1) {
        const remainingNetworks = candidates.length - index;
        const share = Math.ceil((waveLimit - claims.length) / remainingNetworks);
        const networkClaims = await this.repository.claimDue(candidates[index]!, share);
        claims.push(...networkClaims);
        if (networkClaims.length === share) nextRound.push(candidates[index]!);
      }
      candidates = nextRound;
      if (claims.length === 0) break;
      const outcomes = await mapConcurrent(
        claims,
        DELIVERY_CONCURRENCY,
        (claim) => this.processClaim(claim),
      );
      summary = outcomes.reduce<OutboxBatchResult>((current, outcome) => ({
        processed: current.processed + 1,
        sent: current.sent + (outcome === 'sent' ? 1 : 0),
        terminalFailures: current.terminalFailures + (outcome === 'terminal' ? 1 : 0),
        retryableFailures: current.retryableFailures + (outcome === 'retryable' ? 1 : 0),
      }), summary);
    }
    return summary;
  }

  private async processClaim(claim: DeliveryClaim): Promise<'sent' | 'terminal' | 'retryable'> {
    let providerMessageId: string | undefined;
    try {
      providerMessageId = await this.deliver(claim);
    } catch (error) {
      const sendError = deliveryError(error);
      if (sendError.retryable) {
        const state = await this.repository.scheduleRetry(claim, this.retryAt(claim.attemptCount));
        return state === 'failed' ? 'terminal' : 'retryable';
      }
      await this.repository.markFailed(claim);
      return 'terminal';
    }
    await this.repository.markSent(claim, providerMessageId);
    return 'sent';
  }

  private async normalizeForReservation(
    tenant: TenantContext,
    input: SendNotificationInput,
  ) {
    const filteredInput = await this.hooks.applyFilters(
      'core.notifications.delivery.before_enqueue',
      input,
      tenant,
    );
    return this.normalizeForStorage(filteredInput);
  }

  private normalizeForStorage(input: SendNotificationInput) {
    const notification = normalizeNotification(input, this.requestHashKey);
    if (!this.payloadVault.ready()) {
      throw new NotificationSendFailedError('Durable notification delivery is unavailable.');
    }
    return notification;
  }

  private async deliver(claim: DeliveryClaim): Promise<string | undefined> {
    const payload = this.payloadVault.open(claim, claim.encryptedPayload);
    const driver = this.drivers.resolve(payload.channel.driverKey, payload.channel.type);
    if (!driver.ready(payload.channel)) {
      throw new NotificationSendFailedError('The saved notification provider is unavailable.', false);
    }
    const result = await runDriverAttempt(
      (context) => driver.send(payload.channel, {
        ...payload.message,
        idempotencyKey: providerIdempotencyKey(claim.networkId, claim.siteId, claim.idempotencyKey),
      }, context),
      this.driverAttemptTimeoutMs,
      () => this.clock.now(),
    );
    return result.providerMessageId;
  }

  private retryAt(attempt: number): Date {
    const exponential = Math.min(15 * 60_000, 5_000 * 2 ** Math.max(0, attempt - 1));
    const jitter = 0.8 + Math.min(1, Math.max(0, this.clock.random())) * 0.4;
    return new Date(this.clock.now() + Math.round(exponential * jitter));
  }
}

async function runDriverAttempt<T>(
  operation: (context: DriverSendContext) => Promise<T>,
  timeoutMs: number,
  now: () => number,
): Promise<T> {
  const controller = new AbortController();
  let timeout: NodeJS.Timeout | undefined;
  let abortGraceTimeout: NodeJS.Timeout | undefined;
  const deadlineAt = now() + timeoutMs;
  const attempt = Promise.resolve().then(() => operation({ signal: controller.signal, deadlineAt }));
  try {
    return await Promise.race([
      attempt,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => {
          controller.abort(new Error('Notification driver attempt timed out.'));
          // A cooperative driver settles after abort and keeps its own retry
          // classification. A driver that ignores abort is terminalized after
          // a short bounded grace period so a retry cannot overlap unknown
          // provider-side work.
          abortGraceTimeout = setTimeout(() => reject(new NotificationSendFailedError(
            'The notification provider did not stop after its deadline.',
            false,
          )), Math.min(250, Math.max(10, timeoutMs)));
          abortGraceTimeout.unref();
        }, timeoutMs);
        timeout.unref();
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
    if (abortGraceTimeout) clearTimeout(abortGraceTimeout);
    if (!controller.signal.aborted) controller.abort();
  }
}

export type RegisterNotificationDrivers = (registry: NotificationDriverRegistrationScope) => void;
export type PluginNotificationDriverRegistration = {
  owner: string;
  allowedScopes: readonly ('platform' | 'network' | 'site')[];
  registrar: RegisterNotificationDrivers;
};

export function coreNotificationDrivers(
  registrations: readonly PluginNotificationDriverRegistration[] = [],
  environment: NodeJS.ProcessEnv = process.env,
  runTransaction: NotificationTransactionRunner = (context, operation) => withTransaction(
    context,
    (client) => operation(client),
  ),
): NotificationChannelDriverRegistry {
  const registry = new NotificationChannelDriverRegistry();
  registry.register(new HttpJsonNotificationDriver(undefined, environment));
  for (const registration of registrations) {
    registration.registrar(registry.scope(
      registration.owner,
      registration.allowedScopes,
      environment,
      runTransaction,
    ));
  }
  return registry.freeze();
}

export function send_notification(tenant: TenantContext, input: SendNotificationInput) {
  return notificationDelivery().sendNotification(tenant, input);
}

export function platform_mail(tenant: TenantContext, input: MailInput) {
  return send_notification(tenant, { ...input, type: 'mail' });
}

export function platform_sms(tenant: TenantContext, input: SmsInput) {
  return send_notification(tenant, { ...input, type: 'sms' });
}

export function platform_whatsapp(tenant: TenantContext, input: WhatsAppInput) {
  return send_notification(tenant, { ...input, type: 'whatsapp' });
}

export function platform_push(tenant: TenantContext, input: PushInput) {
  return send_notification(tenant, { ...input, type: 'push' });
}

type NotificationDeliveryState = typeof globalThis & {
  platformNotificationDelivery?: NotificationDeliveryService;
  platformNotificationDeliveryInstalled?: boolean;
};

export function notificationDelivery(): NotificationDeliveryService {
  const state = globalThis as NotificationDeliveryState;
  if (!state.platformNotificationDelivery) {
    state.platformNotificationDelivery = new NotificationDeliveryService();
    state.platformNotificationDeliveryInstalled = false;
  }
  return state.platformNotificationDelivery;
}

export function installNotificationDelivery(service: NotificationDeliveryService): void {
  const state = globalThis as NotificationDeliveryState;
  if (state.platformNotificationDeliveryInstalled && state.platformNotificationDelivery !== service) {
    throw new Error('Notification delivery was already composed for this runtime.');
  }
  state.platformNotificationDelivery = service;
  state.platformNotificationDeliveryInstalled = true;
}

function storedResult(record: Awaited<ReturnType<NotificationDeliveryRepositoryContract['reserve']>>): SendNotificationResult {
  const status = record.status === 'sent' || record.status === 'delivered'
    ? 'sent'
    : record.status === 'failed' ? 'failed' : 'in_progress';
  return {
    notificationId: record.id, status,
    ...(record.providerMessageId === undefined ? {} : { providerMessageId: record.providerMessageId }),
    deduplicated: !record.created,
  };
}

function deliveryError(error: unknown): NotificationSendFailedError {
  if (error instanceof NotificationSendFailedError) return error;
  if (error instanceof NotificationEncryptionKeyUnavailableError) {
    return new NotificationSendFailedError('Notification encryption key material is unavailable.', true);
  }
  return new NotificationSendFailedError('The notification driver failed.', false);
}

function providerIdempotencyKey(networkId: string, siteId: string, callerKey: string): string {
  return createHash('sha256').update(`${networkId}\0${siteId}\0${callerKey}`).digest('hex');
}

async function mapConcurrent<T, R>(
  values: readonly T[],
  concurrency: number,
  operation: (value: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(values.length);
  let cursor = 0;
  const workers = await Promise.allSettled(Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (cursor < values.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await operation(values[index]!);
    }
  }));
  const failure = workers.find((worker): worker is PromiseRejectedResult => worker.status === 'rejected');
  if (failure) throw failure.reason;
  return results;
}
