import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { WhatsAppBaileysStateUnavailableError } from './errors.ts';
import type { WhatsAppBaileysChannel } from './types.ts';

const FORMAT_VERSION = 'v1';
const MAXIMUM_KEYS = 8;
// AES-GCM/base64 framing must keep every channel_meta value below 64 KiB.
const MAXIMUM_PLAINTEXT_BYTES = 44 * 1024;

export class WhatsAppBaileysAuthVault {
  readonly #environment: NodeJS.ProcessEnv;

  constructor(environment: NodeJS.ProcessEnv = process.env) {
    this.#environment = environment;
  }

  seal(channel: WhatsAppBaileysChannel, metaKey: string, plaintext: string): string {
    const size = Buffer.byteLength(plaintext, 'utf8');
    if (size === 0 || size > MAXIMUM_PLAINTEXT_BYTES) throw new WhatsAppBaileysStateUnavailableError();
    const ring = keyRing(this.#environment);
    const keyId = this.#environment.NOTIFICATION_CREDENTIAL_CURRENT_KEY?.trim() ?? '';
    const key = ring.get(keyId);
    if (!key) throw new WhatsAppBaileysStateUnavailableError();
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(aad(channel, metaKey));
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return [FORMAT_VERSION, keyId, nonce.toString('base64url'), encrypted.toString('base64url'),
      cipher.getAuthTag().toString('base64url')].join('.');
  }

  open(channel: WhatsAppBaileysChannel, metaKey: string, sealed: string): string {
    const parts = sealed.split('.');
    if (parts.length !== 5 || parts[0] !== FORMAT_VERSION || !validKeyId(parts[1] ?? '')) {
      throw new WhatsAppBaileysStateUnavailableError();
    }
    const key = keyRing(this.#environment).get(parts[1]);
    if (!key) throw new WhatsAppBaileysStateUnavailableError();
    try {
      const nonce = Buffer.from(parts[2] ?? '', 'base64url');
      const encrypted = Buffer.from(parts[3] ?? '', 'base64url');
      const tag = Buffer.from(parts[4] ?? '', 'base64url');
      if (nonce.length !== 12 || tag.length !== 16 || encrypted.length > MAXIMUM_PLAINTEXT_BYTES + 16) {
        throw new Error('invalid state');
      }
      const decipher = createDecipheriv('aes-256-gcm', key, nonce);
      decipher.setAAD(aad(channel, metaKey));
      decipher.setAuthTag(tag);
      const plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
      if (Buffer.byteLength(plaintext, 'utf8') === 0
        || Buffer.byteLength(plaintext, 'utf8') > MAXIMUM_PLAINTEXT_BYTES) {
        throw new Error('invalid state');
      }
      return plaintext;
    } catch {
      throw new WhatsAppBaileysStateUnavailableError();
    }
  }
}

function keyRing(environment: NodeJS.ProcessEnv): ReadonlyMap<string, Buffer> {
  const raw = environment.NOTIFICATION_CREDENTIAL_KEYS;
  if (!raw || Buffer.byteLength(raw, 'utf8') > 4_096) throw new WhatsAppBaileysStateUnavailableError();
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new WhatsAppBaileysStateUnavailableError(); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new WhatsAppBaileysStateUnavailableError();
  }
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length === 0 || entries.length > MAXIMUM_KEYS) {
    throw new WhatsAppBaileysStateUnavailableError();
  }
  const ring = new Map<string, Buffer>();
  for (const [keyId, encoded] of entries) {
    if (!validKeyId(keyId) || typeof encoded !== 'string') throw new WhatsAppBaileysStateUnavailableError();
    const key = Buffer.from(encoded, 'base64url');
    if (key.length !== 32 || key.toString('base64url') !== encoded) {
      throw new WhatsAppBaileysStateUnavailableError();
    }
    ring.set(keyId, key);
  }
  return ring;
}

function validKeyId(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/u.test(value);
}

function aad(channel: WhatsAppBaileysChannel, metaKey: string): Buffer {
  return Buffer.from([
    'alumnicommons-whatsapp-baileys-state', channel.id,
    channel.networkId ?? 'platform', channel.type, metaKey,
  ].join('\0'));
}
