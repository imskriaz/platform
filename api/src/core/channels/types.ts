import type { PoolClient } from 'pg';
import type {
  ConfiguredChannel,
  DriverMessage,
  NotificationTransport,
  NotificationSourceReference,
  NotificationAttachmentReference,
} from '@platform/notification-contracts';
import type { TenantContext } from '../tenancy/resolver.ts';

export const CORE_NOTIFICATION_TRANSPORTS = ['mail', 'sms', 'whatsapp', 'push'] as const;
export type CoreNotificationTransport = typeof CORE_NOTIFICATION_TRANSPORTS[number];
export const BUILTIN_NOTIFICATION_TRANSPORTS = [...CORE_NOTIFICATION_TRANSPORTS, 'in_app'] as const;

export type SendNotificationInput = {
  type: NotificationTransport;
  recipient: string;
  recipientUserId?: string;
  notificationType: string;
  subject?: string;
  body: string;
  actionPath?: string;
  visibility?: 'inbox' | 'delivery_only';
  sensitive?: boolean;
  deliveryMode?: 'sync' | 'queued';
  expiresAt?: Date;
  supersedePending?: boolean;
  idempotencyKey: string;
  source?: NotificationSourceReference;
  attachments?: readonly NotificationAttachmentReference[];
};

export type SendNotificationResult = {
  notificationId: string;
  status: 'sent' | 'failed' | 'in_progress';
  providerMessageId?: string;
  deduplicated: boolean;
};

export type MailInput = Omit<SendNotificationInput, 'type' | 'subject'> & {
  subject: string;
};
export type SmsInput = Omit<SendNotificationInput, 'type' | 'subject'>;
export type WhatsAppInput = Omit<SendNotificationInput, 'type' | 'subject'>;
export type PushInput = Omit<SendNotificationInput, 'type'>;

export type NormalizedNotification = {
  type: NotificationTransport;
  recipient: string;
  recipientUserId?: string;
  notificationType: string;
  subject: string;
  deliverySubject: string;
  body: string;
  deliveryBody: string;
  actionPath?: string;
  visibility: 'inbox' | 'delivery_only';
  sensitive: boolean;
  deliveryMode: 'sync' | 'queued';
  expiresAt?: string;
  supersedePending: boolean;
  idempotencyKey: string;
  requestHash: string;
  source?: NotificationSourceReference;
  attachments?: readonly NotificationAttachmentReference[];
};

export type UnboundNotificationInput = Omit<SendNotificationInput, 'recipientUserId'>;

export type UnboundPreparedQueuedNotification = Readonly<
  Omit<NormalizedNotification, 'recipientUserId' | 'requestHash' | 'deliveryMode'>
  & { deliveryMode: 'queued' }
>;

export type DeliveryRecord = {
  id: string;
  requestHash: string;
  status: 'pending' | 'sending' | 'sent' | 'delivered' | 'failed';
  providerMessageId?: string;
  claimed: boolean;
  created: boolean;
  claim?: DeliveryClaim;
};

export type DeliveryClaim = {
  id: string;
  networkId: string;
  siteId: string;
  channelId: string;
  requestHash: string;
  idempotencyKey: string;
  attemptCount: number;
  leaseToken: string;
  leaseExpiresAt: Date;
  encryptedPayload: string;
};

export type DeliveryChannelSnapshot = ConfiguredChannel & {
  // Newly reserved deliveries always persist this revision. Optionality lets
  // the vault decode an older envelope so the repository can fail it closed.
  revision?: string;
};

export type DeliveryPayload = {
  channel: DeliveryChannelSnapshot;
  message: Omit<DriverMessage, 'idempotencyKey' | 'attachments'>;
  source?: NotificationSourceReference;
  attachments?: readonly NotificationAttachmentReference[];
};

export type OutboxBatchResult = {
  processed: number;
  sent: number;
  terminalFailures: number;
  retryableFailures: number;
};

export interface NotificationDeliveryRepositoryContract {
  resolveChannel(networkId: string, type: NotificationTransport): Promise<ConfiguredChannel | undefined>;
  reserveInTransaction(
    client: PoolClient,
    tenant: TenantContext,
    notification: NormalizedNotification,
    claimImmediately: boolean,
  ): Promise<DeliveryRecord>;
  reserve(
    tenant: TenantContext,
    notification: NormalizedNotification,
    claimImmediately: boolean,
  ): Promise<DeliveryRecord>;
  discoverDueNetworks(limit: number, afterNetworkId?: string): Promise<string[]>;
  discoverCleanupNetworks(limit: number, afterNetworkId?: string): Promise<string[]>;
  claimDue(networkId: string, limit: number): Promise<DeliveryClaim[]>;
  renew(claim: DeliveryClaim): Promise<boolean>;
  markSent(
    claim: DeliveryClaim,
    providerMessageId?: string,
  ): Promise<void>;
  scheduleRetry(claim: DeliveryClaim, nextAttemptAt: Date): Promise<'pending' | 'failed'>;
  markFailed(claim: DeliveryClaim): Promise<void>;
  cleanupTerminal(networkId: string, limit: number): Promise<number>;
}

export type NotificationDeliveryTransactionRunner = <T>(
  networkId: string,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export interface NotificationDeliveryContract {
  sendNotification(tenant: TenantContext, input: SendNotificationInput): Promise<SendNotificationResult>;
  prepareQueuedNotification(
    tenant: TenantContext,
    input: UnboundNotificationInput,
  ): Promise<UnboundPreparedQueuedNotification>;
  reservePreparedQueuedInTransaction(
    client: PoolClient,
    tenant: TenantContext,
    notification: UnboundPreparedQueuedNotification,
    recipientUserId?: string,
  ): Promise<SendNotificationResult>;
  available(tenant: TenantContext, type: NotificationTransport, sensitive?: boolean): Promise<boolean>;
  processOutboxBatch(limit: number, signal?: AbortSignal): Promise<OutboxBatchResult>;
}
