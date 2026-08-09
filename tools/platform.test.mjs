import assert from 'node:assert/strict';
import test from 'node:test';

import { parseCommand, parseEnv } from './platform.mjs';

test('parseEnv reads values without exposing comments or quotes', () => {
  assert.deepEqual(parseEnv('# ignored\nAPI_PORT=8080\nNAME="Alumni Commons"\nEMPTY=\n'), {
    API_PORT: '8080',
    NAME: 'Alumni Commons',
    EMPTY: '',
  });
});

test('parseCommand defaults to start and accepts the public commands', () => {
  assert.equal(parseCommand([]), 'start');
  for (const command of ['start', 'status', 'stop', 'logs', 'doctor']) {
    assert.equal(parseCommand([command]), command);
  }
});

test('parseCommand rejects unknown commands', () => {
  assert.throws(() => parseCommand(['launch']), /Unknown command/u);
});
