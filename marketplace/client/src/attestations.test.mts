import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import test from 'node:test';
import {
  createMarketplaceReleaseSigner,
  createMarketplaceReleaseVerifier,
  releaseStatement,
  type MarketplaceReleaseAttestationInput,
} from './index.ts';

const keys = generateKeyPairSync('ed25519');
const privateKey = keys.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
const publicKey = keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
const input: MarketplaceReleaseAttestationInput = {
  authority: 'plugin',
  extension_key: 'sample',
  version: '1.0.0',
  artifact_sha256: 'a'.repeat(64),
  artifact_size: 123,
  manifest: {
    key: 'sample', name: 'Sample', summary: 'Sample Plugin', author: 'Publisher', version: '1.0.0',
    hostApi: 1, allowedScopes: ['platform'], dependencies: [], serverEntry: 'server.mjs',
  },
};

test('release attestations verify canonical identity, bytes, size, and manifest', () => {
  const signer = createMarketplaceReleaseSigner({
    MARKETPLACE_SIGNING_KEY_ID: 'release-2026-09',
    MARKETPLACE_SIGNING_PRIVATE_KEY_BASE64: privateKey,
  });
  const verifier = createMarketplaceReleaseVerifier({
    MARKETPLACE_TRUSTED_SIGNING_KEYS: JSON.stringify({ 'release-2026-09': publicKey }),
  });
  const attestation = signer.sign(input);

  assert.equal(verifier.verify(input, attestation), true);
  assert.equal(verifier.verify({ ...input, artifact_size: 124 }, attestation), false);
  assert.equal(verifier.verify({ ...input, manifest: { ...input.manifest, summary: 'Changed' } }, attestation), false);
  assert.equal(verifier.verify(input, { ...attestation, attestation_key_id: 'retired-key' }), false);
});

test('release statements are deterministic across manifest property order', () => {
  const reordered = {
    ...input,
    manifest: {
      serverEntry: 'server.mjs', dependencies: [], allowedScopes: ['platform'], hostApi: 1,
      version: '1.0.0', author: 'Publisher', summary: 'Sample Plugin', name: 'Sample', key: 'sample',
    },
  } satisfies MarketplaceReleaseAttestationInput;
  assert.deepEqual(releaseStatement(input), releaseStatement(reordered));
});

test('release trust configuration fails closed', () => {
  assert.throws(() => createMarketplaceReleaseSigner({}), /SIGNING_KEY_ID/u);
  assert.throws(() => createMarketplaceReleaseVerifier({}), /TRUSTED_SIGNING_KEYS/u);
  assert.throws(() => createMarketplaceReleaseVerifier({ MARKETPLACE_TRUSTED_SIGNING_KEYS: '{}' }), /contain 1-8 keys/u);
});
