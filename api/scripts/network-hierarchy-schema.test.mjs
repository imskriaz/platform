import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(
  new URL('../db/migrations/00010_network_hierarchy.sql', import.meta.url),
  'utf8',
);

test('Network hierarchy has one indexed nullable parent authority', () => {
  assert.match(migration, /ADD COLUMN parent_network_id BIGINT;/u);
  assert.match(migration, /FOREIGN KEY \(parent_network_id\) REFERENCES networks\(id\)/u);
  assert.match(migration, /CHECK \(parent_network_id IS NULL OR parent_network_id <> id\)/u);
  assert.match(migration, /CREATE INDEX networks_parent_network_idx/u);
});

test('canonical ancestor traversal supports arbitrary depth and remains cycle safe', () => {
  assert.match(migration, /CREATE FUNCTION network_ancestor_chain_raw\(candidate_network_id BIGINT\)/u);
  assert.match(migration, /CREATE FUNCTION network_ancestor_chain\(candidate_network_id BIGINT\)/u);
  assert.match(migration, /CREATE FUNCTION network_descendant_chain\(candidate_network_id BIGINT\)/u);
  assert.match(migration, /CREATE FUNCTION app_network_ancestor_matches\(candidate_network_id BIGINT\)/u);
  assert.match(migration, /SECURITY DEFINER/u);
  assert.match(migration, /app_network_matches\(network\.id\)/u);
  assert.doesNotMatch(migration, /distance_from_candidate\s*</u);
  assert.match(migration, /NOT parent\.id = ANY\(ancestors\.visited_network_ids\)/u);
  assert.match(migration, /network_ancestor_chain_raw\(authorized\.id\)/u);
  assert.match(migration, /REVOKE ALL ON FUNCTION network_ancestor_chain_raw\(BIGINT\) FROM PUBLIC/u);
  assert.match(migration, /child\.parent_network_id = descendants\.network_id/u);
  assert.match(migration, /ORDER BY ordered\.depth/u);
});

test('hierarchy writes reject cycles and inactive parents', () => {
  assert.match(migration, /CREATE TRIGGER networks_enforce_hierarchy/u);
  assert.match(migration, /parent Network must be active/u);
  assert.match(migration, /Network hierarchy cannot contain a cycle/u);
  assert.match(migration, /a parent Network must remain active/u);
  assert.doesNotMatch(migration, /cannot exceed \d+ levels/u);
});
