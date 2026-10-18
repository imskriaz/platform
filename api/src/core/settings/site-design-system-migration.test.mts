import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { migrationChecksum, migrationSQL } from '../../../../tools/postgres-migrations.mjs';
import { DESIGN_SYSTEM_KEYS } from './design-system.ts';

const migrationURL = new URL('../../../db/migrations/00039_site_design_system.sql', import.meta.url);

test('resolves canonical defaults, primary Site values, then local overrides', async () => {
  const source = await readFile(migrationURL, 'utf8');

  assert.match(source, /CREATE FUNCTION effective_site_design_system/u);
  assert.match(source, /WHERE network_id = p_network_id/u);
  assert.match(source, /setting_key LIKE 'design\.%'/u);
  assert.match(source, /JSONB_BUILD_OBJECT\('logo_asset_id',[\s\S]*icon_asset_id::TEXT FROM primary_site/u);
  assert.match(source, /defaults\.value[\s\S]*primary_site[\s\S]*p_site_id/u);
  assert.match(source, /effective_site_design_system\(site\.network_id, site\.id\) AS design_system/g);
  assert.match(source, /CREATE OR REPLACE VIEW active_site_resolution/u);
});

test('keeps the design values typed and runtime-only', async () => {
  const source = await readFile(migrationURL, 'utf8');

  assert.match(source, /WHEN 'text' THEN TO_JSONB\(setting\.value_text\)/u);
  assert.match(source, /WHEN 'integer' THEN TO_JSONB\(setting\.value_integer\)/u);
  assert.match(source, /WHEN 'decimal' THEN TO_JSONB\(setting\.value_decimal\)/u);
  assert.match(source, /REVOKE ALL ON FUNCTION effective_site_design_system[\s\S]*FROM PUBLIC/u);
  assert.match(source, /GRANT EXECUTE ON FUNCTION effective_site_design_system[\s\S]*TO app_runtime/u);
});

test('applied presentation migration 112 stays immutable and correction rollback restores its policies', async () => {
  const original = await readFile(new URL('../../../db/migrations/00112_site_presentation_settings_read.sql', import.meta.url), 'utf8');
  assert.equal(migrationChecksum(migrationSQL(original)), 'e8a1b93d66f44f8462c41dce77831b6efec8eddf38e0b749ed8504831cf832ab');
  const correction = await readFile(new URL('../../../db/migrations/00113_site_presentation_tenant_scope.sql', import.meta.url), 'utf8');
  const down = correction.split('-- +migrate Down')[1];
  assert.ok(down);
  assert.equal(down.replace(/^\s*DROP POLICY assets_presentation_read ON assets;\s*DROP POLICY setting_presentation_read ON setting;/u, '').trim(), migrationSQL(original));
});

test('public presentation correction grants exact-Site tagline and typed primary defaults without expanding writes', async () => {
  const correction = await readFile(new URL('../../../db/migrations/00113_site_presentation_tenant_scope.sql', import.meta.url), 'utf8');
  const source = migrationSQL(correction);
  assert.match(source, /CREATE POLICY setting_presentation_read ON setting FOR SELECT/u);
  assert.match(source, /app_network_matches\(network_id\)/u);
  assert.match(source, /app_site_matches\(site_id\) AND setting_key = 'tagline' AND value_kind = 'text'/u);
  assert.match(source, /value_kind IN \('text', 'integer', 'decimal'\)/u);
  assert.deepEqual([...source.matchAll(/'design\.([a-z_]+)'/gu)].map((match) => match[1]).sort(), [...DESIGN_SYSTEM_KEYS].sort());
  assert.match(source, /primary_site\.network_id = setting\.network_id[\s\S]*primary_site\.id = setting\.site_id AND primary_site\.is_primary = TRUE/u);
  assert.doesNotMatch(source, /SECURITY DEFINER|WITH CHECK|FOR ALL|FOR UPDATE|FOR INSERT/u);
  assert.match(source, /DROP POLICY assets_presentation_read ON assets;\s+DROP POLICY setting_presentation_read ON setting;/u);
  assert.match(source, /CREATE POLICY assets_presentation_read ON assets FOR SELECT/u);
  for (const table of ['setting', 'assets']) {
    assert.ok(source.includes(`current_site.network_id = ${table}.network_id AND app_site_matches(current_site.id)`));
  }
  assert.match(source, /status = 'active' AND storage_state = 'ready' AND mime_type LIKE 'image\/%'/u);
  assert.match(source, /assets\.id::TEXT = effective_site_design_system\(primary_site\.network_id, primary_site\.id\) ->> 'logo_asset_id'/u);
  assert.doesNotMatch(source, /current_setting\('app\.site_id'/u);
  assert.match(source, /DROP POLICY assets_presentation_read ON assets;/u);
});
