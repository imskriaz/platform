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
  type NotificationSourceResolver,
  type DriverAttachment,
  notificationAttachmentLimits,
  validateNotificationAttachments,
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
import { taskResourceConfiguration, type TaskResourceConfiguration } from '../tasks/configuration.ts';
import { TaskHandlerUnresponsiveError } from '../tasks/worker.ts';
import { reportRuntimeFailure } from '../platform/runtime-failure.ts';

const MAXIMUM_BATCH = 64;
const DELIVERY_CONCURRENCY = 8;
const MAXIMUM_DRIVER_ATTEMPT_MS = 75_000;

type DeliveryClock = { now(): number; random(): number };

export class NotificationDeliveryService implements NotificationDeliveryContract {
  private readonly repository: NotificationDeliveryRepositoryContract;
  private readonly drivers: () => NotificationChannelDriverRegistry;
  private readonly requestHashKey?: Uint8Array;
  private readonly payloadVault: DeliveryPayloadVault;
  private readonly clock: DeliveryClock;
  private readonly hooks: CoreHooks;
  private readonly driverAttemptTimeoutMs: number;
  private dueNetworkCursor?: string;
  private cleanupNetworkCursor?: string;
  private readonly resources: TaskResourceConfiguration;
  private readonly onUnresponsive: () => void;
  private fatal?: TaskHandlerUnresponsiveError;
  private activeDeliveries = 0;
  private processingBatch = false;
  private readonly sourceResolvers = new Map<string, NotificationSourceResolver>();

  registerSourceResolver(owner: string, resolver: NotificationSourceResolver): void {
    if (!/^[a-z][a-z0-9-]{0,63}$/u.test(owner) || this.sourceResolvers.has(owner)) throw new Error('Invalid or duplicate notification source owner.');
    this.sourceResolvers.set(owner, resolver);
  }

  constructor(
    repository: NotificationDeliveryRepositoryContract | undefined = undefined,
    drivers: NotificationChannelDriverRegistry | (() => NotificationChannelDriverRegistry) | undefined = undefined,
    environment: NodeJS.ProcessEnv = process.env,
    clock: DeliveryClock = { now: Date.now, random: Math.random },
    hooks: CoreHooks = createCoreHooks(),
    driverAttemptTimeoutMs = MAXIMUM_DRIVER_ATTEMPT_MS,
    onUnresponsive = () => reportRuntimeFailure('notification_handler_unresponsive'),
  ) {
    this.repository = repository ?? new NotificationDeliveryRepository(undefined, environment);
    const configuredDrivers = drivers ?? coreNotificationDrivers([], environment);
    this.drivers = typeof configuredDrivers === 'function' ? configuredDrivers : () => configuredDrivers;
    this.payloadVault = new DeliveryPayloadVault(environment);
    this.clock = clock;
    this.hooks = hooks;
    this.resources = taskResourceConfiguration(environment);
    this.onUnresponsive = onUnresponsive;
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
    if (this.fatal) return false;
    if (!this.payloadVault.ready() || (sensitive && !this.requestHashKey)) return false;
    try {
      const channel = await this.repository.resolveChannel(tenant.network_id, type);
      if (!channel) return false;
      return this.drivers().resolve(channel.driverKey, channel.type).ready(channel);
    } catch {
      return false;
    }
  }

  async sendNotification(tenant: TenantContext, input: SendNotificationInput): Promise<SendNotificationResult> {
    if (this.fatal) throw this.fatal;
    const notification = await this.normalizeForReservation(tenant, input);
    const reservation = await this.repository.reserve(
      tenant,
      notification,
      notification.deliveryMode === 'sync',
    );
    if (!reservation.claimed || !reservation.claim) return storedResult(reservation);
    let providerMessageId: string | undefined;
    let providerAccepted = false;
    try {
      providerMessageId = await this.withClaimLease(reservation.claim, undefined, async (signal, grace, fence) => {
        const accepted = await this.deliver(reservation.claim!, signal, grace, fence);
        providerAccepted = true;
        await this.repository.markSent(reservation.claim!, accepted);
        return accepted;
      });
    } catch (error) {
      if (providerAccepted) throw error;
      if (error instanceof TaskHandlerUnresponsiveError || error instanceof NotificationLeaseLostError
        || error instanceof NotificationDeliveryCancelledError) throw error;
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
    if (this.fatal) throw this.fatal;
    const privateIdentity = JSON.stringify([input.source ?? null, input.attachments ?? null]);
    const filteredInput = await this.hooks.applyFilters(
      'core.notifications.delivery.before_enqueue',
      input,
      tenant,
    );
    if (filteredInput.recipientUserId !== undefined) {
      throw new NotificationSendFailedError('A prepared notification cannot bind its recipient user.');
    }
    const notification = this.normalizeForStorage(filteredInput);
    if (privateIdentity !== JSON.stringify([notification.source ?? null, notification.attachments ?? null])) throw new NotificationSendFailedError('A notification hook cannot replace its private source identity.');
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
    recipientUserId?: string,
  ): Promise<SendNotificationResult> {
    if (this.fatal) throw this.fatal;
    const boundNotification = bindNotificationRecipientUser(notification, recipientUserId, this.requestHashKey);
    const reservation = await this.repository.reserveInTransaction(
      client,
      tenant,
      boundNotification,
      false,
    );
    return storedResult(reservation);
  }

  async processOutboxBatch(rawLimit: number, signal?: AbortSignal): Promise<OutboxBatchResult> {
    if (this.fatal) throw this.fatal;
    if (this.processingBatch) throw new Error('A notification batch is already active.');
    this.processingBatch = true;
    try { return await this.processBatch(rawLimit, signal); }
    finally { this.processingBatch = false; }
  }

  private async processBatch(rawLimit: number, signal?: AbortSignal): Promise<OutboxBatchResult> {
    signal?.throwIfAborted();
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
      signal?.throwIfAborted();
      await this.repository.cleanupTerminal(networkId, Math.max(16, limit));
    }
    while (summary.processed < limit && candidates.length > 0) {
      signal?.throwIfAborted();
      const waveLimit = Math.min(DELIVERY_CONCURRENCY - this.activeDeliveries, limit - summary.processed);
      if (waveLimit <= 0) break;
      const work: Promise<'sent' | 'terminal' | 'retryable'>[] = [];
      const nextRound: string[] = [];
      const wave = new AbortController();
      const waveSignal = signal ? AbortSignal.any([signal, wave.signal]) : wave.signal;
      let claimError: unknown;
      try {
        for (let index = 0; index < candidates.length && work.length < waveLimit; index += 1) {
          waveSignal.throwIfAborted();
          if (this.fatal) throw this.fatal;
          const remainingNetworks = candidates.length - index;
          const share = Math.ceil((waveLimit - work.length) / remainingNetworks);
          const networkClaims = await this.repository.claimDue(candidates[index]!, share);
          // Start and renew each claim now, before another Network query waits.
          for (const claim of networkClaims) {
            const attempt = this.processClaim(claim, waveSignal).catch((error: unknown) => {
              if (error instanceof TaskHandlerUnresponsiveError) wave.abort(error);
              throw error;
            });
            // Attach rejection observers before any later claim query awaits.
            void attempt.catch(() => {});
            work.push(attempt);
          }
          if (networkClaims.length === share) nextRound.push(candidates[index]!);
        }
      } catch (error) { claimError = error; wave.abort(error); }
      candidates = nextRound;
      const settlements = await Promise.allSettled(work);
      const fatal = settlements.find((result): result is PromiseRejectedResult => result.status === 'rejected'
        && result.reason instanceof TaskHandlerUnresponsiveError);
      if (fatal) throw fatal.reason;
      if (claimError !== undefined) throw claimError;
      const failure = settlements.find((result): result is PromiseRejectedResult => result.status === 'rejected');
      if (failure) throw failure.reason;
      if (work.length === 0) break;
      const outcomes = settlements.map((result) => (result as PromiseFulfilledResult<'sent' | 'terminal' | 'retryable'>).value);
      summary = outcomes.reduce<OutboxBatchResult>((current, outcome) => ({
        processed: current.processed + 1,
        sent: current.sent + (outcome === 'sent' ? 1 : 0),
        terminalFailures: current.terminalFailures + (outcome === 'terminal' ? 1 : 0),
        retryableFailures: current.retryableFailures + (outcome === 'retryable' ? 1 : 0),
      }), summary);
    }
    return summary;
  }

  private processClaim(claim: DeliveryClaim, signal?: AbortSignal): Promise<'sent' | 'terminal' | 'retryable'> {
    return this.withClaimLease(claim, signal, (ownedSignal, grace, fence) => this.settleClaim(claim, ownedSignal, grace, fence));
  }

  private async settleClaim(claim: DeliveryClaim, signal: AbortSignal, grace: () => number, fence: AbortSignal): Promise<'sent' | 'terminal' | 'retryable'> {
    let providerMessageId: string | undefined;
    try {
      providerMessageId = await this.deliver(claim, signal, grace, fence);
    } catch (error) {
      if (error instanceof TaskHandlerUnresponsiveError || error instanceof NotificationLeaseLostError
        || error instanceof NotificationDeliveryCancelledError) throw error;
      signal.throwIfAborted();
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

  private async withClaimLease<T>(claim: DeliveryClaim, signal: AbortSignal | undefined,
    operation: (signal: AbortSignal, grace: () => number, fence: AbortSignal) => Promise<T>): Promise<T> {
    if (this.fatal) throw this.fatal;
    if (!Number.isFinite(claim.leaseExpiresAt.getTime()) || claim.leaseExpiresAt.getTime() <= Date.now()) {
      throw new NotificationLeaseLostError();
    }
    if (this.activeDeliveries >= DELIVERY_CONCURRENCY) {
      throw new NotificationSendFailedError('Notification delivery is busy.', true);
    }
    this.activeDeliveries += 1;
    const controller = new AbortController();
    const fence = new AbortController();
    const externalAbort = () => controller.abort(new NotificationDeliveryCancelledError());
    signal?.addEventListener('abort', externalAbort, { once: true });
    if (signal?.aborted) externalAbort();
    let timer: NodeJS.Timeout | undefined;
    let renewal: Promise<void> | undefined;
    let leaseGuard: NodeJS.Timeout | undefined;
    let ownedUntil = claim.leaseExpiresAt.getTime();
    let stopped = false;
    const loseLease = () => {
      fence.abort();
      controller.abort(new NotificationLeaseLostError());
    };
    const guard = () => {
      if (leaseGuard) clearTimeout(leaseGuard);
      leaseGuard = setTimeout(loseLease, Math.max(0, ownedUntil - Date.now() - this.resources.renewMs));
    };
    const renew = async () => {
      const requestedAt = Date.now();
      if (!await this.repository.renew(claim)) throw new NotificationLeaseLostError();
      if (!stopped) { ownedUntil = requestedAt + this.resources.leaseMs; guard(); }
    };
    const schedule = () => {
      timer = setTimeout(() => {
        renewal = renew().catch(loseLease).finally(() => {
          if (!stopped) schedule();
        });
      }, this.resources.renewMs);
    };
    try {
      controller.signal.throwIfAborted();
      guard();
      // A delayed claim transaction cannot start a provider with an old lease.
      try { await renew(); } catch { throw new NotificationLeaseLostError(); }
      controller.signal.throwIfAborted();
      schedule();
      return await operation(controller.signal, () => fence.signal.aborted ? 0
        : Math.min(this.resources.cancellationGraceMs, Math.max(0, ownedUntil - Date.now() - this.resources.renewMs)), fence.signal);
    } finally {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (leaseGuard) clearTimeout(leaseGuard);
      signal?.removeEventListener('abort', externalAbort);
      try { if (!this.fatal) await renewal; }
      finally { this.activeDeliveries -= 1; }
    }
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

  private async deliver(claim: DeliveryClaim, signal: AbortSignal, grace: () => number, fence: AbortSignal): Promise<string | undefined> {
    signal.throwIfAborted();
    const payload = this.payloadVault.open(claim, claim.encryptedPayload);
    const driver = this.drivers().resolve(payload.channel.driverKey, payload.channel.type);
    if (!driver.ready(payload.channel)) {
      throw new NotificationSendFailedError('The saved notification provider is unavailable.', false);
    }
    const scope = { networkId: claim.networkId, siteId: claim.siteId, signal };
    const resolver = payload.source ? this.sourceResolvers.get(payload.source.owner) : undefined;
    if (payload.source && !resolver) throw new NotificationSendFailedError('The notification source is unavailable.');
    let attachments: readonly DriverAttachment[] = [];
    try {
      const result = await runDriverAttempt(
      async (context) => {
        if (payload.source && resolver) {
          const attemptScope = { ...scope, signal: context.signal };
          await resolver.assertActive(payload.source, attemptScope);
          attachments = await resolver.resolveAttachments(payload.source, payload.attachments ?? [], attemptScope);
          validateResolvedAttachments(attachments, payload.attachments?.length ?? 0);
          await resolver.assertActive(payload.source, attemptScope);
        }
        context.signal.throwIfAborted();
        return driver.send(payload.channel, {
        ...payload.message,
        ...(attachments.length ? { attachments } : {}),
        idempotencyKey: providerIdempotencyKey(claim.networkId, claim.siteId, claim.idempotencyKey),
      }, context);
      },
      this.driverAttemptTimeoutMs,
      () => this.clock.now(),
      signal,
      grace,
      fence,
      () => {
        if (this.fatal) return;
        this.fatal = new TaskHandlerUnresponsiveError();
        this.onUnresponsive();
      },
    );
      return result.providerMessageId;
    } finally {
      for (const attachment of attachments) if (attachment?.content instanceof Uint8Array) attachment.content.fill(0);
    }
  }

  private retryAt(attempt: number): Date {
    const exponential = Math.min(15 * 60_000, 5_000 * 2 ** Math.max(0, attempt - 1));
    const jitter = 0.8 + Math.min(1, Math.max(0, this.clock.random())) * 0.4;
    return new Date(this.clock.now() + Math.round(exponential * jitter));
  }
}

function validateResolvedAttachments(attachments: readonly DriverAttachment[], expected: number): void {
  if (!Array.isArray(attachments) || attachments.length !== expected || attachments.length > notificationAttachmentLimits.maximumCount) throw new NotificationSendFailedError('The private attachment set is unavailable.');
  validateNotificationAttachments(attachments, 'mail');
}

async function runDriverAttempt<T>(
  operation: (context: DriverSendContext) => Promise<T>,
  timeoutMs: number,
  now: () => number,
  parentSignal: AbortSignal,
  cancellationGraceMs: () => number,
  leaseFence: AbortSignal,
  onUnresponsive: () => void,
): Promise<T> {
  const controller = new AbortController();
  let timeout: NodeJS.Timeout | undefined;
  let grace: NodeJS.Timeout | undefined;
  let cancelled: (() => void) | undefined;
  let endGrace: ((value: 'unresponsive') => void) | undefined;
  const expired = () => {
    controller.abort(new NotificationLeaseLostError());
    if (endGrace) {
      if (grace) clearTimeout(grace);
      grace = setTimeout(() => endGrace!('unresponsive'), 0);
    }
  };
  leaseFence.addEventListener('abort', expired, { once: true });
  if (leaseFence.aborted) expired();
  const parentAbort = () => controller.abort(parentSignal.reason);
  parentSignal.addEventListener('abort', parentAbort, { once: true });
  if (parentSignal.aborted) parentAbort();
  const deadlineAt = now() + timeoutMs;
  type Settlement = { value: T } | { error: unknown };
  try {
    controller.signal.throwIfAborted();
    const attempt: Promise<Settlement> = Promise.resolve().then(() => operation({ signal: controller.signal, deadlineAt }))
      .then((value) => ({ value }), (error: unknown) => ({ error }));
    timeout = setTimeout(() => controller.abort(new NotificationSendFailedError('Notification driver attempt timed out.', true)), timeoutMs);
    const aborted = new Promise<'aborted'>((resolve) => {
      cancelled = () => resolve('aborted');
      controller.signal.addEventListener('abort', cancelled, { once: true });
      if (controller.signal.aborted) resolve('aborted');
    });
    let result = await Promise.race([attempt, aborted]);
    if (result === 'aborted') {
      const acknowledged = await Promise.race([
        attempt,
        new Promise<'unresponsive'>((resolve) => { endGrace = resolve; grace = setTimeout(() => resolve('unresponsive'), cancellationGraceMs()); }),
      ]);
      if (acknowledged === 'unresponsive') {
        // Unknown work remains leased. A poisoned runtime is terminated by the
        // process supervisor; never invent provider rejection or retry overlap.
        try { onUnresponsive(); } finally { throw new TaskHandlerUnresponsiveError(); }
      }
      result = acknowledged;
    }
    if ('value' in result) {
      if (leaseFence.aborted) throw new NotificationLeaseLostError();
      if (controller.signal.reason instanceof NotificationLeaseLostError) throw controller.signal.reason;
      return result.value;
    }
    if (controller.signal.aborted) throw controller.signal.reason;
    throw result.error;
  } finally {
    if (timeout) clearTimeout(timeout);
    if (grace) clearTimeout(grace);
    if (cancelled) controller.signal.removeEventListener('abort', cancelled);
    parentSignal.removeEventListener('abort', parentAbort);
    leaseFence.removeEventListener('abort', expired);
    if (!controller.signal.aborted) controller.abort();
  }
}

class NotificationLeaseLostError extends Error {
  readonly code = 'notification_lease_lost';
  constructor() { super('Notification delivery lease ownership was lost.'); }
}

class NotificationDeliveryCancelledError extends Error {
  readonly code = 'notification_cancelled';
  constructor() { super('Notification delivery was cancelled.'); }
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
};

export function notificationDelivery(): NotificationDeliveryService {
  const state = globalThis as NotificationDeliveryState;
  if (!state.platformNotificationDelivery) {
    state.platformNotificationDelivery = new NotificationDeliveryService();
  }
  return state.platformNotificationDelivery;
}

export function installNotificationDelivery(service: NotificationDeliveryService): void {
  const state = globalThis as NotificationDeliveryState;
  state.platformNotificationDelivery = service;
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
