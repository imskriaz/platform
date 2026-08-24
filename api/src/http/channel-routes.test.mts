import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthSession } from '@alumnicommons/api-client';
import { NotificationRevisionConflictError } from '../core/channels/index.ts';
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
  surface: 'member',
  access_mode: 'public',
  origin: 'http://network.localhost:3000',
  path_prefix: '/',
};

const platformURL = 'http://platform.localhost:3000';
const platformTenant: TenantContext = {
  ...tenant,
  network_id: '1',
  site_id: '1',
  site_name: 'Platform',
  url: platformURL,
  origin: platformURL,
};

const networkAdminSession: AuthSession = {
  authenticated: true,
  expires_at: '2026-08-23T12:00:00.000Z',
  user: {
    id: '11',
    email: 'network-admin@example.test',
    display_name: 'Network Admin',
    platform_admin: false,
    network_role: 'network_admin',
    network_member: true,
  },
};

const platformAdminSession: AuthSession = {
  authenticated: true,
  expires_at: '2026-08-23T12:00:00.000Z',
  user: {
    id: '1',
    email: 'platform-admin@example.test',
    display_name: 'Platform Admin',
    platform_admin: true,
    network_member: true,
  },
};

const previousPlatformURL = process.env.PLATFORM_URL;
test.before(() => {
  process.env.PLATFORM_URL = platformURL;
});
test.after(() => {
  if (previousPlatformURL === undefined) delete process.env.PLATFORM_URL;
  else process.env.PLATFORM_URL = previousPlatformURL;
});

const configuration = {
  type: 'mail' as const,
  source: 'platform' as const,
  status: 'enabled' as const,
  driverKey: 'core.http-json',
  name: 'Transactional mail',
  senderIdentity: 'AlumniCommons',
  endpointUrl: 'https://notify.example.test/send',
  credentialConfigured: true,
  available: true,
  timeoutMs: 1000,
  revision: '0',
};

function runtimeWith(
  overrides: Partial<{
    list: (...arguments_: never[]) => Promise<unknown>;
    replace: (...arguments_: never[]) => Promise<unknown>;
    inherit: (...arguments_: never[]) => Promise<unknown>;
  }> = {},
  session: AuthSession = networkAdminSession,
) {
  return {
    authentication: { session: async () => session },
    channelConfigurations: {
      list: async () => [configuration],
      replace: async () => configuration,
      inherit: async () => configuration,
      ...overrides,
    },
  } as never;
}

test('lists effective Network channels without exposing credential material or key references', async () => {
  let receivedScope: unknown;
  const response = await routeAdminOperation(
    'listNetworkChannels',
    new Request('http://network.localhost:3000/api/v1/admin/network/channels'),
    tenant,
    {},
    runtimeWith({
      list: async (scope: never) => {
        receivedScope = scope;
        return [configuration];
      },
    }),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(receivedScope, { networkId: '7', platformAdmin: false, networkAdmin: true });
  const body = await response.json();
  assert.deepEqual(body, [{
    channel_type: 'mail',
    source: 'platform',
    status: 'enabled',
    driver_key: 'core.http-json',
    name: 'Transactional mail',
    sender_identity: 'AlumniCommons',
    endpoint_url: 'https://notify.example.test/send',
    credential_configured: true,
    available: true,
    timeout_ms: 1000,
    revision: '0',
    connection_providers: [],
  }]);
  assert.equal(JSON.stringify(body).includes('TOKEN'), false);
  assert.equal(JSON.stringify(body).includes('credential"'), false);
});

test('creates the first exact Network override from revision zero with a write-only credential', async () => {
  let receivedInput: unknown;
  const saved = { ...configuration, source: 'network' as const, revision: '1' };
  const response = await routeAdminOperation(
    'updateNetworkChannel',
    new Request('http://network.localhost:3000/api/v1/admin/network/channels/mail', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'enabled',
        driver_key: 'core.http-json',
        name: 'Transactional mail',
        endpoint_url: 'https://notify.example.test/send',
        timeout_ms: 1000,
        credential: 'write-only-secret',
        revision: '0',
      }),
    }),
    tenant,
    { channelType: 'mail' },
    runtimeWith({
      replace: async (_scope: never, input: never) => {
        receivedInput = input;
        return saved;
      },
    }),
  );

  assert.equal(response.status, 200);
  assert.deepEqual(receivedInput, {
    type: 'mail',
    status: 'enabled',
    driverKey: 'core.http-json',
    name: 'Transactional mail',
    endpointUrl: 'https://notify.example.test/send',
    timeoutMs: 1000,
    credential: 'write-only-secret',
    revision: '0',
  });
  assert.equal(JSON.stringify(await response.json()).includes('write-only-secret'), false);
});

test('clears a credential only through explicit null and rejects empty secrets', async () => {
  let receivedInput: unknown;
  const valid = await routeAdminOperation(
    'updateNetworkChannel',
    new Request('http://network.localhost:3000/api/v1/admin/network/channels/sms', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'disabled', driver_key: 'core.http-json', name: 'SMS', credential: null, revision: '2',
      }),
    }),
    tenant,
    { channelType: 'sms' },
    runtimeWith({
      replace: async (_scope: never, input: never) => {
        receivedInput = input;
        return { ...configuration, type: 'sms', status: 'disabled', source: 'network', revision: '3' };
      },
    }),
  );
  assert.equal(valid.status, 200);
  assert.equal((receivedInput as { credential?: unknown }).credential, null);

  const empty = await routeAdminOperation(
    'updateNetworkChannel',
    new Request('http://network.localhost:3000/api/v1/admin/network/channels/sms', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'disabled', driver_key: 'core.http-json', name: 'SMS', credential: '   ', revision: '3',
      }),
    }),
    tenant,
    { channelType: 'sms' },
    runtimeWith(),
  );
  assert.equal(empty.status, 400);
});

test('reverts an exact Network override to inheritance and maps stale revisions to 409', async () => {
  let received: unknown;
  const inherited = await routeAdminOperation(
    'deleteNetworkChannel',
    new Request('http://network.localhost:3000/api/v1/admin/network/channels/mail?revision=4', { method: 'DELETE' }),
    tenant,
    { channelType: 'mail' },
    runtimeWith({
      inherit: async (scope: never, type: never, revision: never) => {
        received = { scope, type, revision };
        return configuration;
      },
    }),
  );
  assert.equal(inherited.status, 200);
  assert.deepEqual(received, {
    scope: { networkId: '7', platformAdmin: false, networkAdmin: true },
    type: 'mail',
    revision: '4',
  });

  const stale = await routeAdminOperation(
    'deleteNetworkChannel',
    new Request('http://network.localhost:3000/api/v1/admin/network/channels/mail?revision=3', { method: 'DELETE' }),
    tenant,
    { channelType: 'mail' },
    runtimeWith({ inherit: async () => { throw new NotificationRevisionConflictError(); } }),
  );
  assert.equal(stale.status, 409);
  assert.deepEqual(await stale.json(), {
    error: { code: 'revision_conflict', message: 'The channel settings changed. Refresh and try again.' },
  });
});

test('denies Platform channel administration to a Network administrator', async () => {
  let listed = false;
  const response = await routeAdminOperation(
    'listPlatformChannels',
    new Request('http://network.localhost:3000/api/v1/admin/platform/channels'),
    tenant,
    {},
    runtimeWith({ list: async () => { listed = true; return []; } }),
  );

  assert.equal(response.status, 403);
  assert.equal(listed, false);
});

test('denies Platform channel GET and PUT from a different Site', async () => {
  let calls = 0;
  const runtime = runtimeWith({
    list: async () => { calls += 1; return []; },
    replace: async () => { calls += 1; return configuration; },
  }, platformAdminSession);

  const listed = await routeAdminOperation(
    'listPlatformChannels',
    new Request('http://network.localhost:3000/api/v1/admin/platform/channels'),
    tenant,
    {},
    runtime,
  );
  const updated = await routeAdminOperation(
    'updatePlatformChannel',
    platformChannelUpdateRequest('http://network.localhost:3000'),
    tenant,
    { channelType: 'mail' },
    runtime,
  );

  assert.equal(listed.status, 403);
  assert.equal(updated.status, 403);
  assert.equal(calls, 0);
});

test('allows Platform channel GET and PUT through an alias of the configured Platform Site', async () => {
  let calls = 0;
  const aliasTenant = {
    ...platformTenant,
    origin: 'http://platform-alias.localhost:3000',
  };
  const runtime = runtimeWith({
    list: async () => { calls += 1; return [configuration]; },
    replace: async () => { calls += 1; return configuration; },
  }, platformAdminSession);

  const listed = await routeAdminOperation(
    'listPlatformChannels',
    new Request('http://platform-alias.localhost:3000/api/v1/admin/platform/channels'),
    aliasTenant,
    {},
    runtime,
  );
  const updated = await routeAdminOperation(
    'updatePlatformChannel',
    platformChannelUpdateRequest('http://platform-alias.localhost:3000'),
    aliasTenant,
    { channelType: 'mail' },
    runtime,
  );

  assert.equal(listed.status, 200);
  assert.equal(updated.status, 200);
  assert.equal(calls, 2);
});

test('allows Platform channel GET and PUT on the configured root Site', async () => {
  let calls = 0;
  const runtime = runtimeWith({
    list: async () => { calls += 1; return [configuration]; },
    replace: async () => { calls += 1; return configuration; },
  }, platformAdminSession);

  const listed = await routeAdminOperation(
    'listPlatformChannels',
    new Request(`${platformURL}/api/v1/admin/platform/channels`),
    platformTenant,
    {},
    runtime,
  );
  const updated = await routeAdminOperation(
    'updatePlatformChannel',
    platformChannelUpdateRequest(platformURL),
    platformTenant,
    { channelType: 'mail' },
    runtime,
  );

  assert.equal(listed.status, 200);
  assert.equal(updated.status, 200);
  assert.equal(calls, 2);
});

function platformChannelUpdateRequest(origin: string): Request {
  return new Request(`${origin}/api/v1/admin/platform/channels/mail`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      status: 'enabled',
      driver_key: 'core.http-json',
      name: 'Transactional mail',
      endpoint_url: 'https://notify.example.test/send',
      revision: '1',
    }),
  });
}
