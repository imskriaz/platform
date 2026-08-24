import assert from 'node:assert/strict';
import test from 'node:test';
import { isSafeThemeUrl } from './theme-url.ts';

test('allows canonical local and secure theme URLs', () => {
  for (const value of ['#', '/media/1', 'https://cdn.example.test/image.jpg', 'http://localhost:3000/a', 'http://127.0.0.1/a', 'http://192.168.1.2/a', 'http://[::1]/a']) {
    assert.equal(isSafeThemeUrl(value), true, value);
  }
});

test('rejects global insecure, executable, credentialed, and normalized-relative URLs', () => {
  for (const value of ['http://example.com/a', 'javascript:alert(1)', 'data:text/html,x', '//example.com/a', '/\\example.com/a', 'https://user:secret@example.com/a']) {
    assert.equal(isSafeThemeUrl(value), false, value);
  }
});
