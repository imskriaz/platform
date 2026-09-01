import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HostPluginCredentialVault,
  MAXIMUM_PLUGIN_CIPHERTEXT_BYTES,
  MAXIMUM_PLUGIN_CREDENTIAL_BYTES,
  PluginCredentialVaultError,
} from './plugin-credential-vault.ts';

const environment = {
  NOTIFICATION_CREDENTIAL_KEYS: JSON.stringify({ current: Buffer.alloc(32, 7).toString('base64url') }),
  NOTIFICATION_CREDENTIAL_CURRENT_KEY: 'current',
};
const binding = {
  resourceId: '8', networkId: '3', resourceType: 'whatsapp', key: 'state.credentials',
};

test('encrypts Plugin credentials with Plugin and resource binding', async () => {
  const vault = new HostPluginCredentialVault('whatsapp-baileys', environment);
  const sealed = await vault.seal(binding, '{"registered":true}');
  assert.doesNotMatch(sealed, /registered/u);
  assert.equal(await vault.open(binding, sealed), '{"registered":true}');
  await assert.rejects(
    new HostPluginCredentialVault('another-plugin', environment).open(binding, sealed),
    PluginCredentialVaultError,
  );
  await assert.rejects(vault.open({ ...binding, networkId: '4' }, sealed), PluginCredentialVaultError);
  await assert.rejects(vault.open({ ...binding, key: 'state.other' }, sealed), PluginCredentialVaultError);
});

test('bounds plaintext and ciphertext for database and IPC safety', async () => {
  const vault = new HostPluginCredentialVault('whatsapp-baileys', environment);
  const sealed = await vault.seal(binding, 'x'.repeat(MAXIMUM_PLUGIN_CREDENTIAL_BYTES));
  assert.ok(Buffer.byteLength(sealed, 'utf8') <= MAXIMUM_PLUGIN_CIPHERTEXT_BYTES);
  await assert.rejects(
    vault.seal(binding, 'x'.repeat(MAXIMUM_PLUGIN_CREDENTIAL_BYTES + 1)),
    PluginCredentialVaultError,
  );
  await assert.rejects(
    vault.open(binding, 'x'.repeat(MAXIMUM_PLUGIN_CIPHERTEXT_BYTES + 1)),
    PluginCredentialVaultError,
  );
});
