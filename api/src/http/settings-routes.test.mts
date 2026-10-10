import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthSession, UpdateNetworkSettingsInput } from '@platform/api-client';
import { NetworkSettingsRevisionConflictError } from '../core/settings/index.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { routeAdminOperation } from './admin-routes.ts';

const tenant: TenantContext = {
  network_id: '7',
  network_name: 'Network',
  site_id: '9',
  site_name: 'Site',
  site_icon_url: null,
  url: 'http://network.localhost:3000',
  scope: 'site',
  status: 'public',
  origin: 'http://network.localhost:3000',
  path_prefix: '/',
};

const session: AuthSession = {
  authenticated: true,
  expires_at: new Date(Date.now() + 60_000).toISOString(),
  user: {
    id: '11',
    email: 'network-admin@example.test',
    display_name: 'Network Admin',
    platform_admin: false,
    network_role: 'network_admin',
    network_member: true,
  },
};

function runtimeWith(updateNetwork: (tenant: unknown, input: UpdateNetworkSettingsInput) => Promise<unknown>) {
  return {
    authentication: { session: async () => session },
    authorization: { allowed: async () => true },
    settings: { updateNetwork },
  } as never;
}

function updateRequest() {
  return new Request('http://network.localhost:3000/api/v1/admin/network/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      network_name: 'Network',
      phone: '',
      locale: 'en',
      timezone: 'UTC',
      revision: '4',
    }),
  });
}

test('passes the Network settings revision to the settings service', async () => {
  let receivedInput: unknown;
  const response = await routeAdminOperation(
    'updateNetworkSettings',
    updateRequest(),
    tenant,
    {},
    runtimeWith(async (_tenant, input) => {
      receivedInput = input;
      return { ...input, revision: '5' };
    }),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(receivedInput, {
    network_name: 'Network', phone: '', locale: 'en', timezone: 'UTC', revision: '4',
  });
  assert.equal((await response.json()).revision, '5');
});

test('maps a stale Network settings revision to an actionable conflict', async () => {
  const response = await routeAdminOperation(
    'updateNetworkSettings',
    updateRequest(),
    tenant,
    {},
    runtimeWith(async () => {
      throw new NetworkSettingsRevisionConflictError();
    }),
  );

  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    error: {
      code: 'revision_conflict',
      message: 'The Network settings changed. Load the latest settings and try again.',
    },
  });
});
