import assert from 'node:assert/strict';
import test from 'node:test';

import { databaseMigrationCommand } from './platform.mjs';

test('development startup uses guarded recovery while production remains strict', () => {
  assert.equal(databaseMigrationCommand('dev'), 'dev-up');
  assert.equal(databaseMigrationCommand('start'), 'up');
});
