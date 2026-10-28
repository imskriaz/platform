import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import {
  InvalidEncryptedNotificationError,
  NotificationEncryptionKeyUnavailableError,
} from './errors.ts';
import type { DeliveryClaim, DeliveryPayload } from './types.ts';
import { validNotificationTransport, notificationSourceInput, notificationAttachmentReferencesInput } from './validation.ts';

const FORMAT_VERSION = 'v1';
const MAXIMUM_KEYS = 8;
const MAXIMUM_PAYLOAD_BYTES = 48 * 1_024;

export type DeliveryPayloadBinding = Pick<
  DeliveryClaim,
  'id' | 'networkId' | 'siteId' | 'channelId' | 'requestHash'
>;

export class DeliveryPayloadVault {
  private readonly environment: NodeJS.ProcessEnv;

  constructor(environment: NodeJS.ProcessEnv = process.env) {
    this.environment = environment;
  }

  ready(): boolean {
    try {
      const ring = keyRing(this.environment);
      return ring.has(this.environment.NOTIFICATION_PAYLOAD_CURRENT_KEY?.trim() ?? '');
    } catch {
      return false;
    }
  }

  seal(binding: DeliveryPayloadBinding, payload: DeliveryPayload): string {
    const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
    if (plaintext.length === 0 || plaintext.length > MAXIMUM_PAYLOAD_BYTES) throw invalid();
    const ring = keyRing(this.environment);
    const keyId = this.environment.NOTIFICATION_PAYLOAD_CURRENT_KEY?.trim() ?? '';
    const key = ring.get(keyId);
    if (!key) throw keyUnavailable();
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(aad(binding));
    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return [FORMAT_VERSION, keyId, nonce.toString('base64url'), encrypted.toString('base64url'),
      cipher.getAuthTag().toString('base64url')].join('.');
  }

  open(binding: DeliveryPayloadBinding, sealed: string): DeliveryPayload {
    const parts = sealed.split('.');
    if (parts.length !== 5 || parts[0] !== FORMAT_VERSION || !validKeyId(parts[1] ?? '')) throw invalid();
    const key = keyRing(this.environment).get(parts[1]);
    if (!key) throw keyUnavailable();
    try {
      const nonce = Buffer.from(parts[2] ?? '', 'base64url');
      const encrypted = Buffer.from(parts[3] ?? '', 'base64url');
      const tag = Buffer.from(parts[4] ?? '', 'base64url');
      if (nonce.length !== 12 || tag.length !== 16 || encrypted.length > MAXIMUM_PAYLOAD_BYTES + 16) {
        throw new Error('invalid payload envelope');
      }
      const decipher = createDecipheriv('aes-256-gcm', key, nonce);
      decipher.setAAD(aad(binding));
      decipher.setAuthTag(tag);
      const plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()]);
      if (plaintext.length === 0 || plaintext.length > MAXIMUM_PAYLOAD_BYTES) throw new Error('invalid payload size');
      return validatePayload(JSON.parse(plaintext.toString('utf8')), binding);
    } catch {
      throw invalid();
    }
  }
}

function validatePayload(value: unknown, binding: DeliveryPayloadBinding): DeliveryPayload {
  if (!isRecord(value) || !isRecord(value.channel) || !isRecord(value.message)) throw invalid();
  const channel = value.channel;
  const message = value.message;
  if (value.source !== undefined) notificationSourceInput(value.source);
  if (value.attachments !== undefined) {
    const attachments = notificationAttachmentReferencesInput(value.attachments);
    if (attachments.length && (!value.source || message.type !== 'mail')) throw invalid();
  }
  if (message.attachments !== undefined) throw invalid();
  if (
    channel.id !== binding.channelId
    || channel.effectiveNetworkId !== binding.networkId
    || typeof channel.channelKey !== 'string'
    || typeof channel.driverKey !== 'string'
    || typeof channel.type !== 'string'
    || !validNotificationTransport(channel.type)
    || (channel.networkId !== undefined && typeof channel.networkId !== 'string')
    || (channel.senderIdentity !== undefined && typeof channel.senderIdentity !== 'string')
    || !isRecord(channel.metadata)
    || Object.keys(channel.metadata).length > 32
    || Object.entries(channel.metadata).some(([key, entry]) => (
      !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u.test(key)
      || !['string', 'number', 'boolean'].includes(typeof entry)
    ))
    || typeof message.type !== 'string'
    || !validNotificationTransport(message.type)
    || message.type !== channel.type
    || typeof message.to !== 'string'
    || Buffer.byteLength(message.to, 'utf8') > 320
    || typeof message.body !== 'string'
    || Buffer.byteLength(message.body, 'utf8') > 16_384
    || (message.from !== undefined && (typeof message.from !== 'string' || Buffer.byteLength(message.from, 'utf8') > 255))
    || (message.subject !== undefined && (typeof message.subject !== 'string' || Buffer.byteLength(message.subject, 'utf8') > 240))
    || (message.actionPath !== undefined && (
      typeof message.actionPath !== 'string'
      || !message.actionPath.startsWith('/')
      || message.actionPath.startsWith('//')
      || message.actionPath.length > 500
      || /[ #\\\u0000-\u001f\u007f]/u.test(message.actionPath)
    ))
  ) throw invalid();
  return value as DeliveryPayload;
}

function keyRing(environment: NodeJS.ProcessEnv): ReadonlyMap<string, Buffer> {
  const raw = environment.NOTIFICATION_PAYLOAD_KEYS;
  if (!raw || Buffer.byteLength(raw, 'utf8') > 4_096) throw keyUnavailable();
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw keyUnavailable(); }
  if (!isRecord(parsed)) throw keyUnavailable();
  const entries = Object.entries(parsed);
  if (entries.length === 0 || entries.length > MAXIMUM_KEYS) throw keyUnavailable();
  const result = new Map<string, Buffer>();
  for (const [keyId, encoded] of entries) {
    if (!validKeyId(keyId) || typeof encoded !== 'string') throw keyUnavailable();
    const key = Buffer.from(encoded, 'base64url');
    if (key.length !== 32 || key.toString('base64url') !== encoded) throw keyUnavailable();
    result.set(keyId, key);
  }
  return result;
}

function aad(binding: DeliveryPayloadBinding): Buffer {
  return Buffer.from([
    'platform-notification-payload', binding.id, binding.networkId,
    binding.siteId, binding.channelId, binding.requestHash,
  ].join('\0'));
}

function validKeyId(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/u.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function keyUnavailable(): NotificationEncryptionKeyUnavailableError {
  return new NotificationEncryptionKeyUnavailableError();
}

function invalid(): InvalidEncryptedNotificationError {
  return new InvalidEncryptedNotificationError();
}
