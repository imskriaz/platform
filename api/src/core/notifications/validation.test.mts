import assert from 'node:assert/strict';
import test from 'node:test';
import {
  notificationListInput,
  notificationReadAllInput,
  notificationStateInput,
} from './validation.ts';
import { InvalidNotificationInputError } from './errors.ts';

test('normalizes the bounded notification list contract', () => {
  assert.deepEqual(notificationListInput(null, null, 20), { status: 'inbox', limit: 20 });
  assert.deepEqual(notificationListInput('archived', '42', 50), {
    status: 'archived',
    beforeId: '42',
    limit: 50,
  });
  assert.throws(() => notificationListInput('read', null, 20), InvalidNotificationInputError);
  assert.throws(() => notificationListInput('inbox', '01', 20), InvalidNotificationInputError);
});

test('accepts only exact notification state and snapshot inputs', () => {
  assert.deepEqual(notificationStateInput({
    status: 'read',
    revision: '2026-08-21T10:30:00.000Z',
  }), {
    status: 'read',
    revision: '2026-08-21T10:30:00.000Z',
  });
  assert.deepEqual(notificationReadAllInput({ through_id: '9' }), { throughId: '9' });
  assert.throws(
    () => notificationStateInput({ status: 'read', revision: 'yesterday' }),
    InvalidNotificationInputError,
  );
  assert.throws(() => notificationReadAllInput({ through_id: '0' }), InvalidNotificationInputError);
});
