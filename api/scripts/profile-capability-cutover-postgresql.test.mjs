import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import pg from 'pg';
import { migrationSQL } from './migrate.mjs';

const connectionString = process.env.MIGRATION_DATABASE_URL;
const source = await readFile(
  new URL('../db/migrations/00033_profile_capability_cutover.sql', import.meta.url),
  'utf8',
);
const cutover = migrationSQL(source);

test('Profile capability cutover deterministically merges matching rows and rejects conflicts', {
  skip: connectionString ? false : 'MIGRATION_DATABASE_URL is required for migration-owner acceptance.',
  timeout: 30_000,
}, async () => {
  const client = new pg.Client({
    connectionString,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 20_000,
  });
  await client.connect();
  try {
    await client.query('BEGIN');
    const role = await client.query("SELECT id::TEXT FROM roles WHERE role_key='user' ORDER BY id LIMIT 1");
    const roleId = role.rows[0]?.id;
    if (!roleId) throw new Error('Migration smoke requires the initial User role.');

    await client.query(`
      DELETE FROM role_capabilities
      WHERE role_id=$1::BIGINT AND capability_action IN ('cutover_same', 'cutover_conflict')
    `, [roleId]);
    await client.query(`
      INSERT INTO role_capabilities (role_id, capability_key, capability_action, effect)
      VALUES
        ($1::BIGINT, 'core.profile', 'cutover_same', TRUE),
        ($1::BIGINT, 'profile.profiles', 'cutover_same', TRUE)
    `, [roleId]);

    await client.query(cutover);
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query("SELECT set_config('app.is_platform_admin', 'true', TRUE)");
    const merged = await client.query(`
      SELECT capability_key, effect
      FROM role_capabilities
      WHERE role_id=$1::BIGINT AND capability_action='cutover_same'
    `, [roleId]);
    assert.deepEqual(merged.rows, [{ capability_key: 'profile.profiles', effect: true }]);
    await client.query('RESET ROLE');

    await client.query('SAVEPOINT conflicting_cutover');
    await client.query(`
      INSERT INTO role_capabilities (role_id, capability_key, capability_action, effect)
      VALUES
        ($1::BIGINT, 'core.member-types', 'cutover_conflict', TRUE),
        ($1::BIGINT, 'profile.types', 'cutover_conflict', FALSE)
    `, [roleId]);
    await assert.rejects(client.query(cutover), /conflicting legacy and Plugin policy/u);
    await client.query('ROLLBACK TO SAVEPOINT conflicting_cutover');
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
});
