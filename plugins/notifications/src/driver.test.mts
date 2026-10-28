import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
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
  }, { NODE_ENV: 'production', NOTIFICATION_PROVIDER_ORIGINS: 'https://provider.example' }, async (input, init) => {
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
  const driver = new NotificationsProviderDriver({ seal: async (_binding, value) => value, open: async () => 'token' }, { NODE_ENV: 'production', NOTIFICATION_PROVIDER_ORIGINS: '' });
  assert.equal(driver.ready({ ...channel, metadata: { ...channel.metadata, endpoint_url: 'https://evil.example/send' } }), false);
});

test('provider is unavailable when the host transport is missing', async () => {
  const driver = new NotificationsProviderDriver({ seal: async (_binding, value) => value, open: async () => 'token' }, { NODE_ENV: 'production', NOTIFICATION_PROVIDER_ORIGINS: 'https://provider.example' });
  assert.equal(driver.ready(channel), false);
  await assert.rejects(driver.send(channel, { idempotencyKey: 'unavailable', type: 'mail', to: 'a@example.test', subject: 'Hi', body: 'Body' }, { signal: new AbortController().signal, deadlineAt: Date.now() + 1000 }), NotificationSendFailedError);
});

test('provider marks transient upstream failures retryable', async () => {
  const driver = new NotificationsProviderDriver({ seal: async (_binding, value) => value, open: async () => 'token' }, { NODE_ENV: 'production', NOTIFICATION_PROVIDER_ORIGINS: 'https://provider.example' }, async () => new Response(null, { status: 503 }));
  await assert.rejects(
    driver.send(channel, { idempotencyKey: 'k2', type: 'sms', to: '+8801712345678', body: 'Body' }, { signal: new AbortController().signal, deadlineAt: Date.now() + 1000 }),
    (error: unknown) => error instanceof NotificationSendFailedError && error.retryable,
  );
});

test('provider delivers bounded private bytes and signs acknowledged replay-safe webhook envelopes', async () => {
  const requests: Request[] = [];
  let acknowledge = true;
  const driver = new NotificationsProviderDriver({ seal: async (_binding, value) => value, open: async () => 'private-signing-token' },
    { NODE_ENV: 'production', NOTIFICATION_PROVIDER_ORIGINS: 'https://provider.example' }, async (input, init) => {
      requests.push(new Request(input, init));
      return new Response(null, { status: 202, ...(acknowledge ? { headers: { 'x-message-id': 'receipt-1' } } : {}) });
    });
  const context = { signal: new AbortController().signal, deadlineAt: Date.now() + 5_000 };
  await driver.send(channel, { type: 'mail', to: 'a@example.test', subject: 'Attachment', body: 'Private', idempotencyKey: 'mail-1',
    attachments: [{ name: 'নথি.txt', contentType: 'text/plain', content: Buffer.from('private bytes') }] }, context);
  assert.deepEqual((await requests[0]!.json()).attachments, [{ name: 'নথি.txt', content_type: 'text/plain', content_base64: Buffer.from('private bytes').toString('base64') }]);
  const webhook = { type: 'crm.webhook' as const, to: 'registration', body: '{"accepted":true}', idempotencyKey: 'stable-webhook-1' };
  await driver.send({ ...channel, type: 'crm.webhook' }, webhook, context);
  const request = requests[1]!; const exactBody = await request.text();
  const timestamp = request.headers.get('x-platform-timestamp');
  assert.equal(request.headers.get('x-platform-delivery-id'), webhook.idempotencyKey);
  assert.equal(request.headers.get('x-platform-signature'), `v1=${createHmac('sha256', 'private-signing-token').update(`${timestamp}.${webhook.idempotencyKey}.${exactBody}`).digest('hex')}`);
  assert.doesNotMatch(exactBody, /private-signing-token/u);
  acknowledge = false;
  await assert.rejects(driver.send({ ...channel, type: 'crm.webhook' }, webhook, context), (error: unknown) => error instanceof NotificationSendFailedError && error.retryable);
  await assert.rejects(driver.send(channel, { ...webhook, attachments: [{ name: 'a.txt', contentType: 'text/plain', content: Buffer.from('a') }] }, context), NotificationSendFailedError);
  await assert.rejects(driver.send(channel, { type: 'mail', to: 'a@example.test', subject: 'Unsafe', body: 'Body', idempotencyKey: 'mail-2', attachments: [{ name: '../private.txt', contentType: 'text/plain', content: Buffer.from('a') }] }, context), NotificationSendFailedError);
});
