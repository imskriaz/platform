import assert from 'node:assert/strict';
import test from 'node:test';
import { migrationSQL, migrationVersion } from './migrate.mjs';

test('extracts one numbered forward migration without its destructive section', () => {
  assert.equal(migrationVersion('00001_schema.sql'), 1);
  assert.equal(migrationVersion('notes.sql'), undefined);
  assert.equal(migrationSQL('-- +migrate Up\nSELECT 1;\n-- +migrate Down\nDROP TABLE example;'), 'SELECT 1;');
});

test('rejects missing or empty forward migration sections', () => {
  assert.throws(() => migrationSQL('SELECT 1;'));
  assert.throws(() => migrationSQL('-- +migrate Up\n-- +migrate Down'));
});
