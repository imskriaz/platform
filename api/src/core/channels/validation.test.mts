import assert from 'node:assert/strict';
import test from 'node:test';
import { InvalidNotificationError } from './errors.ts';
import { bindNotificationRecipientUser, normalizeNotification } from './validation.ts';

test('normalizes mail addresses and hashes the complete immutable request', () => {
  const result = normalizeNotification({
    type: 'mail', recipient: ' Member@Example.COM ', recipientUserId: '7',
    notificationType: 'core.test.message', subject: ' Subject ', body: 'Body',
    visibility: 'inbox', actionPath: '/content', idempotencyKey: 'message.7',
  });
  assert.equal(result.recipient, 'Member@example.com');
  assert.equal(result.subject, 'Subject');
  assert.match(result.requestHash, /^[0-9a-f]{64}$/u);
});

test('rejects ambiguous phones, unsafe action paths, and inbox delivery without a user', () => {
  assert.throws(() => normalizeNotification({
    type: 'sms', recipient: '01700000000', notificationType: 'core.test.sms',
    body: 'Body', idempotencyKey: 'sms.1',
  }), InvalidNotificationError);
  assert.throws(() => normalizeNotification({
    type: 'whatsapp', recipient: '+8801700000000', notificationType: 'core.test.whatsapp',
    body: 'Body', actionPath: '//example.com', idempotencyKey: 'whatsapp.1',
  }), InvalidNotificationError);
  assert.throws(() => normalizeNotification({
    type: 'mail', recipient: 'member@example.com', notificationType: 'core.test.mail',
    subject: 'Subject', body: 'Body', visibility: 'inbox', idempotencyKey: 'mail.1',
  }), InvalidNotificationError);
});

test('keeps sensitive delivery content in memory and persists only a fixed redaction', () => {
  const sensitiveInput = {
    type: 'sms', recipient: '+8801700000000', recipientUserId: '7',
    notificationType: 'core.auth.login-otp', body: 'Your code is 123456.',
    sensitive: true, idempotencyKey: 'otp.keyed-hash',
  } as const;
  const result = normalizeNotification(sensitiveInput, Buffer.alloc(32, 9));
  assert.equal(result.deliveryBody, 'Your code is 123456.');
  assert.equal(result.body, 'Sensitive notification content was redacted.');
  assert.doesNotMatch(JSON.stringify({ ...result, deliveryBody: undefined }), /123456/u);
  assert.notEqual(
    result.requestHash,
    normalizeNotification({ ...sensitiveInput, body: 'Your code is 654321.' }, Buffer.alloc(32, 9)).requestHash,
  );
  assert.throws(() => normalizeNotification(sensitiveInput), /hashing is unavailable/u);
});

test('binds a database-authoritative recipient user into the final request hash', () => {
  const hashKey = Buffer.alloc(32, 9);
  const input = {
    type: 'sms', recipient: '+8801700000000', notificationType: 'core.auth.login-otp',
    body: 'Your code is 123456.', sensitive: true, deliveryMode: 'queued',
    idempotencyKey: 'otp.bound-user',
  } as const;
  const unbound = normalizeNotification(input, hashKey);
  const { requestHash: _requestHash, ...prepared } = unbound;
  const first = bindNotificationRecipientUser(prepared, '7', hashKey);
  const second = bindNotificationRecipientUser(prepared, '8', hashKey);

  assert.equal(first.requestHash, normalizeNotification({ ...input, recipientUserId: '7' }, hashKey).requestHash);
  assert.notEqual(first.requestHash, second.requestHash);
  assert.throws(() => bindNotificationRecipientUser(prepared, '../7', hashKey), InvalidNotificationError);
});


test('transactional external recipients have no inbox user and retain canonical hashes', () => {
  const normalized = normalizeNotification({ type: 'mail', recipient: 'owner@example.test', subject: 'Response', body: 'Stored', notificationType: 'forms.submission', idempotencyKey: 'form.1', deliveryMode: 'queued' });
  const { requestHash, ...prepared } = normalized;
  assert.deepEqual(bindNotificationRecipientUser(prepared, undefined), normalized);
  assert.equal(bindNotificationRecipientUser(prepared, undefined).recipientUserId, undefined);
  assert.throws(() => bindNotificationRecipientUser({ ...prepared, visibility: 'inbox' }, undefined), InvalidNotificationError);
});
