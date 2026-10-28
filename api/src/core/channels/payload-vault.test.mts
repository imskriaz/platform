import assert from 'node:assert/strict';
import test from 'node:test';
import {
  InvalidEncryptedNotificationError,
  NotificationEncryptionKeyUnavailableError,
} from './errors.ts';
import { DeliveryPayloadVault } from './payload-vault.ts';

const binding = {
  id: '44', networkId: '3', siteId: '31', channelId: '9', requestHash: 'a'.repeat(64),
};
const payload = {
  channel: {
    id: '9', networkId: '3', effectiveNetworkId: '3', channelKey: 'core.sms', type: 'sms' as const,
    driverKey: 'core.http-json', metadata: { endpoint_url: 'https://provider.example/send' },
  },
  message: { type: 'sms' as const, to: '+8801700000000', body: 'Your code is 123456.' },
};

test('private attachment envelopes retain opaque identities and reject inline bytes or cross-transport references', () => {
  const vault = new DeliveryPayloadVault(environment('current', { current: Buffer.alloc(32, 7).toString('base64url') }));
  const mail = { ...payload, channel: { ...payload.channel, type: 'mail' as const }, message: { type: 'mail' as const, to: 'member@example.test', subject: 'Private', body: 'Stored' },
    source: { owner: 'forms', resourceId: '7', eventId: 'response-1' }, attachments: [{ id: 'attachment-1' }] };
  const sealed = vault.seal(binding, mail);
  assert.doesNotMatch(sealed, /attachment-1|response-1/u);
  assert.deepEqual(vault.open(binding, sealed).attachments, mail.attachments);
  assert.throws(() => vault.open(binding, vault.seal(binding, { ...mail, message: { ...mail.message, attachments: [{ content: 'private' }] } } as never)), InvalidEncryptedNotificationError);
  assert.throws(() => vault.open(binding, vault.seal(binding, { ...payload, source: mail.source, attachments: mail.attachments })), InvalidEncryptedNotificationError);
  assert.throws(() => vault.open(binding, vault.seal(binding, { ...mail, source: { ...mail.source, objectKey: '/private/secret' } } as never)), InvalidEncryptedNotificationError);
});

test('keeps old payload keys readable during rotation without exposing plaintext', () => {
  const oldKey = Buffer.alloc(32, 3).toString('base64url');
  const currentKey = Buffer.alloc(32, 7).toString('base64url');
  const sealed = new DeliveryPayloadVault(environment('old', { old: oldKey })).seal(binding, payload);
  assert.doesNotMatch(sealed, /123456/u);
  const opened = new DeliveryPayloadVault(environment('current', { old: oldKey, current: currentKey }))
    .open(binding, sealed);
  assert.equal(opened.message.body, payload.message.body);
});

test('treats a temporarily missing key as recoverable and tampering as terminal', () => {
  const key = Buffer.alloc(32, 5).toString('base64url');
  const sealed = new DeliveryPayloadVault(environment('old', { old: key })).seal(binding, payload);
  assert.throws(
    () => new DeliveryPayloadVault(environment('current', { current: Buffer.alloc(32, 6).toString('base64url') }))
      .open(binding, sealed),
    NotificationEncryptionKeyUnavailableError,
  );
  const parts = sealed.split('.');
  const ciphertext = parts[3]!;
  parts[3] = `${ciphertext.startsWith('A') ? 'B' : 'A'}${ciphertext.slice(1)}`;
  const tampered = parts.join('.');
  assert.throws(
    () => new DeliveryPayloadVault(environment('old', { old: key })).open(binding, tampered),
    InvalidEncryptedNotificationError,
  );
});

test('rejects a payload whose effective delivery Network differs from its durable binding', () => {
  const key = Buffer.alloc(32, 5).toString('base64url');
  const vault = new DeliveryPayloadVault(environment('current', { current: key }));
  const sealed = vault.seal(binding, {
    ...payload,
    channel: { ...payload.channel, effectiveNetworkId: '4' },
  });
  assert.throws(() => vault.open(binding, sealed), InvalidEncryptedNotificationError);
});

function environment(current: string, keys: Record<string, string>): NodeJS.ProcessEnv {
  return {
    NOTIFICATION_PAYLOAD_KEYS: JSON.stringify(keys),
    NOTIFICATION_PAYLOAD_CURRENT_KEY: current,
  };
}
