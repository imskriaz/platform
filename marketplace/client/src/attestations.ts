import {
  createPrivateKey,
  createPublicKey,
  createHash,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto';
import type {
  MarketplaceReleaseAttestation,
  MarketplaceReleaseAttestationInput,
  MarketplaceReleaseSigner,
  MarketplaceReleaseVerifier,
} from './types.ts';

const KEY_ID = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/u;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/u;
const BASE64URL_SIGNATURE = /^[A-Za-z0-9_-]{86}$/u;
const MAX_KEY_BYTES = 1_024;
const MAX_TRUSTED_KEYS = 8;
const MAX_TRUST_CONFIGURATION_BYTES = 16_384;

export function createMarketplaceReleaseSigner(environment: NodeJS.ProcessEnv = process.env): MarketplaceReleaseSigner {
  const keyId = validKeyId(environment.MARKETPLACE_SIGNING_KEY_ID);
  const privateKey = privateSigningKey(environment.MARKETPLACE_SIGNING_PRIVATE_KEY_BASE64);
  return Object.freeze({
    sign(input: MarketplaceReleaseAttestationInput): MarketplaceReleaseAttestation {
      return Object.freeze({
        attestation_key_id: keyId,
        attestation_signature: sign(null, releaseStatement(input), privateKey).toString('base64url'),
      });
    },
  });
}

export function createMarketplaceReleaseVerifier(environment: NodeJS.ProcessEnv = process.env): MarketplaceReleaseVerifier {
  const keys = trustedSigningKeys(environment.MARKETPLACE_TRUSTED_SIGNING_KEYS);
  return Object.freeze({
    verify(input: MarketplaceReleaseAttestationInput, attestation: MarketplaceReleaseAttestation): boolean {
      if (!KEY_ID.test(attestation.attestation_key_id) || !BASE64URL_SIGNATURE.test(attestation.attestation_signature)) return false;
      const key = keys.get(attestation.attestation_key_id);
      if (!key) return false;
      return verify(null, releaseStatement(input), key, Buffer.from(attestation.attestation_signature, 'base64url'));
    },
  });
}

export function releaseStatement(input: MarketplaceReleaseAttestationInput): Buffer {
  const manifest = canonicalJSON(input.manifest);
  return Buffer.from(canonicalJSON({
    artifact_sha256: input.artifact_sha256,
    artifact_size: input.artifact_size,
    authority: input.authority,
    extension_key: input.extension_key,
    manifest_sha256: createHash('sha256').update(manifest).digest('hex'),
    schema: 1,
    version: input.version,
  }), 'utf8');
}

function privateSigningKey(raw: string | undefined): KeyObject {
  if (!raw) throw new Error('MARKETPLACE_SIGNING_PRIVATE_KEY_BASE64 is required.');
  const key = importDER(raw, 'private');
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('Marketplace signing key must be Ed25519.');
  return key;
}

function trustedSigningKeys(raw: string | undefined): ReadonlyMap<string, KeyObject> {
  if (!raw) throw new Error('MARKETPLACE_TRUSTED_SIGNING_KEYS is required.');
  if (Buffer.byteLength(raw, 'utf8') > MAX_TRUST_CONFIGURATION_BYTES) throw new Error('MARKETPLACE_TRUSTED_SIGNING_KEYS exceeds its size limit.');
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error('MARKETPLACE_TRUSTED_SIGNING_KEYS must be a JSON object.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('MARKETPLACE_TRUSTED_SIGNING_KEYS must be a JSON object.');
  const entries = Object.entries(parsed);
  if (entries.length < 1 || entries.length > MAX_TRUSTED_KEYS) throw new Error(`MARKETPLACE_TRUSTED_SIGNING_KEYS must contain 1-${MAX_TRUSTED_KEYS} keys.`);
  const keys = new Map<string, KeyObject>();
  for (const [keyId, value] of entries) {
    validKeyId(keyId);
    if (typeof value !== 'string') throw new Error('Marketplace trusted signing keys must be base64 strings.');
    const key = importDER(value, 'public');
    if (key.asymmetricKeyType !== 'ed25519') throw new Error('Marketplace trusted signing keys must be Ed25519.');
    keys.set(keyId, key);
  }
  return keys;
}

function importDER(raw: string, type: 'private' | 'public'): KeyObject {
  if (!BASE64.test(raw)) throw new Error(`Marketplace ${type} signing key must be canonical base64 DER.`);
  const der = Buffer.from(raw, 'base64');
  if (der.byteLength < 1 || der.byteLength > MAX_KEY_BYTES || der.toString('base64') !== raw) throw new Error(`Marketplace ${type} signing key must be canonical base64 DER.`);
  try {
    return type === 'private'
      ? createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })
      : createPublicKey({ key: der, format: 'der', type: 'spki' });
  } catch {
    throw new Error(`Marketplace ${type} signing key is invalid.`);
  }
}

function validKeyId(raw: string | undefined): string {
  if (!raw || !KEY_ID.test(raw)) throw new Error('MARKETPLACE_SIGNING_KEY_ID is invalid.');
  return raw;
}

function canonicalJSON(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJSON).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0);
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJSON(entry)}`).join(',')}}`;
  }
  throw new Error('Marketplace release statement contains a non-JSON value.');
}
