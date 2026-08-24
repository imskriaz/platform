import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(
  new URL('../db/migrations/00016_managed_channel_state.sql', import.meta.url),
  'utf8',
);

test('managed state is generic and bound to the channel exact driver namespace', () => {
  assert.doesNotMatch(migration, /baileys|whatsapp/ui);
  assert.match(
    migration,
    /managed_channel_state_key_matches_driver[\s\S]*'state\.' \|\| candidate_driver_key \|\| '\.'/u,
  );
  assert.match(
    migration.match(/CREATE FUNCTION enforce_managed_channel_state[\s\S]*?\n\$\$;/u)?.[0] ?? '',
    /SECURITY DEFINER/u,
  );
  assert.match(
    migration,
    /NEW\.driver_key IS DISTINCT FROM OLD\.driver_key[\s\S]*meta\.meta_key LIKE 'state\.%'/u,
  );
  assert.match(migration, /state must be cleared before replacing its driver/u);
});

test('managed state has bounded row and aggregate channel quotas', () => {
  assert.match(migration, /channel_meta_managed_state_size_check/u);
  assert.match(migration, /OCTET_LENGTH\(meta_key\)[\s\S]*<= 65536/u);
  assert.match(migration, /existing_rows >= 2048/u);
  assert.match(migration, /existing_bytes \+ new_bytes > 8388608/u);
  assert.match(
    migration,
    /pg_advisory_xact_lock[\s\S]*'managed-channel-state:' \|\| NEW\.channel_id::TEXT/u,
  );
});

test('delivery state writes resolve only the effective ancestor channel', () => {
  assert.match(migration, /CREATE FUNCTION app_notification_channel_is_effective/u);
  assert.match(migration, /CREATE FUNCTION notification_channel_is_effective_for_network/u);
  assert.match(migration, /network_ancestor_chain_raw\(target_network_id\)/u);
  assert.match(migration, /channel\.channel_type = candidate\.channel_type/u);
  assert.match(migration, /ORDER BY ancestor\.distance_from_candidate NULLS LAST, channel\.id/u);
  assert.match(
    migration,
    /channel_meta_managed_delivery_insert[\s\S]*app_is_notification_delivery\(\)[\s\S]*app_managed_channel_state_access\(channel_id, meta_key\)/u,
  );
  assert.match(migration, /channel_meta_managed_delivery_update/u);
  assert.match(migration, /channel_meta_managed_delivery_delete/u);
  assert.match(
    migration,
    /effective_network_package_status\([\s\S]*SPLIT_PART\(channel\.driver_key, '\.', 1\)[\s\S]*'module'[\s\S]*= 'enabled'/u,
  );
});

test('delivery may only disable the exact managed channel', () => {
  assert.match(
    migration,
    /channels_managed_delivery_disable[\s\S]*app_managed_channel_has_state\(id\)[\s\S]*status = 'disabled'/u,
  );
  assert.match(
    migration,
    /NEW\.status <> 'disabled'[\s\S]*NEW\.driver_key IS DISTINCT FROM OLD\.driver_key[\s\S]*NEW\.priority IS DISTINCT FROM OLD\.priority/u,
  );
  assert.match(
    migration,
    /notification delivery may only disable its exact managed channel/u,
  );
});
