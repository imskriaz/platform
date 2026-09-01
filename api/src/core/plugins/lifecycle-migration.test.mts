import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('compiled Plugin lifecycle ledger is global, bounded, ordered, and forced-RLS', async () => {
  const source = await readFile(new URL('../../../db/migrations/00056_plugin_lifecycle_ledger.sql', import.meta.url), 'utf8');

  assert.match(source, /CREATE TABLE compiled_plugin_lifecycle/u);
  assert.match(source, /plugin_key VARCHAR\(64\) PRIMARY KEY/u);
  assert.match(source, /CREATE TABLE compiled_plugin_migrations/u);
  assert.match(source, /PRIMARY KEY \(plugin_key, migration_id\)/u);
  assert.match(source, /UNIQUE \(plugin_key, migration_order\)/u);
  assert.match(source, /migration_order BETWEEN 0 AND 127/u);
  assert.match(source, /REFERENCES compiled_plugin_lifecycle\(plugin_key\) ON DELETE CASCADE/u);
  assert.match(source, /ALTER TABLE compiled_plugin_lifecycle FORCE ROW LEVEL SECURITY/u);
  assert.match(source, /ALTER TABLE compiled_plugin_migrations FORCE ROW LEVEL SECURITY/u);
  assert.doesNotMatch(source, /network_id|site_id/u);
  assert.match(source, /irreversible lifecycle authority/u);
});
