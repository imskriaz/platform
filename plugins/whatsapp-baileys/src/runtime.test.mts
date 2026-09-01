import assert from 'node:assert/strict';
import test from 'node:test';
import { whatsappBaileysRuntime } from './runtime.ts';
import type { PluginCredentialVault } from '@platform/notification-contracts';

const credentialVault = {} as PluginCredentialVault;

test('registration scopes sharing one host vault share one bounded runtime', () => {
  const first = whatsappBaileysRuntime({
    runTransaction: async () => { throw new Error('first transaction'); },
    credentialVault,
  });
  const second = whatsappBaileysRuntime({
    runTransaction: async () => { throw new Error('second transaction'); },
    credentialVault,
  });
  const separate = whatsappBaileysRuntime({
    runTransaction: async () => { throw new Error('separate transaction'); },
    credentialVault: {} as PluginCredentialVault,
  });

  assert.strictEqual(first, second);
  assert.notStrictEqual(first, separate);
});
