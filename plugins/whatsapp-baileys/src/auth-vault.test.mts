import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginCredentialBinding, PluginCredentialVault } from '@platform/notification-contracts';
import { WhatsAppBaileysAuthVault } from './auth-vault.ts';
import { WhatsAppBaileysStateUnavailableError } from './errors.ts';

const channel = {
  id: '8', networkId: '3', channelKey: 'core.whatsapp', type: 'whatsapp' as const,
  driverKey: 'whatsapp-baileys.web',
};

test('binds every auth operation to the channel and metadata key through the host vault', async () => {
  const calls: Array<{ operation: string; binding: PluginCredentialBinding; value: string }> = [];
  const host: PluginCredentialVault = {
    async seal(binding, plaintext) {
      calls.push({ operation: 'seal', binding, value: plaintext });
      return 'sealed';
    },
    async open(binding, ciphertext) {
      calls.push({ operation: 'open', binding, value: ciphertext });
      return 'plaintext';
    },
  };
  const vault = new WhatsAppBaileysAuthVault(host);
  assert.equal(await vault.seal(channel, 'state.whatsapp-baileys.web.credentials', 'plaintext'), 'sealed');
  assert.equal(await vault.open(channel, 'state.whatsapp-baileys.web.credentials', 'sealed'), 'plaintext');
  assert.deepEqual(calls.map(({ operation, binding }) => ({ operation, binding })), [
    { operation: 'seal', binding: { resourceId: '8', networkId: '3', resourceType: 'whatsapp', key: 'state.whatsapp-baileys.web.credentials' } },
    { operation: 'open', binding: { resourceId: '8', networkId: '3', resourceType: 'whatsapp', key: 'state.whatsapp-baileys.web.credentials' } },
  ]);
});

test('fails closed when the host credential service rejects an operation', async () => {
  const host = {
    seal: async () => { throw new Error('unavailable'); },
    open: async () => { throw new Error('unavailable'); },
  } as PluginCredentialVault;
  const vault = new WhatsAppBaileysAuthVault(host);
  await assert.rejects(
    vault.open(channel, 'state.whatsapp-baileys.web.credentials', 'sealed'),
    WhatsAppBaileysStateUnavailableError,
  );
});
