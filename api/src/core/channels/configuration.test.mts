import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient, QueryResult } from 'pg';
import { ChannelConfigurationService } from './configuration.ts';
import { InvalidNotificationError } from './errors.ts';
import { NotificationChannelDriverRegistry } from './registry.ts';
import { ChannelCredentialVault } from './credential-vault.ts';

const scope = { networkId: '3', platformAdmin: false, networkAdmin: true };
const input = {
  type: 'mail' as const,
  status: 'disabled' as const,
  driverKey: 'test.mail',
  name: 'Network mail',
  endpointUrl: 'https://provider.example/send',
  revision: '0',
};

test('represents an inherited Platform value with exact Network revision zero', async () => {
  const service = serviceWithResponses([{ rows: [configurationRow(null, '0', 'enabled')] }]);
  const result = await service.list(scope);
  assert.equal(result[0]?.source, 'platform');
  assert.equal(result[0]?.revision, '0');
  assert.equal(result[0]?.credentialConfigured, true);
});

test('creates the first exact override from inherited revision zero and preserves disabled as blocking state', async () => {
  const service = serviceWithResponses([
    { rows: [] },
    { rows: [] },
    { rows: [{ id: '8' }] },
    { rows: [] },
    { rows: [] },
    { rows: [] },
    { rows: [configurationRow('3', '1', 'disabled')] },
  ]);
  const result = await service.replace(scope, input);
  assert.equal(result.source, 'network');
  assert.equal(result.status, 'disabled');
  assert.equal(result.revision, '1');
});

test('rejects a stale exact override revision before mutating metadata', async () => {
  const service = serviceWithResponses([
    { rows: [] },
    { rows: [{
      id: '8', driver_key: 'core.http-json', status: 'enabled', revision: '4',
    }] },
  ]);
  await assert.rejects(
    service.replace(scope, { ...input, revision: '3' }),
    InvalidNotificationError,
  );
});

test('removes an exact override and returns to inherited Platform configuration', async () => {
  const service = serviceWithResponses([
    { rows: [] },
    { rows: [{ id: '8', driver_key: 'test.mail', status: 'disabled', revision: '4' }] },
    { rows: [], rowCount: 1 },
    { rows: [configurationRow(null, '0', 'enabled')] },
  ]);
  const result = await service.inherit(scope, 'mail', '4');
  assert.equal(result.source, 'platform');
  assert.equal(result.revision, '0');
  assert.equal(result.status, 'enabled');
});

test('rejects an enabled first override without a usable encrypted credential', async () => {
  const service = coreServiceWithResponses([
    { rows: [] },
    { rows: [] },
    { rows: [{ id: '8' }] },
    { rows: [] },
    { rows: [] },
    { rows: [] },
    { rows: [{
      ...configurationRow('3', '1', 'enabled'),
      driver_key: 'core.http-json', credential_ciphertext: null,
    }] },
  ]);
  await assert.rejects(service.replace(scope, {
    ...input, status: 'enabled', driverKey: 'core.http-json',
  }), /usable endpoint and credential/u);
});

test('rejects clearing the credential while an exact override remains enabled', async () => {
  const service = coreServiceWithResponses([
    { rows: [] },
    { rows: [{
      id: '8', driver_key: 'core.http-json', status: 'enabled', revision: '4',
    }] },
    { rows: [{ id: '8' }] },
    { rows: [] },
    { rows: [] },
    { rows: [] },
    { rows: [] },
    { rows: [{
      ...configurationRow('3', '5', 'enabled'),
      driver_key: 'core.http-json', credential_ciphertext: null,
    }] },
  ]);
  await assert.rejects(service.replace(scope, {
    ...input, status: 'enabled', driverKey: 'core.http-json', revision: '4', credential: null,
  }), /usable endpoint and credential/u);
});

test('reports a stored credential with a retired key as configured but unavailable', async () => {
  const writingEnvironment = secureEnvironment('old', Buffer.alloc(32, 2));
  const oldCiphertext = new ChannelCredentialVault(writingEnvironment).seal({
    id: '8', networkId: '3', channelKey: 'core.mail', type: 'mail',
    driverKey: 'core.http-json', metadata: {},
  }, 'old-secret');
  const readingEnvironment = secureEnvironment('current', Buffer.alloc(32, 7));
  const service = coreServiceWithResponses([{ rows: [{
    ...configurationRow('3', '2', 'enabled'),
    driver_key: 'core.http-json', credential_ciphertext: oldCiphertext,
  }] }], readingEnvironment);
  const result = await service.list(scope);
  assert.equal(result[0]?.credentialConfigured, true);
  assert.equal(result[0]?.available, false);
});

test('reports a package-owned driver unavailable after its module is disabled', async () => {
  const environment = secureEnvironment('current', Buffer.alloc(32, 7));
  const service = serviceWithResponses([{ rows: [{
    ...configurationRow('3', '2', 'enabled'), driver_key: 'test.mail', driver_active: false,
  }] }], environment);
  const result = await service.list(scope);
  assert.equal(result[0]?.available, false);
});

test('requires the exact allowlisted provider origin including a non-default port', async () => {
  const environment = secureEnvironment('current', Buffer.alloc(32, 7));
  const ciphertext = new ChannelCredentialVault(environment).seal({
    id: '8', networkId: '3', channelKey: 'core.mail', type: 'mail',
    driverKey: 'core.http-json', metadata: {},
  }, 'secret');
  const service = coreServiceWithResponses([{ rows: [{
    ...configurationRow('3', '2', 'enabled'),
    driver_key: 'core.http-json', endpoint_url: 'https://provider.example:8443/send',
    credential_ciphertext: ciphertext,
  }] }], environment);
  assert.equal((await service.list(scope))[0]?.available, false);
});

test('rejects direct configuration of a managed connection driver before any database mutation', async () => {
  let queries = 0;
  const drivers = new NotificationChannelDriverRegistry();
  drivers.register({
    key: 'test.managed', supportedTypes: ['mail'], configurationMode: 'managed',
    ready: () => true, send: async () => ({}),
  });
  const service = new ChannelConfigurationService(
    async (_context, operation) => operation({
      query: async () => { queries += 1; return { rows: [] } as unknown as QueryResult; },
    } as unknown as PoolClient),
    drivers.freeze(),
    secureEnvironment('current', Buffer.alloc(32, 7)),
  );
  assert.throws(
    () => service.replace(scope, { ...input, driverKey: 'test.managed', status: 'enabled' }),
    /managed through its connection workflow/u,
  );
  assert.equal(queries, 0);
});

test('rejects inheriting an enabled managed channel until its remote session is disconnected', async () => {
  let deletes = 0;
  const drivers = new NotificationChannelDriverRegistry();
  drivers.register({
    key: 'test.managed', supportedTypes: ['mail'], configurationMode: 'managed',
    ready: () => true, send: async () => ({}),
  });
  const responses = [
    { rows: [] },
    { rows: [{ id: '8', driver_key: 'test.managed', status: 'enabled', revision: '4' }] },
  ];
  const service = new ChannelConfigurationService(
    async (_context, operation) => operation({
      query: async (sql: string) => {
        if (/DELETE FROM channels/u.test(sql)) deletes += 1;
        return responses.shift() as QueryResult;
      },
    } as unknown as PoolClient),
    drivers.freeze(),
    secureEnvironment('current', Buffer.alloc(32, 7)),
  );
  await assert.rejects(
    service.inherit(scope, 'mail', '4'),
    /Disconnect the managed notification channel/u,
  );
  assert.equal(deletes, 0);
});

test('rejects replacing an enabled managed channel until its remote session is disconnected', async () => {
  let mutations = 0;
  const drivers = new NotificationChannelDriverRegistry();
  drivers.register({
    key: 'test.managed', supportedTypes: ['mail'], configurationMode: 'managed',
    ready: () => true, send: async () => ({}),
  });
  drivers.register({
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true, send: async () => ({}),
  });
  const responses = [
    { rows: [] },
    { rows: [{ id: '8', driver_key: 'test.managed', status: 'enabled', revision: '4' }] },
  ];
  const service = new ChannelConfigurationService(
    async (_context, operation) => operation({
      query: async (sql: string) => {
        if (/UPDATE channels|DELETE FROM channel_meta|INSERT INTO channel_meta/u.test(sql)) mutations += 1;
        return responses.shift() as QueryResult;
      },
    } as unknown as PoolClient),
    drivers.freeze(),
    secureEnvironment('current', Buffer.alloc(32, 7)),
  );
  await assert.rejects(
    service.replace(scope, { ...input, revision: '4' }),
    /Disconnect the managed notification channel/u,
  );
  assert.equal(mutations, 0);
});

test('configuration queries exclude runtime state and use nearest package lifecycle state', async () => {
  const queries: string[] = [];
  const inspectingService = new ChannelConfigurationService(
    async (_context, operation) => operation({
      query: async (sql: string) => {
        queries.push(sql);
        return { rows: [configurationRow('3', '2', 'enabled')] } as unknown as QueryResult;
      },
    } as unknown as PoolClient),
    (() => {
      const drivers = new NotificationChannelDriverRegistry();
      drivers.register({ key: 'test.mail', supportedTypes: ['mail'], ready: () => true, send: async () => ({}) });
      return drivers.freeze();
    })(),
    secureEnvironment('current', Buffer.alloc(32, 7)),
  );
  await inspectingService.list(scope);
  assert.match(queries[0] ?? '', /meta\.meta_key NOT LIKE 'state\.%'/u);
  assert.match(queries[0] ?? '', /effective_network_package_status\(/u);
  assert.match(queries[0] ?? '', /SPLIT_PART\(scoped\.driver_key, '\.', 1\)/u);
});

function serviceWithResponses(
  responses: Array<{ rows: unknown[]; rowCount?: number }>,
  environment: NodeJS.ProcessEnv = secureEnvironment('current', Buffer.alloc(32, 7)),
) {
  const drivers = new NotificationChannelDriverRegistry();
  drivers.register({
    key: 'test.mail', supportedTypes: ['mail'], ready: () => true, send: async () => ({}),
  });
  return new ChannelConfigurationService(
    async (_context, operation) => operation({
      query: async () => responses.shift() as QueryResult,
    } as unknown as PoolClient),
    drivers.freeze(),
    environment,
  );
}

function coreServiceWithResponses(
  responses: Array<{ rows: unknown[]; rowCount?: number }>,
  environment = secureEnvironment('current', Buffer.alloc(32, 7)),
) {
  return new ChannelConfigurationService(
    async (_context, operation) => operation({
      query: async () => responses.shift() as QueryResult,
    } as unknown as PoolClient),
    undefined,
    environment,
  );
}

function secureEnvironment(keyId: string, key: Buffer): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'production',
    NOTIFICATION_CREDENTIAL_KEYS: JSON.stringify({ [keyId]: key.toString('base64url') }),
    NOTIFICATION_CREDENTIAL_CURRENT_KEY: keyId,
    NOTIFICATION_PAYLOAD_KEYS: JSON.stringify({ current: Buffer.alloc(32, 9).toString('base64url') }),
    NOTIFICATION_PAYLOAD_CURRENT_KEY: 'current',
    NOTIFICATION_PROVIDER_ORIGINS: 'https://provider.example',
  };
}

function configurationRow(
  networkId: string | null,
  revision: string,
  status: 'enabled' | 'disabled',
) {
  return {
    id: networkId === null ? '1' : '8', network_id: networkId, channel_type: 'mail',
    driver_key: 'test.mail', name: networkId === null ? 'Platform mail' : 'Network mail',
    status, sender_identity: null, revision,
    endpoint_url: 'https://provider.example/send', timeout_ms: '4000',
    credential_ciphertext: 'sealed-test-value',
    driver_active: true,
  };
}
