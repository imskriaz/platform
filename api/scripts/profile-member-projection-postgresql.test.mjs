import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';

const connectionString = process.env.DATABASE_URL;

test('Profile member values require an active same-Network viewer under runtime RLS', {
  skip: connectionString ? false : 'DATABASE_URL is not configured.',
}, async () => {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.is_platform_admin', 'true', true)`);
    const suffix = `${process.pid}-${Date.now()}`;
    const network = await client.query(`
      INSERT INTO networks(name) VALUES ($1) RETURNING id::TEXT AS id
    `, [`Profile projection ${suffix}`]);
    const networkId = network.rows[0].id;
    await client.query(`
      INSERT INTO sites(network_id, name, url, is_primary, status)
      VALUES ($1::BIGINT, 'Profile projection', $2, TRUE, 'private')
    `, [networkId, `http://profile-${suffix}.localhost:3000`]);
    const users = await client.query(`
      INSERT INTO users(email, display_name)
      VALUES ($1, 'Viewer'), ($2, 'Target')
      RETURNING id::TEXT AS id
    `, [`viewer-${suffix}@example.test`, `target-${suffix}@example.test`]);
    const [viewerId, targetId] = users.rows.map(({ id }) => id);
    await client.query(`
      INSERT INTO user_data(network_id, user_id, record_type, member_slug, role, status, joined_at)
      VALUES
        ($1::BIGINT, $2::BIGINT, 'membership', $3, 'member', 'active', NOW()),
        ($1::BIGINT, $4::BIGINT, 'membership', $5, 'member', 'active', NOW())
    `, [networkId, viewerId, `viewer-${suffix}`, targetId, `target-${suffix}`]);
    const root = await client.query(`
      INSERT INTO field_groups(network_id, context_key, schema_key, group_key, label, status)
      VALUES ($1::BIGINT, 'profile', 'default', 'profile', 'Profile', 'active')
      RETURNING id::TEXT AS id
    `, [networkId]);
    const section = await client.query(`
      INSERT INTO field_groups(network_id, parent_group_id, context_key, schema_key, group_key, label, status)
      VALUES ($1::BIGINT, $2::BIGINT, 'profile', 'default', 'about', 'About', 'active')
      RETURNING id::TEXT AS id
    `, [networkId, root.rows[0].id]);
    const definition = await client.query(`
      INSERT INTO fields(field_group_id, root_group_id, field_key, label, field_type, value_kind, status)
      VALUES ($1::BIGINT, $2::BIGINT, 'bio', 'Biography', 'text', 'text', 'active')
      RETURNING id::TEXT AS id
    `, [section.rows[0].id, root.rows[0].id]);
    await client.query(`SELECT set_config('app.network_id', $1, true)`, [networkId]);
    await client.query(`
      INSERT INTO user_data(user_id, record_type, field_id, value_kind, value_text)
      VALUES ($1::BIGINT, 'field', $2::BIGINT, 'text', 'Visible biography')
    `, [targetId, definition.rows[0].id]);

    await client.query('SET LOCAL ROLE app_runtime');
    await client.query(`
      SELECT set_config('app.user_id', $1, true),
             set_config('app.is_platform_admin', 'false', true),
             set_config('app.is_network_admin', 'false', true),
             set_config('app.is_site_admin', 'false', true)
    `, [viewerId]);
    const visible = await client.query(`
      SELECT member_id::TEXT AS member_id, field_id::TEXT AS field_id, value_text
      FROM profile_member_field_values($1::BIGINT, $2::BIGINT)
    `, [networkId, targetId]);
    assert.deepEqual(visible.rows, [{
      member_id: targetId,
      field_id: definition.rows[0].id,
      value_text: 'Visible biography',
    }]);

    await client.query(`SELECT set_config('app.user_id', '', true)`);
    const anonymous = await client.query(`
      SELECT COUNT(*)::INTEGER AS total
      FROM profile_member_field_values($1::BIGINT, $2::BIGINT)
    `, [networkId, targetId]);
    assert.equal(anonymous.rows[0].total, 0);
    await client.query('RESET ROLE');
    await client.query('ROLLBACK');
  } finally {
    await client.end();
  }
});
