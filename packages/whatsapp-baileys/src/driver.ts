import { createHash, randomUUID } from 'node:crypto';
import {
  NotificationSendFailedError,
  type ConfiguredChannel,
  type DriverMessage,
  type DriverResult,
  type DriverSendContext,
  type NotificationChannelDriver,
} from '@alumnicommons/notification-contracts';
import { LazyWhiskeySocketsBaileysAdapter, permanentBaileysDisconnect } from './lazy-adapter.ts';
import { DatabaseWhatsAppBaileysAuthStore } from './auth-store.ts';
import { WhatsAppBaileysAuthVault } from './auth-vault.ts';
import { WhatsAppBaileysSocketCoordinator } from './coordinator.ts';
import {
  WhatsAppBaileysPairingConflictError,
  WhatsAppBaileysStateUnavailableError,
} from './errors.ts';
import {
  WHATSAPP_BAILEYS_DRIVER_KEY,
  type WhatsAppBaileysAdapter,
  type WhatsAppBaileysAuthStore,
  type WhatsAppBaileysChannel,
  type WhatsAppBaileysStateRepositoryContract,
} from './types.ts';

export const WHATSAPP_BAILEYS_DELIVERY_BOUNDS = Object.freeze({
  leaseMs: 90_000,
  openTimeoutMs: 15_000,
  sendTimeoutMs: 20_000,
  closeTimeoutMs: 5_000,
  databaseMarginMs: 30_000,
});

type AuthStoreFactory = (
  channel: WhatsAppBaileysChannel,
  leaseOwner: string,
) => Promise<WhatsAppBaileysAuthStore>;

export class WhatsAppBaileysNotificationDriver implements NotificationChannelDriver {
  readonly key = WHATSAPP_BAILEYS_DRIVER_KEY;
  readonly supportedTypes = Object.freeze(['whatsapp'] as const);
  readonly configurationMode = 'managed' as const;
  readonly #repository: WhatsAppBaileysStateRepositoryContract;
  readonly #adapter: WhatsAppBaileysAdapter;
  readonly #coordinator: WhatsAppBaileysSocketCoordinator;
  readonly #authStore: AuthStoreFactory;

  constructor(
    repository: WhatsAppBaileysStateRepositoryContract,
    adapter: WhatsAppBaileysAdapter = new LazyWhiskeySocketsBaileysAdapter(),
    coordinator: WhatsAppBaileysSocketCoordinator = new WhatsAppBaileysSocketCoordinator(),
    environment: NodeJS.ProcessEnv = process.env,
    authStore?: AuthStoreFactory,
  ) {
    this.#repository = repository;
    this.#adapter = adapter;
    this.#coordinator = coordinator;
    const vault = new WhatsAppBaileysAuthVault(environment);
    this.#authStore = authStore ?? ((channel, leaseOwner) => DatabaseWhatsAppBaileysAuthStore.create(
      channel, repository, vault, adapter, leaseOwner,
    ));
  }

  ready(channel: ConfiguredChannel): boolean {
    return channel.type === 'whatsapp' && channel.driverKey === this.key;
  }

  send(
    channel: ConfiguredChannel,
    message: DriverMessage,
    context: DriverSendContext = standaloneDriverContext(),
  ): Promise<DriverResult> {
    if (!this.ready(channel) || message.type !== 'whatsapp') {
      throw new NotificationSendFailedError('The WhatsApp Web channel is unavailable.', false);
    }
    const jid = recipientJid(message.to);
    const channelRef = channel as WhatsAppBaileysChannel;
    context.signal.throwIfAborted();
    return this.#coordinator.run(channel.id, async () => {
      context.signal.throwIfAborted();
      const leaseOwner = randomUUID().replaceAll('-', '');
      if (!await this.#repository.acquireLease(
        channelRef, leaseOwner, WHATSAPP_BAILEYS_DELIVERY_BOUNDS.leaseMs,
      )) {
        throw new NotificationSendFailedError('The WhatsApp Web channel is busy.', true);
      }
      let socket: Awaited<ReturnType<WhatsAppBaileysAdapter['connect']>> | undefined;
      let permanentDisconnect = false;
      try {
        const store = await this.#authStore(channelRef, leaseOwner);
        context.signal.throwIfAborted();
        if (!store.state.creds.registered) throw new WhatsAppBaileysStateUnavailableError();
        socket = await this.#adapter.connect(store.state);
        const removeCredentials = socket.onCredentialsUpdate((update) => {
          void store.updateCredentials(update).catch(() => undefined);
        });
        const removeConnection = socket.onConnectionUpdate((update) => {
          if (update.connection === 'close' && permanentBaileysDisconnect(update.disconnectCode)) {
            permanentDisconnect = true;
          }
        });
        try {
          await socket.waitUntilOpen(WHATSAPP_BAILEYS_DELIVERY_BOUNDS.openTimeoutMs);
          context.signal.throwIfAborted();
          const id = deterministicMessageId(message.idempotencyKey);
          const providerMessageId = await withTimeout(
            socket.sendText(jid, message.body, id),
            WHATSAPP_BAILEYS_DELIVERY_BOUNDS.sendTimeoutMs,
          );
          await store.flush();
          return { providerMessageId: providerMessageId ?? id };
        } finally {
          removeConnection();
          removeCredentials();
        }
      } catch (error) {
        if (permanentDisconnect || error instanceof WhatsAppBaileysStateUnavailableError) {
          await this.#repository.clearAuthState(channelRef, leaseOwner).catch(() => undefined);
          throw new NotificationSendFailedError('The WhatsApp Web device must be linked again.', false);
        }
        if (isSendFailure(error)) throw error;
        if (error instanceof WhatsAppBaileysPairingConflictError) {
          throw new NotificationSendFailedError('The WhatsApp Web channel is busy.', true);
        }
        throw new NotificationSendFailedError('WhatsApp Web did not accept the message.', true);
      } finally {
        if (socket) await withTimeout(
          socket.close(), WHATSAPP_BAILEYS_DELIVERY_BOUNDS.closeTimeoutMs,
        ).catch(() => undefined);
        await this.#repository.releaseLease(channelRef, leaseOwner).catch(() => undefined);
      }
    });
  }
}

function standaloneDriverContext(): DriverSendContext {
  const timeoutMs = 75_000;
  return { signal: AbortSignal.timeout(timeoutMs), deadlineAt: Date.now() + timeoutMs };
}

export function recipientJid(recipient: string): string {
  if (!/^\+[1-9][0-9]{7,14}$/u.test(recipient)) {
    throw new NotificationSendFailedError('The WhatsApp recipient is invalid.', false);
  }
  return `${recipient.slice(1)}@s.whatsapp.net`;
}

function isSendFailure(error: unknown): error is NotificationSendFailedError {
  return error instanceof NotificationSendFailedError;
}

export function deterministicMessageId(idempotencyKey: string): string {
  return `AC${createHash('sha256').update(idempotencyKey).digest('hex').slice(0, 30).toUpperCase()}`;
}

function withTimeout<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  let timeout: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => reject(new Error('WhatsApp Web operation timed out.')), timeoutMs);
    timeout.unref();
  });
  return Promise.race([operation, expired]).finally(() => {
    if (timeout) clearTimeout(timeout);
  });
}
