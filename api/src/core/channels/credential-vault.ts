import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import {
  InvalidEncryptedNotificationError,
  NotificationCredentialUnavailableError,
  NotificationEncryptionKeyUnavailableError,
} from './errors.ts';
import type { ConfiguredChannel } from '@alumnicommons/notification-contracts';

const FORMAT_VERSION = 'v1';
const MAXIMUM_KEYS = 8;
const MAXIMUM_CREDENTIAL_BYTES = 4_096;

export class ChannelCredentialVault {
  private readonly environment: NodeJS.ProcessEnv;

  constructor(environment: NodeJS.ProcessEnv = process.env) {
    this.environment = environment;
  }

  seal(channel: ConfiguredChannel, credential: string): string {
    const value = credential.trim();
    if (value.length === 0 || Buffer.byteLength(value, 'utf8') > MAXIMUM_CREDENTIAL_BYTES) {
      throw new NotificationCredentialUnavailableError();
    }
    const ring = keyRing(this.environment);
    const keyId = this.environment.NOTIFICATION_CREDENTIAL_CURRENT_KEY?.trim() ?? '';
    const key = ring.get(keyId);
    if (!key) throw new NotificationEncryptionKeyUnavailableError();
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(aad(channel));
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return [FORMAT_VERSION, keyId, nonce.toString('base64url'), encrypted.toString('base64url'),
      cipher.getAuthTag().toString('base64url')].join('.');
  }

  open(channel: ConfiguredChannel, sealed: string): string {
    const parts = sealed.split('.');
    if (parts.length !== 5 || parts[0] !== FORMAT_VERSION || !validKeyId(parts[1] ?? '')) {
      throw new InvalidEncryptedNotificationError();
    }
    const key = keyRing(this.environment).get(parts[1]);
    if (!key) throw new NotificationEncryptionKeyUnavailableError();
    try {
      const nonce = Buffer.from(parts[2] ?? '', 'base64url');
      const encrypted = Buffer.from(parts[3] ?? '', 'base64url');
      const tag = Buffer.from(parts[4] ?? '', 'base64url');
      if (nonce.length !== 12 || tag.length !== 16 || encrypted.length > MAXIMUM_CREDENTIAL_BYTES + 16) {
        throw new Error('invalid encrypted credential');
      }
      const decipher = createDecipheriv('aes-256-gcm', key, nonce);
      decipher.setAAD(aad(channel));
      decipher.setAuthTag(tag);
      const value = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
      if (value.length === 0 || Buffer.byteLength(value, 'utf8') > MAXIMUM_CREDENTIAL_BYTES) {
        throw new Error('invalid decrypted credential');
      }
      return value;
    } catch {
      throw new InvalidEncryptedNotificationError();
    }
  }

  ready(channel: ConfiguredChannel, sealed: unknown): boolean {
    if (typeof sealed !== 'string') return false;
    try {
      this.open(channel, sealed);
      return true;
    } catch {
      return false;
    }
  }
}

function keyRing(environment: NodeJS.ProcessEnv): ReadonlyMap<string, Buffer> {
  const raw = environment.NOTIFICATION_CREDENTIAL_KEYS;
  if (!raw || Buffer.byteLength(raw, 'utf8') > 4_096) {
    throw new NotificationEncryptionKeyUnavailableError();
  }
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new NotificationEncryptionKeyUnavailableError(); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new NotificationEncryptionKeyUnavailableError();
  }
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length === 0 || entries.length > MAXIMUM_KEYS) {
    throw new NotificationEncryptionKeyUnavailableError();
  }
  const result = new Map<string, Buffer>();
  for (const [keyId, encoded] of entries) {
    if (!validKeyId(keyId) || typeof encoded !== 'string') {
      throw new NotificationEncryptionKeyUnavailableError();
    }
    const key = Buffer.from(encoded, 'base64url');
    if (key.length !== 32 || key.toString('base64url') !== encoded) {
      throw new NotificationEncryptionKeyUnavailableError();
    }
    result.set(keyId, key);
  }
  return result;
}

function validKeyId(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/u.test(value);
}

function aad(channel: ConfiguredChannel): Buffer {
  return Buffer.from([
    'alumnicommons-channel-credential',
    channel.id,
    channel.networkId ?? 'platform',
    channel.type,
  ].join('\0'));
}
