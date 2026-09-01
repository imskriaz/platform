import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../db/migrations/00057_profile_member_projection.sql', import.meta.url), 'utf8');

test('Profile member projection is a bounded security-definer function', () => {
  assert.match(migration, /CREATE FUNCTION profile_member_field_values\(\s*target_network_id BIGINT,\s*target_user_id BIGINT\s*\)/u);
  assert.match(migration, /SECURITY DEFINER\s*SET search_path = pg_catalog, public/u);
  assert.match(migration, /membership\.membership_status = 'active'/u);
  assert.match(migration, /account\.status = 'active'/u);
  assert.match(migration, /ROWS 501/u);
  assert.match(migration, /ORDER BY values\.field_id NULLS LAST, values\.occurrence_path\s*LIMIT 501/u);
  assert.match(migration, /app_is_platform_admin\(\)/u);
  assert.match(migration, /REVOKE ALL ON FUNCTION profile_member_field_values\(BIGINT, BIGINT\) FROM PUBLIC/u);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION profile_member_field_values\(BIGINT, BIGINT\) TO app_runtime/u);
});
