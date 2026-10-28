import {
  NotificationSendFailedError,
  type ConfiguredChannel,
  type DriverMessage,
  type DriverResult,
  type DriverSendContext,
  type NotificationChannelDriver,
  type PluginCredentialVault,
  notificationWireAttachments,
} from '@platform/notification-contracts';
import { createHmac } from 'node:crypto';

const MAX_RESPONSE_BYTES = 8_192;
const DEFAULT_TIMEOUT_MS = 4_000;
const ALLOWED_TYPES = ['mail', 'sms', 'crm.webhook'] as const;

export class NotificationsProviderDriver implements NotificationChannelDriver {
  readonly key = 'notifications.http';
  readonly supportedTypes = ALLOWED_TYPES;
  readonly configurationMode = 'manual' as const;
  private readonly credentialVault: PluginCredentialVault;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly fetchImplementation: typeof fetch;
  private readonly transportAvailable: boolean;

  constructor(
    credentialVault: PluginCredentialVault,
    environment: NodeJS.ProcessEnv = process.env,
    fetchImplementation?: typeof fetch,
  ) {
    this.credentialVault = credentialVault;
    this.environment = environment;
    this.transportAvailable = fetchImplementation !== undefined;
    this.fetchImplementation = fetchImplementation ?? (async () => { throw new NotificationSendFailedError('The host notification transport is unavailable.'); });
  }

  ready(channel: ConfiguredChannel): boolean {
    try {
      endpoint(channel.metadata.endpoint_url, this.environment);
      return this.transportAvailable && channel.driverKey === this.key && typeof channel.metadata.credential_ciphertext === 'string';
    } catch {
      return false;
    }
  }

  async send(channel: ConfiguredChannel, message: DriverMessage, context: DriverSendContext): Promise<DriverResult> {
    const url = endpoint(channel.metadata.endpoint_url, this.environment);
    const ciphertext = channel.metadata.credential_ciphertext;
    if (typeof ciphertext !== 'string') throw new NotificationSendFailedError('The notification provider credential is unavailable.');
    let token: string;
    try {
      token = await this.credentialVault.open({
        resourceId: channel.id,
        ...(channel.networkId === undefined ? {} : { networkId: channel.networkId }),
        resourceType: 'notification_channel',
        key: String(channel.metadata.credential_key ?? 'token'),
      }, ciphertext);
    } catch (error) {
      throw new NotificationSendFailedError('The notification provider credential is unavailable.', error instanceof Error);
    }
    const timeout = boundedTimeout(channel.metadata.timeout_ms);
    const signal = AbortSignal.any([context.signal, AbortSignal.timeout(timeout)]);
    const body = JSON.stringify({
      type: message.type, to: message.to,
      ...(message.from === undefined ? {} : { from: message.from }),
      ...(message.subject === undefined ? {} : { subject: message.subject }),
      ...(message.actionPath === undefined ? {} : { action_path: message.actionPath }),
      body: message.body,
      ...(message.attachments?.length ? { attachments: notificationWireAttachments(message, (content) => Buffer.from(content).toString('base64')) } : {}),
    });
    const timestamp = String(Math.floor(Date.now() / 1_000));
    const signature = createHmac('sha256', token).update(`${timestamp}.${message.idempotencyKey}.${body}`).digest('hex');
    let response: Response;
    try {
      response = await this.fetchImplementation(url, {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'Idempotency-Key': message.idempotencyKey,
          'User-Agent': 'Platform-Notifications/1',
          ...(message.type === 'crm.webhook' ? { 'X-Platform-Timestamp': timestamp, 'X-Platform-Delivery-Id': message.idempotencyKey, 'X-Platform-Signature': `v1=${signature}` } : {}),
        },
        body,
      });
    } catch (error) {
      if (error instanceof NotificationSendFailedError) throw error;
      throw new NotificationSendFailedError('The notification provider could not be reached.', true);
    }
    const length = response.headers.get('content-length');
    if (length !== null && (!/^\d+$/u.test(length) || Number(length) > MAX_RESPONSE_BYTES)) {
      await response.body?.cancel();
      throw new NotificationSendFailedError('The notification provider returned an invalid response.');
    }
    const providerMessageId = response.headers.get('x-message-id')?.trim();
    try { await response.body?.cancel(); } catch { /* Provider acceptance is independent of response disposal. */ }
    if (!response.ok) throw new NotificationSendFailedError(
      'The notification provider rejected the message.',
      response.status === 408 || response.status === 429 || response.status >= 500,
    );
    if (message.type === 'crm.webhook' && (!providerMessageId || Buffer.byteLength(providerMessageId) > 255 || /[\u0000-\u001f\u007f]/u.test(providerMessageId))) throw new NotificationSendFailedError('The webhook acknowledgement is unavailable.', true);
    return providerMessageId && providerMessageId.length <= 255 ? { providerMessageId } : {};
  }
}

function endpoint(value: string | number | boolean | undefined, environment: NodeJS.ProcessEnv): string {
  if (typeof value !== 'string' || value.length > 2_048) throw new Error('invalid endpoint');
  const url = new URL(value);
  const host = url.hostname.replace(/^\[|\]$/gu, '').toLowerCase();
  const local = environment.NODE_ENV !== 'production' && ['localhost', '127.0.0.1', '::1'].includes(host);
  const allowed = new Set((environment.NOTIFICATION_PROVIDER_ORIGINS ?? '').split(',').map((item) => item.trim()).filter(Boolean));
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) || url.username || url.password || url.search || url.hash || (!local && !allowed.has(url.origin))) {
    throw new Error('invalid endpoint');
  }
  return url.toString();
}

function boundedTimeout(value: string | number | boolean | undefined): number {
  const timeout = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(timeout) && timeout >= 250 && timeout <= 5_000 ? timeout : DEFAULT_TIMEOUT_MS;
}
