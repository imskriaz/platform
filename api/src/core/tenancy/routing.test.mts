import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeRequestPath, selectTenant } from './routing.ts';

test('normalizes empty Site paths and preserves valid paths', () => {
  assert.equal(normalizeRequestPath(''), '/');
  assert.equal(normalizeRequestPath('/community/posts'), '/community/posts');
});

test('rejects path traversal and encoded paths at the tenant boundary', () => {
  assert.throws(() => normalizeRequestPath('/community/../admin'));
  assert.throws(() => normalizeRequestPath('/community/%2e%2e/admin'));
  assert.throws(() => normalizeRequestPath('community'));
  assert.throws(() => normalizeRequestPath('/community\n'));
  assert.throws(() => normalizeRequestPath(' /community'));
});

test('selects the longest matching Site path prefix', () => {
  const root = { path_prefix: '/', site_id: '1' };
  const nested = { path_prefix: '/community', site_id: '2' };
  assert.equal(selectTenant([nested, root], '/community/posts')?.site_id, '2');
  assert.equal(selectTenant([nested, root], '/elsewhere')?.site_id, '1');
  assert.equal(selectTenant([root, nested], '/community/posts')?.site_id, '2');
  assert.equal(selectTenant([nested], '/community-other'), undefined);
  assert.equal(selectTenant([nested], '/community_other'), undefined);
});
