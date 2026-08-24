import assert from 'node:assert/strict';
import test from 'node:test';

import {
  processCommandLine,
  processCommandMatchesRecord,
} from './platform.mjs';

test('process ownership requires the complete recorded command and arguments', () => {
  const record = {
    command: 'C:\\Program Files\\nodejs\\node.exe',
    args: ['D:\\platform\\tools\\platform.mjs', 'start'],
  };

  assert.equal(processCommandMatchesRecord(
    record,
    '"C:\\Program Files\\nodejs\\node.exe" D:\\platform\\tools\\platform.mjs start',
  ), true);
  assert.equal(processCommandMatchesRecord(
    record,
    '"C:\\Program Files\\nodejs\\node.exe" D:\\other\\server.mjs start',
  ), false);
  assert.equal(
    processCommandMatchesRecord({ command: 'node', args: [] }, 'node unrelated.mjs'),
    false,
  );
});

test('Windows process ownership can inspect a running process headlessly', {
  skip: process.platform !== 'win32',
}, () => {
  assert.match(processCommandLine(process.pid), /node(?:\.exe)?/iu);
});
