import assert from 'node:assert/strict';
import test from 'node:test';
import { NotificationSendFailedError } from '@platform/notification-contracts';
import {
  HttpJsonNotificationDriver, isGlobalAddress, isRetryableProviderNetworkError, resolveProviderAddresses,
} from './http-driver.ts';
import { ChannelCredentialVault } from './credential-vault.ts';

const message = {
  idempotencyKey: 'test.mail.1', type: 'mail' as const, to: 'member@example.com',
  from: 'hello@example.com', subject: 'Hello', body: 'Message',
};
const credentialEnvironment = {
  NOTIFICATION_CREDENTIAL_KEYS: JSON.stringify({ current: Buffer.alloc(32, 7).toString('base64url') }),
  NOTIFICATION_CREDENTIAL_CURRENT_KEY: 'current',
  NOTIFICATION_PROVIDER_ORIGINS: 'https://provider.example',
  NODE_ENV: 'production',
};

test('uses a bounded JSON request without exposing provider credentials in the payload', async () => {
  let request: Request | undefined;
  const driver = new HttpJsonNotificationDriver(async (input, init) => {
    request = new Request(input, init);
    return new Response(null, { status: 202, headers: { 'x-message-id': 'remote-1' } });
  }, credentialEnvironment);
  const configuredChannel = {
    id: '1', networkId: '3', channelKey: 'core.mail', type: 'mail' as const,
    driverKey: 'core.http-json', metadata: {} as Record<string, string | number | boolean>,
  };
  configuredChannel.metadata.credential_ciphertext = new ChannelCredentialVault(credentialEnvironment)
    .seal(configuredChannel, 'secret-token');
  configuredChannel.metadata.endpoint_url = 'https://provider.example/send';
  configuredChannel.metadata.timeout_ms = 500;
  const result = await driver.send({
    ...configuredChannel,
  }, message);

  assert.equal(result.providerMessageId, 'remote-1');
  assert.equal(request?.headers.get('authorization'), 'Bearer secret-token');
  assert.equal(request?.headers.get('idempotency-key'), 'test.mail.1');
  assert.doesNotMatch(await request?.text() ?? '', /secret-token/u);
});

test('delivers push title, action path, and device token through the shared provider boundary', async () => {
  let payload: unknown;
  const driver = new HttpJsonNotificationDriver(async (_input, init) => {
    payload = JSON.parse(String(init?.body));
    return new Response(null, { status: 202, headers: { 'x-message-id': 'push-1' } });
  }, credentialEnvironment);
  const channel = {
    id: '4', networkId: '3', channelKey: 'core.push', type: 'push' as const,
    driverKey: 'core.http-json', metadata: {} as Record<string, string | number | boolean>,
  };
  channel.metadata.credential_ciphertext = new ChannelCredentialVault(credentialEnvironment).seal(channel, 'secret-token');
  channel.metadata.endpoint_url = 'https://provider.example/send';
  assert.deepEqual(await driver.send(channel, {
    idempotencyKey: 'test.push.1', type: 'push', to: 'device-token',
    subject: 'New reply', body: 'Someone replied to your comment.', actionPath: '/posts/12',
  }), { providerMessageId: 'push-1' });
  assert.deepEqual(payload, {
    type: 'push', to: 'device-token', subject: 'New reply',
    action_path: '/posts/12', body: 'Someone replied to your comment.',
  });
});

test('classifies provider overload as retryable and rejects insecure public endpoints', async () => {
  const overloaded = new HttpJsonNotificationDriver(
    async () => new Response(null, { status: 503 }),
    credentialEnvironment,
  );
  const smsChannel = {
    id: '1', networkId: '3', channelKey: 'core.sms', type: 'sms' as const,
    driverKey: 'core.http-json', metadata: {} as Record<string, string | number | boolean>,
  };
  smsChannel.metadata.credential_ciphertext = new ChannelCredentialVault(credentialEnvironment)
    .seal(smsChannel, 'secret-token');
  smsChannel.metadata.endpoint_url = 'https://provider.example/send';
  await assert.rejects(
    overloaded.send(smsChannel, { ...message, type: 'sms', to: '+8801700000000', subject: undefined }),
    (error: unknown) => error instanceof NotificationSendFailedError && error.retryable,
  );

  await assert.rejects(
    overloaded.send({ ...smsChannel, metadata: {
      ...smsChannel.metadata, endpoint_url: 'http://provider.example/send',
    } }, { ...message, type: 'sms', to: '+8801700000000', subject: undefined }),
    NotificationSendFailedError,
  );
});

test('keeps an accepted provider response authoritative when body disposal fails', async () => {
  const configuredChannel = {
    id: '1', networkId: '3', channelKey: 'core.mail', type: 'mail' as const,
    driverKey: 'core.http-json', metadata: {} as Record<string, string | number | boolean>,
  };
  configuredChannel.metadata.credential_ciphertext = new ChannelCredentialVault(credentialEnvironment)
    .seal(configuredChannel, 'secret-token');
  configuredChannel.metadata.endpoint_url = 'https://provider.example/send';
  const driver = new HttpJsonNotificationDriver(async () => new Response(new ReadableStream({
    cancel: () => { throw new Error('socket already closed'); },
  }), { status: 202, headers: { 'x-message-id': 'accepted-2', 'content-length': '0' } }), credentialEnvironment);
  assert.deepEqual(await driver.send(configuredChannel, message), { providerMessageId: 'accepted-2' });
});

test('matches the complete provider origin including a non-default port', () => {
  const exactEnvironment = {
    ...credentialEnvironment,
    NOTIFICATION_PROVIDER_ORIGINS: 'https://provider.example:8443',
  };
  const channel = {
    id: '1', networkId: '3', channelKey: 'core.mail', type: 'mail' as const,
    driverKey: 'core.http-json', metadata: {} as Record<string, string | number | boolean>,
  };
  channel.metadata.credential_ciphertext = new ChannelCredentialVault(exactEnvironment)
    .seal(channel, 'secret-token');
  channel.metadata.endpoint_url = 'https://provider.example:8443/send';
  assert.equal(new HttpJsonNotificationDriver(globalThis.fetch, exactEnvironment).ready(channel), true);
  assert.equal(new HttpJsonNotificationDriver(globalThis.fetch, credentialEnvironment).ready(channel), false);
});

test('rejects private or mixed DNS answers before opening a provider connection', async () => {
  await assert.rejects(resolveProviderAddresses('provider.example', {
    resolve4: async () => ['203.10.20.30', '127.0.0.1'], resolve6: async () => [],
  }), /globally routable/u);
  await assert.rejects(resolveProviderAddresses('provider.example', {
    resolve4: async () => ['10.0.0.7'], resolve6: async () => [],
  }), /globally routable/u);
  assert.equal(isGlobalAddress('8.8.8.8'), true);
  assert.equal(isGlobalAddress('2606:4700:4700::1111'), true);
  assert.equal(isGlobalAddress('169.254.1.1'), false);
  assert.equal(isGlobalAddress('fe80::1'), false);
  assert.equal(isGlobalAddress('2001:0db8:0:0:0:0:0:1'), false);
  assert.equal(isGlobalAddress('2002:0a00:1::'), false);
  assert.equal(isGlobalAddress('3fff:0000:0:0:0:0:0:1'), false);
  assert.equal(isGlobalAddress('::ffff:8.8.8.8'), false);
  assert.equal(isGlobalAddress('2001:4860:4860::8888'), true);
});

test('bounds DNS failure and resolution timeout', async () => {
  await assert.rejects(resolveProviderAddresses('provider.example', {
    resolve4: async () => { throw new Error('dns failure'); },
    resolve6: async () => { throw new Error('dns failure'); },
  }), /resolution failed/u);
  await assert.rejects(resolveProviderAddresses('provider.example', {
    resolve4: async () => new Promise(() => undefined),
    resolve6: async () => new Promise(() => undefined),
  }, 5), /timed out/u);
});

test('classifies native transient network failures without retrying certificate failures', () => {
  for (const code of ['ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT']) {
    assert.equal(isRetryableProviderNetworkError(Object.assign(new Error(code), { code })), true);
  }
  assert.equal(isRetryableProviderNetworkError(Object.assign(new Error('aborted'), { name: 'AbortError' })), true);
  assert.equal(isRetryableProviderNetworkError(Object.assign(new Error('certificate'), {
    code: 'ERR_TLS_CERT_ALTNAME_INVALID',
  })), false);
});

test('maps native DNS retry state through the driver send boundary', async () => {
  const channel = {
    id: '1', networkId: '3', channelKey: 'core.mail', type: 'mail' as const,
    driverKey: 'core.http-json', metadata: {} as Record<string, string | number | boolean>,
  };
  channel.metadata.credential_ciphertext = new ChannelCredentialVault(credentialEnvironment)
    .seal(channel, 'secret-token');
  channel.metadata.endpoint_url = 'https://provider.example/send';
  const temporaryResolver = {
    resolve4: async () => { throw Object.assign(new Error('temporary DNS'), { code: 'EAI_AGAIN' }); },
    resolve6: async () => { throw Object.assign(new Error('temporary DNS'), { code: 'EAI_AGAIN' }); },
  };
  await assert.rejects(
    new HttpJsonNotificationDriver(undefined, credentialEnvironment, temporaryResolver).send(channel, message),
    (error: unknown) => error instanceof NotificationSendFailedError && error.retryable,
  );
  const blockedResolver = { resolve4: async () => ['127.0.0.1'], resolve6: async () => [] };
  await assert.rejects(
    new HttpJsonNotificationDriver(undefined, credentialEnvironment, blockedResolver).send(channel, message),
    (error: unknown) => error instanceof NotificationSendFailedError && !error.retryable,
  );
});
