import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(
  new URL('../db/migrations/00035_form_type_no_address.sql', import.meta.url),
  'utf8',
);

test('keeps one Form model without a stored address or type', () => {
  assert.match(migration, /ADD COLUMN IF NOT EXISTS view_count/u);
  assert.match(migration, /DROP COLUMN IF EXISTS slug/u);
});

test('removes the temporary Form type in a follow-up clean cutover', async () => {
  const removal = await readFile(new URL('../db/migrations/00036_remove_form_type.sql', import.meta.url), 'utf8');
  assert.match(removal, /DROP COLUMN IF EXISTS form_type/u);
});
