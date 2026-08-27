import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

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
