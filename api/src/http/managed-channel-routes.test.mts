import assert from 'node:assert/strict';
import test from 'node:test';
import { ManagedChannelConnectionError } from '@platform/notification-contracts';
import { routeManagedChannelConnectionOperation } from './managed-channel-routes.ts';

const tenant = {
  network_id: '7', network_name: 'Network', site_id: '9', site_name: 'Site', site_icon_url: null,
  url: 'http://network.localhost:3000', scope: 'site', status: 'public',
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
      recover: async (providerKey: string, scope: unknown) => {
        assert.equal(providerKey, 'community-provider.web');
        return (provider.recover as (scope: unknown) => Promise<unknown>)(scope);
      },
      resolve: (providerKey: string) => {
        assert.equal(providerKey, 'community-provider.web');
        return { artifactKinds: ['qr', 'pairing_code'], ...provider };
      },
    },
  } as never;
}

const parameters = { channelId: '12', providerKey: 'community-provider.web' };

const artifactStatus = { channelId: '12', status: 'awaiting_artifact', source: 'network', sourceNetworkId: '7',
  available: true, revision: '5', artifactKind: 'qr', artifact: 'private-artifact',
  expiresAt: '2030-01-01T00:01:00.000Z', pollAfterMs: 2_000 };

function connectionRequest(method = 'GET') {
  return new Request(`http://network.localhost:3000/api/v1/admin/network/channels/12/connections/community-provider.web${method === 'DELETE' ? '?revision=4' : ''}`, {
    method, ...(method === 'POST' ? { headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ artifact_kind: 'qr', revision: '4' }) } : {}),
  });
}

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

test('rejects malformed and wrong-channel provider reads without leaking artifacts', async () => {
  for (const change of [{ channelId: '13' }, { channelId: 'invalid' }, { revision: '01' },
    { pollAfterMs: 999 }, { sourceNetworkId: undefined }, { expiresAt: 'invalid' }, { available: 'true' }]) {
    const response = await routeManagedChannelConnectionOperation('getNetworkManagedChannelConnection',
      connectionRequest(), tenant, parameters, runtime({ status: async () => ({ ...artifactStatus, ...change }) }));
    assert.equal(response.status, 503);
    assert.equal(JSON.stringify(await response.json()).includes('private-artifact'), false);
  }
});

test('inherited status remains readable with revision zero and without its artifact', async () => {
  const response = await routeManagedChannelConnectionOperation('getNetworkManagedChannelConnection',
    connectionRequest(), tenant, parameters, runtime({ status: async () => ({ ...artifactStatus, source: 'platform', sourceNetworkId: undefined }) }));
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.inherited, true);
  assert.equal(result.revision, '0');
  assert.equal(result.artifact, undefined);
});

test('start rejects expired, partial, wrong-kind and nonlocal mutation results', async () => {
  for (const change of [{ available: false }, { revision: '0' }, { sourceNetworkId: '8' },
    { source: 'platform', sourceNetworkId: undefined }, { artifactKind: 'pairing_code' },
    { expiresAt: '2020-01-01T00:01:00.000Z' }, { pollAfterMs: undefined }, { artifact: undefined }]) {
    const response = await routeManagedChannelConnectionOperation('startNetworkManagedChannelConnection',
      connectionRequest('POST'), tenant, parameters, runtime({ start: async () => ({ ...artifactStatus, ...change }) }));
    assert.equal(response.status, 503);
    assert.equal(JSON.stringify(await response.json()).includes('private-artifact'), false);
  }
});

test('start can return a newly created local override channel', async () => {
  const response = await routeManagedChannelConnectionOperation('startNetworkManagedChannelConnection',
    connectionRequest('POST'), tenant, parameters, runtime({ start: async () => ({ ...artifactStatus, channelId: '13' }) }));
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.channel_id, '13');
  assert.equal(result.inherited, false);
});

test('start publishes an exact connected result when connection completes before artifact', async () => {
  const response = await routeManagedChannelConnectionOperation('startNetworkManagedChannelConnection',
    connectionRequest('POST'), tenant, parameters, runtime({ start: async () => ({
      channelId: '13', status: 'connected', source: 'network', sourceNetworkId: '7',
      available: true, revision: '6', artifactKind: 'qr',
      expiresAt: artifactStatus.expiresAt, pollAfterMs: 2_000, extraSecret: 'not-public',
    }) }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    channel_id: '13', status: 'connected', source: 'network', inherited: false, available: true, revision: '6',
  });
});

test('connected start rejects unavailable, inherited, malformed and zero-revision results', async () => {
  const connected = { channelId: '12', status: 'connected', source: 'network', sourceNetworkId: '7', available: true, revision: '6' };
  for (const change of [{ available: false }, { revision: '0' }, { sourceNetworkId: '8' },
    { source: 'platform', sourceNetworkId: undefined }, { channelId: 'invalid' }, { revision: '01' }, { artifact: 'secret' }]) {
    const response = await routeManagedChannelConnectionOperation('startNetworkManagedChannelConnection',
      connectionRequest('POST'), tenant, parameters, runtime({ start: async () => ({ ...connected, ...change }) }));
    assert.equal(response.status, 503);
    assert.equal(JSON.stringify(await response.json()).includes('secret'), false);
  }
});

test('unsupported artifacts are rejected before invoking the provider', async () => {
  let calls = 0;
  const response = await routeManagedChannelConnectionOperation('startNetworkManagedChannelConnection',
    connectionRequest('POST'), tenant, parameters, runtime({ artifactKinds: ['pairing_code'],
      start: async () => { calls += 1; return artifactStatus; } }));
  assert.equal(response.status, 400);
  assert.equal(calls, 0);
});

test('disconnect requires exact local available channel and confirmed result shape', async () => {
  const disconnected = { channelId: '12', status: 'disconnected', source: 'network', sourceNetworkId: '7',
    available: true, revision: '5', remoteDisconnectConfirmed: false };
  for (const change of [{ channelId: '13' }, { revision: '0' }, { available: false },
    { sourceNetworkId: '8' }, { source: 'platform', sourceNetworkId: undefined }, { remoteDisconnectConfirmed: undefined }]) {
    const response = await routeManagedChannelConnectionOperation('disconnectNetworkManagedChannelConnection',
      connectionRequest('DELETE'), tenant, parameters, runtime({ disconnect: async () => ({ ...disconnected, ...change }) }));
    assert.equal(response.status, 503);
  }
  const response = await routeManagedChannelConnectionOperation('disconnectNetworkManagedChannelConnection',
    connectionRequest('DELETE'), tenant, parameters, runtime({ disconnect: async () => disconnected }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).remote_disconnect_confirmed, false);
});

test('recovery returns authorized live material with no revision/recipient or new start', async () => {
  let recoveries = 0;
  const response = await routeManagedChannelConnectionOperation('recoverNetworkManagedChannelConnection',
    new Request('http://network.localhost:3000/api/v1/admin/network/channels/12/connections/community-provider.web/recover', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    }), tenant, parameters, runtime({
      recover: async (scope: { requesterUserId: string; channelId: string }) => {
        recoveries += 1; assert.equal(scope.requesterUserId, '3'); assert.equal(scope.channelId, '12');
        return { ...artifactStatus, channelId: '13' };
      },
      start: async () => { throw new Error('recovery must not start'); },
    }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('pragma'), 'no-cache');
  assert.equal((await response.json()).channel_id, '13');
  assert.equal(recoveries, 1);
});

test('recovery rejects extra body fields, malformed bodies and queries before invocation', async () => {
  let calls = 0;
  for (const invalid of [{ body: '{"revision":"4"}', suffix: '' }, { body: '[]', suffix: '' },
    { body: '{', suffix: '' }, { body: '{}', suffix: '?recipient=private' }, { body: '{"requesterUserId":"4"}', suffix: '' }]) {
    const response = await routeManagedChannelConnectionOperation('recoverNetworkManagedChannelConnection',
      new Request(`http://network.localhost:3000/api/v1/admin/network/channels/12/connections/community-provider.web/recover${invalid.suffix}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: invalid.body,
      }), tenant, parameters, runtime({ recover: async () => { calls += 1; return artifactStatus; } }));
    assert.equal(response.status, 400);
  }
  assert.equal(calls, 0);
});

test('recovery denies stale or inherited results and sanitizes dependency failure', async () => {
  for (const change of [{ source: 'platform', sourceNetworkId: undefined }, { sourceNetworkId: '8' },
    { revision: '0' }, { expiresAt: new Date(0).toISOString() }, { artifact: undefined }]) {
    const response = await routeManagedChannelConnectionOperation('recoverNetworkManagedChannelConnection',
      new Request('http://network.localhost:3000/recover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }),
      tenant, parameters, runtime({ recover: async () => ({ ...artifactStatus, ...change }) }));
    assert.equal(response.status, 503);
    assert.equal(JSON.stringify(await response.json()).includes('private-artifact'), false);
  }
});
