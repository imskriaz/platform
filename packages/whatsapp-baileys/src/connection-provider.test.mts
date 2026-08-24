import assert from 'node:assert/strict';
import test from 'node:test';
import { WhatsAppBaileysConnectionProvider } from './connection-provider.ts';
import type { WhatsAppBaileysAdminContract, WhatsAppBaileysStatus } from './types.ts';

const active: WhatsAppBaileysStatus = {
  channelId: '42',
  state: 'awaiting_scan',
  available: true,
  source: 'network',
  sourceNetworkId: '11111111-1111-4111-8111-111111111111',
  revision: '7',
  method: 'qr',
  qrCode: 'ephemeral-qr-value',
  expiresAt: '2030-01-01T00:00:00.000Z',
};

function provider(status: WhatsAppBaileysStatus = active) {
  const admin: WhatsAppBaileysAdminContract = {
    async status() { return status; },
    async startPairing() { return status; },
    async disconnect() { return { ...status, state: 'disconnected', method: undefined, qrCode: undefined }; },
  };
  return new WhatsAppBaileysConnectionProvider(admin);
}

test('status returns the current encrypted-at-rest artifact for polling and QR rotation', async () => {
  const result = await provider().status({
    channelId: '42',
    networkId: active.sourceNetworkId,
    platformAdmin: false,
    networkAdmin: true,
  });

  assert.equal(result.status, 'awaiting_artifact');
  assert.equal(result.artifactKind, 'qr');
  assert.equal(result.expiresAt, active.expiresAt);
  assert.equal(result.artifact, 'ephemeral-qr-value');
});

test('start returns the bounded pairing artifact immediately', async () => {
  const result = await provider().start({
    channelId: 'inherited-channel',
    networkId: active.sourceNetworkId,
    platformAdmin: false,
    networkAdmin: true,
  }, { artifactKind: 'qr', revision: '0' });

  assert.equal(result.channelId, '42');
  assert.equal(result.artifact, 'ephemeral-qr-value');
});
