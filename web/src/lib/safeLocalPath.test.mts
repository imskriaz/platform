import assert from 'node:assert/strict';
import test from 'node:test';
import { safeLocalPath } from './safeLocalPath.ts';

test('accepts local paths and preserves their query', () => {
  assert.equal(safeLocalPath('/admin/settings?section=general'), '/admin/settings?section=general');
});

test('rejects absolute, protocol-relative, encoded protocol-relative, and fragmented paths', () => {
  const unsafePaths = [
    'https://example.com/admin',
    '//example.com/admin',
    '/%2f%2fexample.com/admin',
    '/admin#section',
    '/admin\\settings',
    '/admin\nsettings',
  ];

  for (const unsafePath of unsafePaths) {
    assert.equal(safeLocalPath(unsafePath), '/', unsafePath);
  }
});

test('uses only a safe local fallback', () => {
  assert.equal(safeLocalPath(undefined, '/login'), '/login');
  assert.equal(safeLocalPath(undefined, 'https://example.com'), '/');
});

test('rejects paths above the bounded transport length', () => {
  assert.equal(safeLocalPath(`/${'a'.repeat(2_048)}`), '/');
});
