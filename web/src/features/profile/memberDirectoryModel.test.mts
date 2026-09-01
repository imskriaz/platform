import assert from 'node:assert/strict';
import test from 'node:test';
import { memberInitials } from './memberDirectoryModel.ts';

test('derives compact initials without exposing additional Profile data', () => {
  assert.equal(memberInitials(' Amina Rahman '), 'AR');
  assert.equal(memberInitials('Prince'), 'P');
  assert.equal(memberInitials(''), '?');
});
