import assert from 'node:assert/strict';
import test from 'node:test';
import { ManagedChannelConnectionError } from '@platform/notification-contracts';
import { normalizeManagedConnectionStatus } from './connection-status.ts';

const status = { channelId: '12', status: 'awaiting_artifact', source: 'network', sourceNetworkId: '7',
  available: true, revision: '4', artifactKind: 'qr', artifact: 'bounded',
  expiresAt: '2030-01-01T00:01:00.000Z', pollAfterMs: 2_000 };

test('copies only declared fields into an immutable bounded result', () => {
  const input = { ...status, secret: 'private' };
  const result = normalizeManagedConnectionStatus(input);
  assert.deepEqual(result, status);
  assert.ok(Object.isFrozen(result));
  input.artifact = 'changed';
  assert.equal(result.artifact, 'bounded');
});

test('rejects malformed, partial and out-of-bound results without provider details', () => {
  const malformed: unknown[] = [null, [], {}, ...[
    { channelId: '0' }, { channelId: '1'.repeat(40) }, { channelId: 12 },
    { status: 'private' }, { source: { toString: () => 'network' } }, { source: 'elsewhere' },
    { sourceNetworkId: undefined }, { sourceNetworkId: '0' }, { sourceNetworkId: '1'.repeat(40) },
    { source: 'platform' }, { available: 'true' }, { revision: '01' }, { revision: '1'.repeat(21) },
    { artifactKind: 'secret' }, { artifactKind: undefined }, { expiresAt: undefined }, { pollAfterMs: undefined },
    { artifact: '' }, { artifact: {} }, { artifact: 'a'.repeat(8_193) },
    { artifactKind: 'pairing_code', artifact: 'a'.repeat(17) },
    { status: 'connected' }, { pollAfterMs: 999 }, { pollAfterMs: 5_001 }, { pollAfterMs: 1_000.5 },
    { pollAfterMs: '2000' }, { remoteDisconnectConfirmed: true },
  ].map((change) => ({ ...status, ...change }))];
  for (const input of malformed) {
    assert.throws(() => normalizeManagedConnectionStatus(input), (error: unknown) =>
      error instanceof ManagedChannelConnectionError && error.code === 'unavailable' && !error.message.includes('private'));
  }
});

test('enforces real bounded RFC3339 dates without silently normalizing invalid dates', () => {
  for (const expiresAt of ['secret', '2030-02-31T00:00:00Z', '2030-01-01T24:00:00Z',
    '2030-01-01T00:60:00Z', '2030-01-01', '2030-01-01T00:00:00Z '.repeat(3)]) {
    assert.throws(() => normalizeManagedConnectionStatus({ ...status, expiresAt }), ManagedChannelConnectionError);
  }
  for (const expiresAt of ['2028-02-29T00:00:00Z', '2030-01-01T00:01:00+06:00']) {
    assert.equal(normalizeManagedConnectionStatus({ ...status, expiresAt }).expiresAt, expiresAt);
  }
});

test('accepts published bounds, safe artifact-free reads and platform disconnects', () => {
  for (const pollAfterMs of [1_000, 5_000]) {
    assert.equal(normalizeManagedConnectionStatus({ ...status, pollAfterMs }).pollAfterMs, pollAfterMs);
  }
  assert.equal(normalizeManagedConnectionStatus({ ...status, artifact: 'a'.repeat(8_192) }).artifact?.length, 8_192);
  assert.equal(normalizeManagedConnectionStatus({ ...status, artifactKind: 'pairing_code', artifact: 'a'.repeat(16) }).artifact?.length, 16);
  assert.equal(normalizeManagedConnectionStatus({ ...status, artifact: undefined }).artifact, undefined);
  const disconnected = { channelId: '12', status: 'disconnected', source: 'platform', available: true,
    revision: '5', remoteDisconnectConfirmed: false };
  assert.deepEqual(normalizeManagedConnectionStatus(disconnected), disconnected);
});
