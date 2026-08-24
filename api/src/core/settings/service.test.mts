import assert from 'node:assert/strict';
import test from 'node:test';
import type { UpdateNetworkSettingsInput } from './types.ts';
import { NetworkSettingsRevisionConflictError } from './errors.ts';
import { SettingsService } from './service.ts';

const tenant = { network_id: '3', site_id: '4', network_admin: true };

test('normalizes and forwards a revision-safe Network settings update', async () => {
  let received: UpdateNetworkSettingsInput | undefined;
  const service = new SettingsService({
    updateNetwork: async (_tenant: unknown, input: UpdateNetworkSettingsInput) => {
      received = input;
      return { ...input, revision: '9' };
    },
  } as never);

  const result = await service.updateNetwork(tenant, {
    network_name: ' Network ', phone: '', locale: 'en', timezone: 'UTC', revision: '8',
  });

  assert.deepEqual(received, {
    network_name: 'Network', phone: '', locale: 'en', timezone: 'UTC', revision: '8',
  });
  assert.equal(result.revision, '9');
});

test('preserves the typed stale-revision error from the settings store', async () => {
  const service = new SettingsService({
    updateNetwork: async () => {
      throw new NetworkSettingsRevisionConflictError();
    },
  } as never);

  await assert.rejects(
    () => service.updateNetwork(tenant, {
      network_name: 'Network', phone: '', locale: 'en', timezone: 'UTC', revision: '8',
    }),
    NetworkSettingsRevisionConflictError,
  );
});
