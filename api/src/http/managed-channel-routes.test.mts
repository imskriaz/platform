import assert from 'node:assert/strict';
import test from 'node:test';
import { ManagedChannelConnectionError } from '@alumnicommons/notification-contracts';
import { routeManagedChannelConnectionOperation } from './managed-channel-routes.ts';

const tenant = {
  network_id: '7', network_name: 'Network', site_id: '9', site_name: 'Site', site_icon_url: null,
  url: 'http://network.localhost:3000', scope: 'site', surface: 'member', access_mode: 'public',
  origin: 'http://network.localhost:3000', path_prefix: '/',
} as const;

function runtime(provider: Record<string, unknown>) {
  return {
    authentication: {
      session: async () => ({
        authenticated: true,
        user: {
          id: '3', email: 'admin@example.test', display_name: 'Admin', platform_admin: false,
          network_role: 'network_admin', network_member: true,
        },
      }),
    },
    channelConfigurations: {
      list: async () => [{ id: '12', type: 'whatsapp' }],
    },
    channelConnections: {
      resolve: (providerKey: string) => {
        assert.equal(providerKey, 'community-provider.web');
        return provider;
      },
    },
  } as never;
}

const parameters = { channelId: '12', providerKey: 'community-provider.web' };

test('returns safe generic status without exposing an ephemeral artifact', async () => {
  const response = await routeManagedChannelConnectionOperation(
    'getNetworkManagedChannelConnection',
    new Request('http://network.localhost:3000/api/v1/admin/network/channels/12/connections/community-provider.web'),
    tenant,
    parameters,
    runtime({
      status: async () => ({
        channelId: '12', status: 'awaiting_artifact', source: 'network', sourceNetworkId: '7',
        available: true, revision: '4', artifactKind: 'qr', artifact: 'must-not-leak',
        expiresAt: '2030-01-01T00:01:00.000Z', pollAfterMs: 2_000,
      }),
    }),
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.equal(body.status, 'awaiting_artifact');
  assert.equal(body.artifact_kind, 'qr');
  assert.equal(JSON.stringify(body).includes('must-not-leak'), false);
});

test('returns the bounded artifact only from start', async () => {
  let received: unknown;
  const response = await routeManagedChannelConnectionOperation(
    'startNetworkManagedChannelConnection',
    new Request('http://network.localhost:3000/api/v1/admin/network/channels/12/connections/community-provider.web', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ artifact_kind: 'pairing_code', recipient: '+8801712345678', revision: '4' }),
    }),
    tenant,
    parameters,
    runtime({
      start: async (_scope: unknown, input: unknown) => {
        received = input;
        return {
          channelId: '12', status: 'awaiting_artifact', source: 'network', sourceNetworkId: '7',
          available: true, revision: '5', artifactKind: 'pairing_code', artifact: 'ABCD-1234',
          expiresAt: '2030-01-01T00:01:00.000Z', pollAfterMs: 2_000,
        };
      },
    }),
  );
  assert.equal(response.status, 200);
  assert.deepEqual(received, { artifactKind: 'pairing_code', recipient: '+8801712345678', revision: '4' });
  assert.deepEqual((await response.json()).artifact, { kind: 'pairing_code', value: 'ABCD-1234' });
});

test('maps provider conflicts without exposing provider details', async () => {
  const response = await routeManagedChannelConnectionOperation(
    'startNetworkManagedChannelConnection',
    new Request('http://network.localhost:3000/api/v1/admin/network/channels/12/connections/community-provider.web', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ artifact_kind: 'qr', revision: '4' }),
    }),
    tenant,
    parameters,
    runtime({ start: async () => { throw new ManagedChannelConnectionError('connection_conflict', 'secret'); } }),
  );
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.error.code, 'managed_connection_conflict');
  assert.equal(JSON.stringify(body).includes('secret'), false);
});
