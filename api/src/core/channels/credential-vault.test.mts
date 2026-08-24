import assert from 'node:assert/strict';
import test from 'node:test';
import { ChannelCredentialVault } from './credential-vault.ts';
import { InvalidEncryptedNotificationError, NotificationEncryptionKeyUnavailableError } from './errors.ts';

const oldKey = Buffer.alloc(32, 3).toString('base64url');
const newKey = Buffer.alloc(32, 7).toString('base64url');
const channel = {
  id: '8', networkId: '3', channelKey: 'core.mail', type: 'mail' as const,
  driverKey: 'core.http-json', metadata: {},
};

test('writes with the current key and keeps old key ids readable during rotation', () => {
  const oldVault = new ChannelCredentialVault({
    NOTIFICATION_CREDENTIAL_KEYS: JSON.stringify({ old: oldKey }),
    NOTIFICATION_CREDENTIAL_CURRENT_KEY: 'old',
  });
  const sealedWithOld = oldVault.seal(channel, 'provider-secret');
  assert.doesNotMatch(sealedWithOld, /provider-secret/u);

  const rotated = new ChannelCredentialVault({
    NOTIFICATION_CREDENTIAL_KEYS: JSON.stringify({ old: oldKey, current: newKey }),
    NOTIFICATION_CREDENTIAL_CURRENT_KEY: 'current',
  });
  assert.equal(rotated.open(channel, sealedWithOld), 'provider-secret');
  assert.match(rotated.seal(channel, 'new-secret'), /^v1\.current\./u);
});

test('binds ciphertext to channel scope and fails closed for missing key ids', () => {
  const vault = new ChannelCredentialVault({
    NOTIFICATION_CREDENTIAL_KEYS: JSON.stringify({ current: newKey }),
    NOTIFICATION_CREDENTIAL_CURRENT_KEY: 'current',
  });
  const sealed = vault.seal(channel, 'provider-secret');
  assert.throws(
    () => vault.open({ ...channel, networkId: '4' }, sealed),
    InvalidEncryptedNotificationError,
  );
  assert.throws(() => new ChannelCredentialVault({}).open(channel, sealed), NotificationEncryptionKeyUnavailableError);
  assert.equal(new ChannelCredentialVault({}).ready(channel, sealed), false);
});
