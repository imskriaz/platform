export type NotificationTransport =
  | 'mail'
  | 'sms'
  | 'whatsapp'
  | 'push'
  | 'in_app'
  | `${string}.${string}`;

export type ConfiguredChannel = {
  id: string;
  networkId?: string;
  effectiveNetworkId?: string;
  channelKey: string;
  type: NotificationTransport;
  driverKey: string;
  senderIdentity?: string;
  metadata: Readonly<Record<string, string | number | boolean>>;
};

export type DriverMessage = {
  idempotencyKey: string;
  type: NotificationTransport;
  to: string;
  from?: string;
  subject?: string;
  body: string;
  actionPath?: string;
  attachments?: readonly DriverAttachment[];
};

export const notificationAttachmentLimits = Object.freeze({ maximumCount: 10, maximumFileBytes: 10 * 1024 * 1024, maximumTotalBytes: 20 * 1024 * 1024 });
export type DriverAttachment = Readonly<{ name: string; contentType: string; content: Uint8Array }>;
export function validateNotificationAttachments(attachments: readonly DriverAttachment[], type: NotificationTransport): void {
  if (!Array.isArray(attachments) || type !== 'mail' && attachments.length || attachments.length > notificationAttachmentLimits.maximumCount) throw new NotificationSendFailedError('The notification attachments are invalid.');
  let total = 0;
  for (const attachment of attachments) {
    if (!attachment || !(attachment.content instanceof Uint8Array) || attachment.content.byteLength < 1 || attachment.content.byteLength > notificationAttachmentLimits.maximumFileBytes
      || typeof attachment.name !== 'string' || !attachment.name || attachment.name.length > 255 || /[\\/\u0000-\u001f\u007f]/u.test(attachment.name)
      || typeof attachment.contentType !== 'string' || attachment.contentType.length > 150 || !/^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/u.test(attachment.contentType)) throw new NotificationSendFailedError('The notification attachments are invalid.');
    total += attachment.content.byteLength;
    if (total > notificationAttachmentLimits.maximumTotalBytes) throw new NotificationSendFailedError('The notification attachments exceed the delivery budget.');
  }
}
export function notificationWireAttachments(message: DriverMessage, encode: (content: Uint8Array) => string): readonly { name: string; content_type: string; content_base64: string }[] {
  const attachments = message.attachments ?? [];
  validateNotificationAttachments(attachments, message.type);
  return attachments.map((attachment) => ({ name: attachment.name, content_type: attachment.contentType, content_base64: encode(attachment.content) }));
}
export type NotificationSourceReference = Readonly<{ owner: string; resourceId: string; eventId: string }>;
export type NotificationAttachmentReference = Readonly<{ id: string }>;
export type NotificationSourceScope = Readonly<{ networkId: string; siteId: string; signal: AbortSignal }>;
/** Host adapters resolve private objects; durable messages contain identifiers only. */
export interface NotificationSourceResolver {
  assertActive(source: NotificationSourceReference, scope: NotificationSourceScope): Promise<void>;
  resolveAttachments(source: NotificationSourceReference, references: readonly NotificationAttachmentReference[], scope: NotificationSourceScope): Promise<readonly DriverAttachment[]>;
}

export type DriverResult = { providerMessageId?: string };

export type DriverSendContext = {
  readonly signal: AbortSignal;
  readonly deadlineAt: number;
};

export interface NotificationChannelDriver {
  readonly key: string;
  readonly supportedTypes: readonly NotificationTransport[];
  readonly configurationMode?: 'manual' | 'managed';
  ready(channel: ConfiguredChannel): boolean;
  send(
    channel: ConfiguredChannel,
    message: DriverMessage,
    context: DriverSendContext,
  ): Promise<DriverResult>;
}

export type NotificationDriverRegistrationScope = {
  readonly runTransaction: NotificationTransactionRunner;
  readonly credentialVault: PluginCredentialVault;
  readonly providerHttp: NotificationProviderHttp;
  register(driver: NotificationChannelDriver): void;
};
export type NotificationProviderHttp = Readonly<{ request(endpoint: string, init: RequestInit): Promise<Response> }>;

/** Metadata for a Marketplace Plugin contract published across the host boundary.
 *
 * Isolated workers currently publish descriptors only; invocation remains a
 * host-owned capability so a worker cannot obtain another Plugin's private
 * repository or mutable state by importing it.
 */
export type PluginContractDescriptor = Readonly<{
  id: string;
  version: number;
}>;

export type NotificationTransactionContext = {
  networkId?: string;
  siteId?: string;
  userId?: string;
  platformAdmin?: boolean;
  networkAdmin?: boolean;
  siteAdmin?: boolean;
  notificationDelivery?: boolean;
};

export type NotificationDatabaseClient = {
  query<Row = Record<string, unknown>>(
    sql: string,
    values?: readonly unknown[],
  ): Promise<{ rows: Row[]; rowCount?: number | null }>;
};

export type NotificationTransactionRunner = <T>(
  context: NotificationTransactionContext,
  operation: (client: NotificationDatabaseClient) => Promise<T>,
) => Promise<T>;

export type PluginCredentialBinding = Readonly<{
  resourceId: string;
  networkId?: string;
  resourceType: string;
  key: string;
}>;

export interface PluginCredentialVault {
  seal(binding: PluginCredentialBinding, plaintext: string): Promise<string>;
  open(binding: PluginCredentialBinding, ciphertext: string): Promise<string>;
}

export type ManagedChannelConnectionScope = {
  channelId: string;
  networkId?: string;
  platformAdmin: boolean;
  networkAdmin: boolean;
  /** Host-owned authorization and attempt metadata; never accepted from client input. */
  requesterUserId?: string;
  signal?: AbortSignal;
  connectionAttemptId?: string;
  cancelledAttemptId?: string;
};

export type ManagedChannelConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'awaiting_artifact'
  | 'connected';

export type ManagedChannelConnectionArtifactKind = 'qr' | 'pairing_code';

export type ManagedChannelConnectionStatus = {
  channelId: string;
  status: ManagedChannelConnectionState;
  source: 'platform' | 'network';
  sourceNetworkId?: string;
  available: boolean;
  revision: string;
  artifactKind?: ManagedChannelConnectionArtifactKind;
  artifact?: string;
  expiresAt?: string;
  pollAfterMs?: number;
  remoteDisconnectConfirmed?: boolean;
};

export type StartManagedChannelConnectionInput = {
  artifactKind: ManagedChannelConnectionArtifactKind;
  recipient?: string;
  revision: string;
};

/** Explicit work owned by one bounded connection-start execution. */
export type ManagedChannelConnectionStartContext = {
  readonly signal: AbortSignal;
  readonly deadlineAt: number;
  waitUntil(work: Promise<void>): void;
};

export interface ManagedChannelConnectionProvider {
  readonly providerKey: string;
  readonly driverKey: string;
  readonly name: string;
  readonly supportedTypes: readonly NotificationTransport[];
  readonly artifactKinds: readonly ManagedChannelConnectionArtifactKind[];
  readonly community: boolean;
  readonly adminNotice?: string;
  status(scope: ManagedChannelConnectionScope): Promise<ManagedChannelConnectionStatus>;
  /** Host-owned recovery of the requester's original attempt; never starts provider work. */
  recover?(scope: ManagedChannelConnectionScope): Promise<ManagedChannelConnectionStatus>;
  start(
    scope: ManagedChannelConnectionScope,
    input: StartManagedChannelConnectionInput,
    context?: ManagedChannelConnectionStartContext,
  ): Promise<ManagedChannelConnectionStatus>;
  disconnect(
    scope: ManagedChannelConnectionScope,
    revision: string,
  ): Promise<ManagedChannelConnectionStatus>;
}

export type ManagedChannelConnectionProviderDescriptor = Pick<
  ManagedChannelConnectionProvider,
  'providerKey' | 'driverKey' | 'name' | 'supportedTypes' | 'artifactKinds' | 'community' | 'adminNotice'
>;

export type ManagedChannelConnectionRegistrationScope = {
  readonly runTransaction: NotificationTransactionRunner;
  readonly credentialVault: PluginCredentialVault;
  register(provider: ManagedChannelConnectionProvider): void;
};

export type ManagedChannelConnectionErrorCode =
  | 'invalid_request'
  | 'revision_conflict'
  | 'connection_conflict'
  | 'rate_limited'
  | 'unavailable';

export class ManagedChannelConnectionError extends Error {
  readonly code: ManagedChannelConnectionErrorCode;

  constructor(code: ManagedChannelConnectionErrorCode, message = 'Managed channel connection failed.') {
    super(message);
    this.code = code;
  }
}

export class NotificationSendFailedError extends Error {
  readonly retryable: boolean;

  constructor(message = 'The notification provider did not accept the message.', retryable = false) {
    super(message);
    this.retryable = retryable;
  }
}
