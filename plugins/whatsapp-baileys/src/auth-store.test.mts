import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseWhatsAppBaileysAuthStore } from './auth-store.ts';
import { WhatsAppBaileysAuthVault } from './auth-vault.ts';
import type { WhatsAppBaileysAdapter, WhatsAppBaileysStateRepositoryContract } from './types.ts';
import type { PluginCredentialVault } from '@platform/notification-contracts';

const channel = {
  id: '8', networkId: '3', channelKey: 'core.whatsapp', type: 'whatsapp' as const,
  driverKey: 'whatsapp-baileys.web',
};
const credentialVault = {
  seal: async (_binding: unknown, value: string) => value,
  open: async (_binding: unknown, value: string) => value,
} as PluginCredentialVault;

test('Signal store clear never removes credentials, connection state, or lease metadata', async () => {
  let clearSignals = 0;
  let clearAuth = 0;
  const repository = {
    loadCredentials: async () => undefined,
    clearSignalKeys: async (_channel: unknown, owner: string) => {
      assert.equal(owner, 'a'.repeat(32));
      clearSignals += 1;
    },
    clearAuthState: async () => { clearAuth += 1; },
    readSignalKeys: async () => new Map(),
    writeSignalKeys: async () => undefined,
    saveCredentials: async () => undefined,
  } as unknown as WhatsAppBaileysStateRepositoryContract;
  const adapter = {
    initialCredentials: () => ({ registered: false }),
    serialize: JSON.stringify,
    deserialize: JSON.parse,
    hydrateSignalKey: (_type: string, value: unknown) => value,
  } as unknown as WhatsAppBaileysAdapter;
  const store = await DatabaseWhatsAppBaileysAuthStore.create(
    channel, repository, new WhatsAppBaileysAuthVault(credentialVault), adapter, 'a'.repeat(32),
  );
  await store.state.keys.clear?.();
  assert.equal(clearSignals, 1);
  assert.equal(clearAuth, 0);
});

test('never persists the short-lived phone pairing code from credential updates', async () => {
  let savedPlaintext = '';
  const repository = {
    loadCredentials: async () => undefined,
    saveCredentials: async (_channel: unknown, _owner: string, sealed: string) => {
      savedPlaintext = sealed;
    },
    readSignalKeys: async () => new Map(),
    writeSignalKeys: async () => undefined,
    clearSignalKeys: async () => undefined,
  } as unknown as WhatsAppBaileysStateRepositoryContract;
  const passthroughVault = {
    seal: async (_channel: unknown, _key: string, value: string) => value,
    open: async (_channel: unknown, _key: string, value: string) => value,
  } as unknown as WhatsAppBaileysAuthVault;
  const adapter = {
    initialCredentials: async () => ({ registered: false, pairingCode: undefined }),
    serialize: async (value: unknown) => JSON.stringify(value),
    deserialize: async (value: string) => JSON.parse(value),
    hydrateSignalKey: async (_type: string, value: unknown) => value,
  } as unknown as WhatsAppBaileysAdapter;
  const store = await DatabaseWhatsAppBaileysAuthStore.create(
    channel, repository, passthroughVault, adapter, 'a'.repeat(32),
  );
  await store.updateCredentials({ pairingCode: '1234-5678' });
  assert.doesNotMatch(savedPlaintext, /1234-5678/u);
  assert.doesNotMatch(savedPlaintext, /pairingCode/u);
  assert.equal(store.state.creds.pairingCode, '1234-5678');
});

test('a late credential write from an expired lease cannot overwrite a newer generation', async () => {
  let activeOwner = 'a'.repeat(32);
  let savedRegistration: boolean | undefined;
  const repository = {
    loadCredentials: async () => undefined,
    saveCredentials: async (_channel: unknown, owner: string, serialized: string) => {
      if (owner !== activeOwner) throw new Error('lease generation expired');
      savedRegistration = (JSON.parse(serialized) as { registered?: boolean }).registered;
    },
    readSignalKeys: async () => new Map(),
    writeSignalKeys: async () => undefined,
    clearSignalKeys: async () => undefined,
  } as unknown as WhatsAppBaileysStateRepositoryContract;
  const passthroughVault = {
    seal: async (_channel: unknown, _key: string, value: string) => value,
    open: async (_channel: unknown, _key: string, value: string) => value,
  } as unknown as WhatsAppBaileysAuthVault;
  const adapter = {
    initialCredentials: async () => ({ registered: false }),
    serialize: async (value: unknown) => JSON.stringify(value),
    deserialize: async (value: string) => JSON.parse(value),
    hydrateSignalKey: async (_type: string, value: unknown) => value,
  } as unknown as WhatsAppBaileysAdapter;
  const oldStore = await DatabaseWhatsAppBaileysAuthStore.create(
    channel, repository, passthroughVault, adapter, activeOwner,
  );
  activeOwner = 'b'.repeat(32);
  const newStore = await DatabaseWhatsAppBaileysAuthStore.create(
    channel, repository, passthroughVault, adapter, activeOwner,
  );
  await assert.rejects(oldStore.updateCredentials({ registered: true }), /generation expired/u);
  await newStore.updateCredentials({ registered: false });
  assert.equal(savedRegistration, false);
});
