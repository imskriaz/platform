import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveTrustedRequestScheme } from './requestScheme.ts';

test('uses an exact trusted forwarded scheme', () => {
  assert.equal(resolveTrustedRequestScheme('https', 'http:'), 'https');
  assert.equal(resolveTrustedRequestScheme('http', 'https:'), 'http');
});

test('uses the request protocol when no forwarded scheme exists', () => {
  assert.equal(resolveTrustedRequestScheme(null, 'https:'), 'https');
  assert.equal(resolveTrustedRequestScheme(null, 'http:'), 'http');
});

test('rejects malformed and chained scheme values', () => {
  for (const value of ['', 'HTTPS', 'https,http', 'ftp']) {
    assert.throws(
      () => resolveTrustedRequestScheme(value, 'https:'),
      /forwarded request scheme is invalid/,
    );
  }
  assert.throws(() => resolveTrustedRequestScheme(null, 'ftp:'), /request scheme is invalid/);
});
