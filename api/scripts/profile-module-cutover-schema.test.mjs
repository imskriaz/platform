import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(
  new URL('../db/migrations/00033_profile_capability_cutover.sql', import.meta.url),
  'utf8',
);

test('moves persisted Profile policy without aliases or nondeterministic uniqueness conflicts', () => {
  assert.match(migration, /WHEN 'core\.profile' THEN 'profile\.profiles'/u);
  assert.match(migration, /WHEN 'core\.member-types' THEN 'profile\.types'/u);
  assert.match(migration, /current\.effect IS DISTINCT FROM legacy\.effect/u);
  assert.match(migration, /RAISE EXCEPTION 'Profile capability cutover found conflicting/u);
  assert.match(migration, /DELETE FROM role_capabilities AS current[\s\S]*current\.effect = legacy\.effect/u);
  assert.match(migration, /irreversible Plugin boundary/u);
});
