import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('the standalone Marketplace owns and applies its schema migration', async () => {
  const migrator = await readFile(new URL('../scripts/migrate.mjs', import.meta.url), 'utf8');
  const migration = await readFile(new URL('../db/migrations/00009_package_marketplace.sql', import.meta.url), 'utf8');
  assert.match(migrator, /db['"], 'migrations'/u);
  assert.match(migrator, /alumnicommons\.marketplace\.schema-migrations/u);
  assert.match(migration, /CREATE TABLE package_marketplace_entries/u);
  assert.match(migration, /CREATE TABLE package_marketplace_releases/u);
});

test('the Marketplace resolves authorization scope from PLATFORM_URL, not its public host', async () => {
  const server = await readFile(new URL('./server.ts', import.meta.url), 'utf8');
  const database = await readFile(new URL('./database.ts', import.meta.url), 'utf8');
  assert.match(server, /const platformURL = configuredPlatformURL\(\)/u);
  assert.match(server, /WHERE url = \$1 AND path_prefix = '\/' AND is_primary/u);
  assert.match(server, /membership\.membership_id IS NOT NULL/u);
  assert.doesNotMatch(server, /membership\.id IS NOT NULL/u);
  assert.doesNotMatch(server, /\[marketplaceURL\.origin\]/u);
  assert.match(server, /sessionTokenHash: hash/u);
  assert.match(database, /set_config\('app\.session_token_hash'/u);
});
