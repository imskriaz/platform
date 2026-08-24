import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(
  new URL('../db/migrations/00020_network_closure_projection.sql', import.meta.url),
  'utf8',
);

test('Network closure is an indexed rebuildable projection, not a second authority', () => {
  assert.match(migration, /parent_network_id remains the sole hierarchy authority/u);
  assert.match(migration, /CREATE TABLE network_closure/u);
  assert.match(migration, /CREATE FUNCTION rebuild_network_closure\(\)/u);
  assert.match(migration, /FROM networks AS network/u);
  assert.match(migration, /network_closure_descendant_distance_idx/u);
  assert.match(migration, /network_closure_ancestor_distance_idx/u);
  assert.match(migration, /REVOKE ALL ON TABLE network_closure FROM PUBLIC/u);
  assert.match(migration, /REVOKE ALL ON TABLE network_closure FROM app_runtime/u);
  assert.match(migration, /ALTER TABLE network_closure ENABLE ROW LEVEL SECURITY/u);
  assert.match(migration, /ALTER TABLE network_closure FORCE ROW LEVEL SECURITY/u);
});

test('raw ancestor and descendant helpers use only indexed closure lookups', () => {
  const ancestor = migration.slice(
    migration.indexOf('CREATE OR REPLACE FUNCTION network_ancestor_chain_raw'),
    migration.indexOf('CREATE FUNCTION network_descendant_chain_raw'),
  );
  const descendant = migration.slice(
    migration.indexOf('CREATE FUNCTION network_descendant_chain_raw'),
    migration.indexOf('CREATE OR REPLACE FUNCTION network_descendant_chain'),
  );

  assert.match(ancestor, /FROM network_closure AS closure/u);
  assert.match(ancestor, /closure\.descendant_network_id = candidate_network_id/u);
  assert.doesNotMatch(ancestor, /WITH RECURSIVE/u);
  assert.match(descendant, /FROM network_closure AS closure/u);
  assert.match(descendant, /closure\.ancestor_network_id = candidate_network_id/u);
  assert.doesNotMatch(descendant, /WITH RECURSIVE/u);
  assert.match(migration, /REVOKE ALL ON FUNCTION network_ancestor_chain_raw\(BIGINT\) FROM app_runtime/u);
  assert.match(migration, /REVOKE ALL ON FUNCTION network_descendant_chain_raw\(BIGINT\) FROM app_runtime/u);
});

test('closure maintenance preserves subtree paths and rejects cycles at arbitrary depth', () => {
  assert.match(migration, /CREATE TRIGGER networks_maintain_closure/u);
  assert.match(migration, /pg_advisory_xact_lock\(1095649614, 1\)/u);
  assert.match(migration, /old_external_ancestors AS MATERIALIZED/u);
  assert.match(migration, /new_ancestor\.distance \+ 1 \+ moved_descendant\.distance/u);
  assert.match(migration, /Network hierarchy cannot contain a cycle/u);
  assert.match(migration, /visited_network_ids/u);
  assert.doesNotMatch(migration, /distance\s*</u);
  assert.doesNotMatch(migration, /depth\s*</u);
});
