import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { openPostgreSQLTestDatabase } from '../src/database/postgresql-test-database.mts';
import { migrationSQL } from './migrate.mjs';

const connectionString = process.env.MIGRATION_DATABASE_URL;
const source = await readFile(
  new URL('../db/migrations/00033_profile_capability_cutover.sql', import.meta.url),
  'utf8',
);
const cutover = migrationSQL(source);

test('Profile capability cutover deterministically merges matching rows and rejects conflicts', {
  skip: connectionString && process.env.DATABASE_URL ? false : 'MIGRATION_DATABASE_URL and DATABASE_URL are required for owner/runtime acceptance.',
  timeout: 30_000,
}, async () => {
  const database = await openPostgreSQLTestDatabase();
  const client = database.owner;
  const runtime = database.runtime;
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
    await client.query('COMMIT');
    await runtime.query('BEGIN');
    await runtime.query('SET LOCAL ROLE app_runtime');
    await runtime.query("SELECT set_config('app.is_platform_admin', 'true', TRUE)");
    const merged = await runtime.query(`
      SELECT capability_key, effect
      FROM role_capabilities
      WHERE role_id=$1::BIGINT AND capability_action='cutover_same'
    `, [roleId]);
    assert.deepEqual(merged.rows, [{ capability_key: 'profile.profiles', effect: true }]);
    await runtime.query('ROLLBACK');
    await client.query('BEGIN');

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
    await runtime.query('ROLLBACK').catch(() => undefined);
    await database.close();
  }
});
