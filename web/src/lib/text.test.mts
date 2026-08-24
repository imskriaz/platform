import test from 'node:test';
import assert from 'node:assert/strict';
import { text } from './text.ts';

test('text accepts strings and rejects non-string control values', () => {
  assert.equal(text('value'), 'value');
  assert.equal(text(''), '');
  assert.equal(text(null), '');
  assert.equal(text(42), '');
});
