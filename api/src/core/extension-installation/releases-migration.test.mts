import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('extension release migration preserves independent active and staged authorities', async () => {
  const source = await readFile(new URL('../../../db/migrations/00054_extension_installation_releases.sql', import.meta.url), 'utf8');

  for (const family of ['plugin', 'theme', 'language'] as const) {
    assert.match(source, new RegExp(`CREATE TABLE ${family}_installation_releases`, 'u'));
    assert.match(source, new RegExp(`CREATE UNIQUE INDEX ${family}_installation_releases_active_idx[^;]+WHERE state = 'active'`, 'su'));
    assert.match(source, new RegExp(`CREATE UNIQUE INDEX ${family}_installation_releases_staged_idx[^;]+WHERE state = 'staged'`, 'su'));
    assert.match(source, new RegExp(`ALTER TABLE ${family}_installation_releases FORCE ROW LEVEL SECURITY`, 'u'));
    assert.ok(source.includes(`REFERENCES ${family}_installations(${family}_key) ON DELETE RESTRICT`));
    assert.match(source, new RegExp(`INSERT INTO ${family}_installation_releases`, 'u'));
    assert.match(source, new RegExp(`ALTER TABLE ${family}_installations[\\s\\S]+?DROP COLUMN marketplace_release_id`, 'u'));
  }
});

test('release states retain the active release while a replacement remains staged or quarantined', async () => {
  const source = await readFile(new URL('../../../db/migrations/00054_extension_installation_releases.sql', import.meta.url), 'utf8');

  assert.match(source, /state IN \('staged', 'active', 'quarantined', 'retired'\)/u);
  assert.match(source, /state = 'active' AND activated_at IS NOT NULL/u);
  assert.match(source, /state = 'quarantined' AND quarantined_at IS NOT NULL/u);
  assert.match(source, /00054_extension_installation_releases is an irreversible authority cutover/u);
});
