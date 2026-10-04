import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeMailRecipient, validateNotificationText } from './notification-validation.ts';

test('mail normalization preserves the mailbox and lowercases only its domain', () => {
  assert.equal(normalizeMailRecipient(' Owner@EXAMPLE.TEST '), 'Owner@example.test');
  assert.equal(normalizeMailRecipient('owner@example.test'), 'owner@example.test');
  for (const recipient of ['', 'owner', 'one@two', 'one@@example.test', 'one two@example.test', `${'é'.repeat(124)}@a.test`]) assert.throws(() => normalizeMailRecipient(recipient), /mail recipient/u);
  assert.equal(normalizeMailRecipient(`${'a'.repeat(247)}@a.test`).length, 254);
  assert.throws(() => normalizeMailRecipient(`${'a'.repeat(248)}@a.test`));
});

test('notification text guards bytes and empty content consistently across runtimes', () => {
  validateNotificationText('  Subject  ', 'Body');
  validateNotificationText('é'.repeat(120), 'x'.repeat(16_384));
  validateNotificationText('Subject', 'é'.repeat(8_192));
  assert.throws(() => validateNotificationText('é'.repeat(121), 'Body'), /subject/u);
  assert.throws(() => validateNotificationText('  ', 'Body'), /subject/u);
  for (const body of ['', ' \n ', undefined, 1]) assert.throws(() => validateNotificationText('Subject', body), /body is required/u);
  assert.throws(() => validateNotificationText('Subject', 'é'.repeat(8_193)), /body is too large/u);
});
