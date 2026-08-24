import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(
  new URL('../db/migrations/00015_configuration_hierarchy.sql', import.meta.url),
  'utf8',
);

test('configuration inheritance broadens reads without broadening writes', () => {
  assert.match(migration, /CREATE POLICY packages_ancestor_read ON packages FOR SELECT/u);
  assert.match(migration, /CREATE POLICY channels_network_ancestor_read ON channels FOR SELECT/u);
  assert.match(migration, /CREATE POLICY channel_meta_network_ancestor_read ON channel_meta FOR SELECT/u);
  assert.match(migration, /app_network_ancestor_matches\(network_id\)/u);
  assert.doesNotMatch(migration, /FOR (?:ALL|INSERT|UPDATE|DELETE)/u);
});

test('package-backed configuration uses one nearest-child lifecycle resolver', () => {
  assert.match(migration, /CREATE FUNCTION effective_network_package_status/u);
  assert.match(migration, /ORDER BY ancestor\.depth DESC NULLS LAST/u);
  assert.match(migration, /REVOKE ALL ON FUNCTION effective_network_package_status/u);
});

test('Site themes resolve exact Site then nearest Network ancestor then Platform', () => {
  assert.match(migration, /CREATE OR REPLACE FUNCTION effective_site_theme_key/u);
  assert.match(migration, /network_ancestor_chain_raw\(target_network_id\)/u);
  assert.doesNotMatch(migration, /distance_from_target\s*</u);
  assert.match(migration, /package\.network_id = target_network_id[\s\S]*package\.site_id = target_site_id/u);
  assert.match(migration, /JOIN packages AS package[\s\S]*package\.network_id = lineage\.network_id/u);
  assert.match(migration, /DISTINCT ON \(candidate\.package_key\)/u);
  assert.match(migration, /candidate\.scope_priority DESC,[\s\S]*candidate\.network_distance/u);
  assert.match(migration, /REVOKE ALL ON FUNCTION effective_site_theme_key/u);
});
