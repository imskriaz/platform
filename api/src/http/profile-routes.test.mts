import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthSession } from '@platform/api-client';
import { ProfileInactiveError } from '../plugins/profile/index.ts';
import type { TenantContext } from '../core/tenancy/resolver.ts';
import { routeAdminOperation } from './admin-routes.ts';

const tenant: TenantContext = {
  network_id: '7', network_name: 'Network', site_id: '9', site_name: 'Site',
  site_icon_url: null, url: 'http://network.localhost:3000', scope: 'site', status: 'public',
  origin: 'http://network.localhost:3000', path_prefix: '/',
};

const session: AuthSession = {
  authenticated: true,
  expires_at: new Date(Date.now() + 60_000).toISOString(),
  user: {
    id: '11', email: 'network-admin@example.test', display_name: 'Network Admin',
    platform_admin: false, network_role: 'network_admin', network_member: true,
  },
};

test('every inactive Profile route fails closed before fields or types are read or mutated', async () => {
  let serviceCalls = 0;
  const scopes: unknown[] = [];
  const runtime = {
    authentication: { session: async () => session },
    profileActivation: { assertActive: async (scope: unknown) => {
      scopes.push(scope);
      throw new ProfileInactiveError();
    } },
    profileFields: new Proxy({}, { get: () => async () => { serviceCalls += 1; } }),
    memberTypes: new Proxy({}, { get: () => async () => { serviceCalls += 1; } }),
    authorization: { allowed: async () => true },
  } as never;

  const operations = [
    ['getPlatformProfileFields', { scopeType: 'platform' }],
    ['updatePlatformProfileFields', { scopeType: 'platform' }],
    ['listPlatformMemberTypes', { scopeType: 'platform' }],
    ['updatePlatformMemberType', { scopeType: 'platform' }],
    ['deletePlatformMemberType', { scopeType: 'platform' }],
    ['getNetworkProfileFields', { scopeType: 'network', networkId: '7' }],
    ['updateNetworkProfileFields', { scopeType: 'network', networkId: '7' }],
    ['listNetworkMemberTypes', { scopeType: 'network', networkId: '7' }],
    ['updateNetworkMemberType', { scopeType: 'network', networkId: '7' }],
    ['deleteNetworkMemberType', { scopeType: 'network', networkId: '7' }],
    ['assignNetworkUserMemberType', { scopeType: 'network', networkId: '7' }],
  ] as const;
  for (const [operationId] of operations) {
    const response = await routeAdminOperation(
      operationId,
      new Request('http://network.localhost:3000/api/v1/admin/network/profile'),
      tenant,
      {},
      runtime,
    );
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      error: { code: 'not_found', message: 'Profiles are not active for this Network.' },
    });
  }
  assert.equal(serviceCalls, 0);
  assert.deepEqual(scopes, operations.map(([, scope]) => scope));
});
