import assert from 'node:assert/strict';
import test from 'node:test';
import { notificationOutboxResourceConfiguration, NOTIFICATION_OUTBOX_RESOURCE_DEFAULTS } from './outbox-configuration.ts';

test('outbox limits have one immutable per-Network authority with bounded independent payload storage', () => {
  assert.deepEqual(notificationOutboxResourceConfiguration({}), NOTIFICATION_OUTBOX_RESOURCE_DEFAULTS);
  assert.ok(Object.isFrozen(notificationOutboxResourceConfiguration({})));
  for (const raw of ['', '-1', '0', '1.5', '1000001', 'Infinity']) {
    assert.throws(() => notificationOutboxResourceConfiguration({ NOTIFICATION_OUTBOX_ACTIVE_CAPACITY: raw }));
  }
  assert.throws(() => notificationOutboxResourceConfiguration({ NOTIFICATION_OUTBOX_ACTIVE_CAPACITY: '3', NOTIFICATION_OUTBOX_RETAINED_PAYLOAD_CAPACITY: '2' }));
  assert.deepEqual(notificationOutboxResourceConfiguration({ NOTIFICATION_OUTBOX_ACTIVE_CAPACITY: '2', NOTIFICATION_OUTBOX_RETAINED_PAYLOAD_CAPACITY: '4' }), { activeCapacity: 2, retainedPayloadCapacity: 4 });
});
