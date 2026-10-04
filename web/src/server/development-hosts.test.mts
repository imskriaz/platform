import assert from 'node:assert/strict';
import test from 'node:test';
import { developmentAllowedHosts } from './development-hosts.ts';

test('development permits exactly the canonical deployment hostname without a wildcard', () => {
  assert.deepEqual(developmentAllowedHosts('https://platform.example.com'), ['platform.example.com']);
  assert.deepEqual(developmentAllowedHosts('http://platform.localhost:3000'), ['platform.localhost']);
});

test('development refuses missing and malformed deployment host authority', () => {
  for (const value of ['', 'https://user:password@platform.example.com', 'https://platform.example.com/path', 'https://platform.example.com?host=unknown.example.com']) {
    assert.throws(() => developmentAllowedHosts(value));
  }
});
