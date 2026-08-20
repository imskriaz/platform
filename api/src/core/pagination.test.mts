import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizePageInput } from './pagination.ts';

test('normalizes bounded deterministic pagination', () => {
  assert.deepEqual(normalizePageInput({}, 200), { limit: 100, offset: 0 });
  assert.deepEqual(normalizePageInput({ limit: 500, offset: 20 }, 200), { limit: 200, offset: 20 });
  assert.deepEqual(normalizePageInput({ limit: -1, offset: -1 }, 50, 20), { limit: 20, offset: 0 });
});

test('rejects invalid pagination configuration', () => {
  assert.throws(() => normalizePageInput({}, 0));
  assert.throws(() => normalizePageInput({}, 50, 100));
});
