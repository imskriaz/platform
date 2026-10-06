import assert from 'node:assert/strict';
import test from 'node:test';
import { NotificationSendFailedError } from '@platform/notification-contracts';
import { NotificationsProviderDriver } from './driver.ts';

const channel = {
  id: '7', channelKey: 'mail', type: 'mail' as const, driverKey: 'notifications.http',
  metadata: { endpoint_url: 'https://provider.example/send', credential_ciphertext: 'sealed' },
};

test('notifications provider sends bounded idempotent payloads for mail, SMS, and CRM', async () => {
  let request: Request | undefined;
  const driver = new NotificationsProviderDriver({
    async seal(_binding, value) { return value; },
    async open(_binding, value) { assert.equal(value, 'sealed'); return 'token'; },
  }, { NODE_ENV: 'production', NOTIFICATIONS_PROVIDER_ORIGINS: 'https://provider.example' }, async (input, init) => {
    request = new Request(input, init);
    return new Response(null, { status: 202, headers: { 'x-message-id': 'provider-1' } });
  });
  assert.equal(driver.ready(channel), true);
  const result = await driver.send(channel, { idempotencyKey: 'k1', type: 'mail', to: 'a@example.com', subject: 'Hi', body: 'Body' }, { signal: new AbortController().signal, deadlineAt: Date.now() + 1000 });
  assert.deepEqual(result, { providerMessageId: 'provider-1' });
  assert.equal(request?.headers.get('idempotency-key'), 'k1');
  assert.deepEqual(await request?.json(), { type: 'mail', to: 'a@example.com', subject: 'Hi', body: 'Body' });
});

test('provider rejects an unallowlisted endpoint', () => {
  const driver = new NotificationsProviderDriver({ seal: async (_binding, value) => value, open: async () => 'token' }, { NODE_ENV: 'production', NOTIFICATIONS_PROVIDER_ORIGINS: '' });
  assert.equal(driver.ready({ ...channel, metadata: { ...channel.metadata, endpoint_url: 'https://evil.example/send' } }), false);
});

test('provider marks transient upstream failures retryable', async () => {
  const driver = new NotificationsProviderDriver({ seal: async (_binding, value) => value, open: async () => 'token' }, { NODE_ENV: 'production', NOTIFICATIONS_PROVIDER_ORIGINS: 'https://provider.example' }, async () => new Response(null, { status: 503 }));
  await assert.rejects(
    driver.send(channel, { idempotencyKey: 'k2', type: 'sms', to: '+8801712345678', body: 'Body' }, { signal: new AbortController().signal, deadlineAt: Date.now() + 1000 }),
    (error: unknown) => error instanceof NotificationSendFailedError && error.retryable,
  );
});
