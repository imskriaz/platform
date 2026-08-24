import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('package installation state has one database-managed optimistic revision', async () => {
  const migration = await readFile(
    new URL('../../../db/migrations/00028_package_installation_revision.sql', import.meta.url),
    'utf8',
  );

  assert.match(migration, /ADD COLUMN revision BIGINT NOT NULL DEFAULT 1/u);
  assert.match(migration, /CHECK \(revision > 0\)/u);
  assert.match(migration, /NEW\.revision = OLD\.revision \+ 1/u);
  assert.match(migration, /BEFORE UPDATE ON package_installations/u);
});
