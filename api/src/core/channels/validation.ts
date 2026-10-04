import { createHash, createHmac } from 'node:crypto';
import { InvalidNotificationError } from './errors.ts';
import { BUILTIN_NOTIFICATION_TRANSPORTS, type NormalizedNotification, type SendNotificationInput } from './types.ts';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const PHONE_PATTERN = /^\+[1-9][0-9]{7,14}$/u;
const TYPE_PATTERN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)+$/u;
const IDEMPOTENCY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;
const POSITIVE_ID_PATTERN = /^[1-9][0-9]*$/u;
const TRANSPORT_PATTERN = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;

export function normalizeNotification(
  input: SendNotificationInput,
  sensitiveHashKey?: Uint8Array,
): NormalizedNotification {
  const recipient = input.recipient.trim();
  if (!validNotificationTransport(input.type)) {
    throw new InvalidNotificationError('The notification transport is invalid.');
  }
  if (input.type === 'mail') {
    if (Buffer.byteLength(recipient, 'utf8') > 254 || !EMAIL_PATTERN.test(recipient)) {
      throw new InvalidNotificationError('The mail recipient is invalid.');
    }
  } else if ((input.type === 'sms' || input.type === 'whatsapp') && !PHONE_PATTERN.test(recipient)) {
    throw new InvalidNotificationError('The phone recipient must use E.164 format.');
  } else if (
    !['sms', 'whatsapp'].includes(input.type)
    && (recipient.length === 0 || Buffer.byteLength(recipient, 'utf8') > 320 || /[\u0000-\u001f\u007f]/u.test(recipient))
  ) {
    throw new InvalidNotificationError('The notification recipient is invalid.');
  }

  const recipientUserId = input.recipientUserId?.trim();
  if (recipientUserId !== undefined && !POSITIVE_ID_PATTERN.test(recipientUserId)) {
    throw new InvalidNotificationError('The notification user is invalid.');
  }
  const visibility = input.visibility ?? 'delivery_only';
  const deliveryMode = input.deliveryMode ?? 'sync';
  if (deliveryMode !== 'sync' && deliveryMode !== 'queued') {
    throw new InvalidNotificationError('The notification delivery mode is invalid.');
  }
  if (visibility === 'inbox' && recipientUserId === undefined) {
    throw new InvalidNotificationError('Inbox notifications require a recipient user.');
  }
  if (!TYPE_PATTERN.test(input.notificationType) || input.notificationType.length > 80) {
    throw new InvalidNotificationError('The notification type is invalid.');
  }
  if (!IDEMPOTENCY_PATTERN.test(input.idempotencyKey)) {
    throw new InvalidNotificationError('The idempotency key is invalid.');
  }

  const subject = input.subject?.trim() ?? deliveryTitle(input.type);
  if (subject.length === 0 || Buffer.byteLength(subject, 'utf8') > 240) {
    throw new InvalidNotificationError('The notification subject is invalid.');
  }
  if (input.type === 'mail' && input.subject === undefined) {
    throw new InvalidNotificationError('Mail notifications require a subject.');
  }
  if (typeof input.body !== 'string' || input.body.trim().length === 0) {
    throw new InvalidNotificationError('The notification body is required.');
  }
  if (Buffer.byteLength(input.body, 'utf8') > 16_384) {
    throw new InvalidNotificationError('The notification body is too large.');
  }

  const actionPath = input.actionPath === undefined ? undefined : validActionPath(input.actionPath);
  const expiresAt = normalizeExpiry(input.expiresAt);
  const sensitive = input.sensitive === true;
  if (sensitive && (!sensitiveHashKey || sensitiveHashKey.byteLength < 32)) {
    throw new InvalidNotificationError('Sensitive notification hashing is unavailable.');
  }
  const persistentBody = sensitive ? 'Sensitive notification content was redacted.' : input.body;
  const immutableRequest = {
    type: input.type,
    recipient: input.type === 'mail' ? normalizeMailAddress(recipient) : recipient,
    ...(recipientUserId === undefined ? {} : { recipientUserId }),
    notificationType: input.notificationType,
    subject,
    body: persistentBody,
    ...(actionPath === undefined ? {} : { actionPath }),
    visibility,
    sensitive,
    deliveryMode,
    supersedePending: input.supersedePending === true,
    ...(expiresAt === undefined ? {} : { expiresAt }),
    idempotencyKey: input.idempotencyKey,
  };
  const notification = {
    ...immutableRequest,
    deliveryBody: input.body,
    deliveryMode,
  };
  return { ...notification, requestHash: notificationRequestHash(notification, sensitiveHashKey) };
}

export function bindNotificationRecipientUser(
  notification: Omit<NormalizedNotification, 'recipientUserId' | 'requestHash'>,
  recipientUserId: string | undefined,
  sensitiveHashKey?: Uint8Array,
): NormalizedNotification {
  if (recipientUserId === undefined) {
    if (notification.visibility !== 'delivery_only') throw new InvalidNotificationError('The notification user is required for inbox visibility.');
    return { ...notification, requestHash: notificationRequestHash(notification, sensitiveHashKey) };
  }
  const normalizedUserId = recipientUserId.trim();
  if (!POSITIVE_ID_PATTERN.test(normalizedUserId)) {
    throw new InvalidNotificationError('The notification user is invalid.');
  }
  const bound = { ...notification, recipientUserId: normalizedUserId };
  return { ...bound, requestHash: notificationRequestHash(bound, sensitiveHashKey) };
}

export function validNotificationTransport(value: string): boolean {
  return value.length <= 60
    && TRANSPORT_PATTERN.test(value)
    && (BUILTIN_NOTIFICATION_TRANSPORTS.includes(value as typeof BUILTIN_NOTIFICATION_TRANSPORTS[number])
      || value.includes('.'));
}

function normalizeExpiry(value: Date | undefined): string | undefined {
  if (value === undefined) return undefined;
  const timestamp = value.getTime();
  const now = Date.now();
  if (!Number.isFinite(timestamp) || timestamp <= now || timestamp > now + 7 * 24 * 60 * 60_000) {
    throw new InvalidNotificationError('The notification expiry is invalid.');
  }
  return value.toISOString();
}

function notificationRequestHash(
  notification: Omit<NormalizedNotification, 'requestHash'>,
  sensitiveHashKey?: Uint8Array,
): string {
  if (notification.sensitive && (!sensitiveHashKey || sensitiveHashKey.byteLength < 32)) {
    throw new InvalidNotificationError('Sensitive notification hashing is unavailable.');
  }
  const hashInput = JSON.stringify({
    type: notification.type,
    recipient: notification.recipient,
    ...(notification.recipientUserId === undefined ? {} : { recipientUserId: notification.recipientUserId }),
    notificationType: notification.notificationType,
    subject: notification.subject,
    body: notification.deliveryBody,
    ...(notification.actionPath === undefined ? {} : { actionPath: notification.actionPath }),
    visibility: notification.visibility,
    sensitive: notification.sensitive,
    deliveryMode: notification.deliveryMode,
    supersedePending: notification.supersedePending,
    ...(notification.expiresAt === undefined ? {} : { expiresAt: notification.expiresAt }),
    idempotencyKey: notification.idempotencyKey,
  });
  return notification.sensitive
    ? createHmac('sha256', sensitiveHashKey!).update(hashInput).digest('hex')
    : createHash('sha256').update(hashInput).digest('hex');
}

function normalizeMailAddress(value: string): string {
  const separator = value.lastIndexOf('@');
  return `${value.slice(0, separator)}@${value.slice(separator + 1).toLowerCase()}`;
}

function validActionPath(value: string): string {
  if (
    !value.startsWith('/')
    || value.startsWith('//')
    || /[ #\\\u0000-\u001f\u007f]/u.test(value)
    || value.length > 500
  ) throw new InvalidNotificationError('The notification action path is invalid.');
  return value;
}

function deliveryTitle(type: SendNotificationInput['type']): string {
  if (type === 'sms') return 'SMS notification';
  if (type === 'whatsapp') return 'WhatsApp notification';
  if (type === 'mail') return 'Mail notification';
  return `${type} notification`;
}

export function boundedInteger(
  value: string | number | boolean | undefined,
  fallback: number,
  minimum: number,
  maximum: number,
): number {
  if (value === undefined) return fallback;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : fallback;
}
