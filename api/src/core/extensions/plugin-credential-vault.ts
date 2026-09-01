import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { PluginCredentialBinding, PluginCredentialVault } from '@platform/notification-contracts';

const FORMAT_VERSION = 'v1';
const MAXIMUM_KEYS = 8;
export const MAXIMUM_PLUGIN_CREDENTIAL_BYTES = 44 * 1024;
export const MAXIMUM_PLUGIN_CIPHERTEXT_BYTES = 64 * 1024;

export class HostPluginCredentialVault implements PluginCredentialVault {
  readonly #pluginKey: string;
  readonly #environment: Readonly<Record<string, string | undefined>>;

  constructor(
    pluginKey: string,
    environment: Readonly<Record<string, string | undefined>> = process.env,
  ) {
    if (!/^[a-z][a-z0-9-]{0,63}$/u.test(pluginKey)) throw new Error('Plugin credential owner is invalid.');
    this.#pluginKey = pluginKey;
    this.#environment = environment;
  }

  async seal(binding: PluginCredentialBinding, plaintext: string): Promise<string> {
    const normalized = credentialBinding(binding);
    if (typeof plaintext !== 'string' || Buffer.byteLength(plaintext, 'utf8') < 1
      || Buffer.byteLength(plaintext, 'utf8') > MAXIMUM_PLUGIN_CREDENTIAL_BYTES) {
      throw new PluginCredentialVaultError('credential.plaintext_invalid');
    }
    const ring = keyRing(this.#environment);
    const keyId = this.#environment.NOTIFICATION_CREDENTIAL_CURRENT_KEY?.trim() ?? '';
    const key = ring.get(keyId);
    if (!key) throw new PluginCredentialVaultError('credential.key_unavailable');
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(aad(this.#pluginKey, normalized));
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    return [
      FORMAT_VERSION,
      keyId,
      nonce.toString('base64url'),
      encrypted.toString('base64url'),
      cipher.getAuthTag().toString('base64url'),
    ].join('.');
  }

  async open(binding: PluginCredentialBinding, ciphertext: string): Promise<string> {
    const normalized = credentialBinding(binding);
    if (typeof ciphertext !== 'string' || Buffer.byteLength(ciphertext, 'utf8') > MAXIMUM_PLUGIN_CIPHERTEXT_BYTES) {
      throw new PluginCredentialVaultError('credential.ciphertext_invalid');
    }
    const parts = ciphertext.split('.');
    if (parts.length !== 5 || parts[0] !== FORMAT_VERSION || !validKeyId(parts[1] ?? '')) {
      throw new PluginCredentialVaultError('credential.ciphertext_invalid');
    }
    const key = keyRing(this.#environment).get(parts[1]);
    if (!key) throw new PluginCredentialVaultError('credential.key_unavailable');
    try {
      const nonce = decodeBase64Url(parts[2] ?? '');
      const encrypted = decodeBase64Url(parts[3] ?? '');
      const tag = decodeBase64Url(parts[4] ?? '');
      if (nonce.length !== 12 || tag.length !== 16 || encrypted.length > MAXIMUM_PLUGIN_CREDENTIAL_BYTES + 16) {
        throw new Error('invalid ciphertext');
      }
      const decipher = createDecipheriv('aes-256-gcm', key, nonce);
      decipher.setAAD(aad(this.#pluginKey, normalized));
      decipher.setAuthTag(tag);
      const plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
      if (Buffer.byteLength(plaintext, 'utf8') < 1
        || Buffer.byteLength(plaintext, 'utf8') > MAXIMUM_PLUGIN_CREDENTIAL_BYTES) {
        throw new Error('invalid plaintext');
      }
      return plaintext;
    } catch (error) {
      if (error instanceof PluginCredentialVaultError) throw error;
      throw new PluginCredentialVaultError('credential.open_failed');
    }
  }
}

export class PluginCredentialVaultError extends Error {
  readonly code: string;

  constructor(code: string) {
    super('Plugin credential operation failed.');
    this.name = 'PluginCredentialVaultError';
    this.code = code;
  }
}

function credentialBinding(value: PluginCredentialBinding): PluginCredentialBinding {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || typeof value.resourceId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(value.resourceId)
    || (value.networkId !== undefined && !/^[1-9][0-9]{0,18}$/u.test(value.networkId))
    || typeof value.resourceType !== 'string' || !/^[a-z][a-z0-9_-]{0,63}$/u.test(value.resourceType)
    || typeof value.key !== 'string' || !/^[a-z][a-z0-9._-]{0,159}$/u.test(value.key)) {
    throw new PluginCredentialVaultError('credential.binding_invalid');
  }
  return Object.freeze({
    resourceId: value.resourceId,
    ...(value.networkId === undefined ? {} : { networkId: value.networkId }),
    resourceType: value.resourceType,
    key: value.key,
  });
}

function keyRing(environment: Readonly<Record<string, string | undefined>>): ReadonlyMap<string, Buffer> {
  const raw = environment.NOTIFICATION_CREDENTIAL_KEYS;
  if (!raw || Buffer.byteLength(raw, 'utf8') > 4_096) {
    throw new PluginCredentialVaultError('credential.key_unavailable');
  }
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new PluginCredentialVaultError('credential.key_unavailable'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new PluginCredentialVaultError('credential.key_unavailable');
  }
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length < 1 || entries.length > MAXIMUM_KEYS) {
    throw new PluginCredentialVaultError('credential.key_unavailable');
  }
  const ring = new Map<string, Buffer>();
  for (const [keyId, encoded] of entries) {
    if (!validKeyId(keyId) || typeof encoded !== 'string') {
      throw new PluginCredentialVaultError('credential.key_unavailable');
    }
    const key = Buffer.from(encoded, 'base64url');
    if (key.length !== 32 || key.toString('base64url') !== encoded) {
      throw new PluginCredentialVaultError('credential.key_unavailable');
    }
    ring.set(keyId, key);
  }
  return ring;
}

function validKeyId(value: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/u.test(value);
}

function decodeBase64Url(value: string): Buffer {
  if (!/^[A-Za-z0-9_-]+$/u.test(value)) throw new Error('invalid base64url');
  const decoded = Buffer.from(value, 'base64url');
  if (decoded.toString('base64url') !== value) throw new Error('non-canonical base64url');
  return decoded;
}

function aad(pluginKey: string, binding: PluginCredentialBinding): Buffer {
  return Buffer.from([
    'platform-plugin-credential',
    pluginKey,
    binding.resourceId,
    binding.networkId ?? 'platform',
    binding.resourceType,
    binding.key,
  ].join('\0'));
}
