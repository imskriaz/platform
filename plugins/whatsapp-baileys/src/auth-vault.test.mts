import assert from 'node:assert/strict';
import test from 'node:test';
import { WhatsAppBaileysAuthVault } from './auth-vault.ts';
import { WhatsAppBaileysStateUnavailableError } from './errors.ts';

const environment = {
  NOTIFICATION_CREDENTIAL_KEYS: JSON.stringify({ current: Buffer.alloc(32, 7).toString('base64url') }),
  NOTIFICATION_CREDENTIAL_CURRENT_KEY: 'current',
};
const channel = {
  id: '8', networkId: '3', channelKey: 'core.whatsapp', type: 'whatsapp' as const,
  driverKey: 'whatsapp-baileys.web',
};

test('encrypts auth state with channel and metadata binding', () => {
  const vault = new WhatsAppBaileysAuthVault(environment);
  const sealed = vault.seal(channel, 'state.whatsapp-baileys.web.credentials', '{"registered":true}');
  assert.doesNotMatch(sealed, /registered/u);
  assert.equal(
    vault.open(channel, 'state.whatsapp-baileys.web.credentials', sealed),
    '{"registered":true}',
  );
  assert.throws(
    () => vault.open({ ...channel, networkId: '4' }, 'state.whatsapp-baileys.web.credentials', sealed),
    WhatsAppBaileysStateUnavailableError,
  );
  assert.throws(
    () => vault.open(channel, 'state.whatsapp-baileys.web.signal.session.other', sealed),
    WhatsAppBaileysStateUnavailableError,
  );
});

test('keeps every encrypted state value inside the 64 KiB database row bound', () => {
  const vault = new WhatsAppBaileysAuthVault(environment);
  const sealed = vault.seal(channel, 'state.whatsapp-baileys.web.credentials', 'x'.repeat(44 * 1024));
  assert.ok(Buffer.byteLength(sealed, 'utf8') <= 64 * 1024);
  assert.throws(
    () => vault.seal(channel, 'state.whatsapp-baileys.web.credentials', 'x'.repeat(44 * 1024 + 1)),
    WhatsAppBaileysStateUnavailableError,
  );
});
