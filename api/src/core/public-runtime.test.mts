import assert from 'node:assert/strict';
import test from 'node:test';
import { extensionRuntimeFingerprint } from './public-runtime.ts';

test('extension runtime fingerprint is family-separated, order-independent, and version-sensitive', () => {
  const first = extensionRuntimeFingerprint(
    [{ key: 'z-plugin', version: '1.0.0' }, { key: 'a-plugin', version: '2.0.0' }],
    [{ key: 'theme', version: '1.0.0' }],
    [{ key: 'english', version: '1.0.0' }],
  );
  assert.equal(first, extensionRuntimeFingerprint(
    [{ key: 'a-plugin', version: '2.0.0' }, { key: 'z-plugin', version: '1.0.0' }],
    [{ key: 'theme', version: '1.0.0' }],
    [{ key: 'english', version: '1.0.0' }],
  ));
  assert.notEqual(first, extensionRuntimeFingerprint(
    [{ key: 'a-plugin', version: '2.0.1' }, { key: 'z-plugin', version: '1.0.0' }],
    [{ key: 'theme', version: '1.0.0' }],
    [{ key: 'english', version: '1.0.0' }],
  ));
  assert.notEqual(first, extensionRuntimeFingerprint(
    [{ key: 'theme', version: '1.0.0' }],
    [{ key: 'a-plugin', version: '2.0.0' }, { key: 'z-plugin', version: '1.0.0' }],
    [{ key: 'english', version: '1.0.0' }],
  ));
});
