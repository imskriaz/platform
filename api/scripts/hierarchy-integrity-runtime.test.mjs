import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test, { after, before } from 'node:test';
import pg from 'pg';
import { openPostgreSQLTestDatabase } from '../src/database/postgresql-test-database.mts';
import { PostgreSQLUserMembershipRepository } from '../src/plugins/memberships/repository.ts';
import { PostgreSQLProfileEligibilityReader } from '../src/plugins/profile/eligibility.ts';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  test('hierarchy integrity runtime coverage', { skip: 'DATABASE_URL is required for runtime-role acceptance.' }, () => {});
} else {
  let database;
  let pool;
  let runtimePool;
  before(async () => {
    database = await openPostgreSQLTestDatabase();
    await database.owner.query(`INSERT INTO member_types (
      scope_type, member_type_key, definition_state, singular_name, plural_name,
      description, status, is_default, allow_self_selection,
      directory_visibility, directory_filterable, sort_order
    ) VALUES ('platform', 'acceptance-member', 'defined', 'Member', 'Members',
      '', 'active', TRUE, FALSE, 'visible', FALSE, 0)`);
    const ownerURL = new URL(process.env.MIGRATION_DATABASE_URL ?? connectionString);
    ownerURL.pathname = new URL(database.runtimeConnectionString).pathname;
    const options = { max: 6, connectionTimeoutMillis: 5_000, idleTimeoutMillis: 5_000 };
    pool = new pg.Pool({ ...options, connectionString: ownerURL.toString() });
    runtimePool = new pg.Pool({ ...options, connectionString: database.runtimeConnectionString });
  });
  after(async () => {
    const results = await Promise.allSettled([pool?.end(), runtimePool?.end()]);
    await database?.close();
    const failure = results.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
  });

  // Fixture DDL is migration-owner work. Each acceptance branch below calls
  // setRuntimeRole before exercising RLS; no owner connection is used as
  // evidence for runtime authorization.

  test('global member slugs identify one user across sibling Networks', { concurrency: false }, async () => {
    await withRollback(pool, runtimePool, async (client) => {
      const suffix = uniqueSuffix();
      const parentId = await insertNetwork(client, `Slug parent ${suffix}`);
      const leftId = await insertNetwork(client, `Slug left ${suffix}`, parentId);
      const rightId = await insertNetwork(client, `Slug right ${suffix}`, parentId);
      const firstUserId = await insertUser(client, `slug-first-${suffix}@example.test`);
      const secondUserId = await insertUser(client, `slug-second-${suffix}@example.test`);
      const memberSlug = `shared-${suffix}`;

      await insertMembership(client, leftId, firstUserId, memberSlug);
      await insertMembership(client, rightId, firstUserId, memberSlug);

      await client.query('SAVEPOINT member_slug_collision');
      await expectDatabaseError(
        client.query(`
          INSERT INTO user_data (
            network_id, user_id, record_type, member_slug, role, status, joined_at
          ) VALUES ($1::BIGINT, $2::BIGINT, 'membership', $3, 'member', 'active', NOW())
        `, [rightId, secondUserId, memberSlug]),
        '23505',
        /member slug cannot identify different users/u,
      );
      await client.query('ROLLBACK TO SAVEPOINT member_slug_collision');

      const propagated = await client.query(`
        SELECT COUNT(*)::TEXT AS total
        FROM user_data
        WHERE record_type = 'membership'
          AND member_slug = $1
          AND user_id = $2::BIGINT
      `, [memberSlug, firstUserId]);
      assert.equal(propagated.rows[0]?.total, '2');
    });
  });

  test('member type definition and assignment race fails safely', { concurrency: false }, async () => {
    const migration = readFileSync(
      new URL('../db/migrations/00022_hierarchy_concurrency_integrity.sql', import.meta.url),
      'utf8',
    );
    assert.match(migration, /validate_user_data_member_type\(\)[\s\S]*VOLATILE/u);
    assert.match(migration, /member type key is immutable/u);
    assert.match(migration, /lock_active_effective_network_membership/u);
    assert.match(migration, /SECURITY DEFINER[\s\S]*SET row_security = off/u);

    const suffix = uniqueSuffix();
    const fixture = await createMemberTypeRaceFixture(pool, suffix);
    const definitionClient = await runtimePool.connect();
    let assignmentClient;
    try {
      assignmentClient = await runtimePool.connect();
      await beginRuntimeTransaction(definitionClient, fixture.networkId, fixture.userId);
      await beginRuntimeTransaction(assignmentClient, fixture.networkId, fixture.userId);
      const assignmentBackend = await assignmentClient.query('SELECT pg_backend_pid() AS pid');

      await definitionClient.query(`
        UPDATE member_types
        SET status = 'inactive'
        WHERE id = $1::BIGINT
      `, [fixture.memberTypeId]);

      const assignmentOutcome = assignmentClient.query(`
        UPDATE user_data
        SET member_type_key = $2
        WHERE id = $1::BIGINT
      `, [fixture.membershipId, fixture.memberTypeKey]).then(
        () => ({ ok: true }),
        (error) => ({ ok: false, error }),
      );

      await waitUntilBlocked(pool, assignmentBackend.rows[0]?.pid);
      await definitionClient.query('COMMIT');
      const outcome = await assignmentOutcome;
      assert.equal(outcome.ok, false, 'the assignment must not commit against the retired definition');
      assert.match(databaseError(outcome.error).message, /member type is not active|invalidate an existing assignment/u);
      await assignmentClient.query('ROLLBACK');

      const state = await pool.query(`
        SELECT definition.status AS definition_status,
               membership.member_type_key AS assigned_key
        FROM member_types AS definition
        JOIN user_data AS membership ON membership.id = $2::BIGINT
        WHERE definition.id = $1::BIGINT
      `, [fixture.memberTypeId, fixture.membershipId]);
      assert.deepEqual(state.rows[0], { definition_status: 'inactive', assigned_key: null });
      await expectDatabaseError(
        pool.query(`
          UPDATE member_types
          SET member_type_key = $2
          WHERE id = $1::BIGINT
        `, [fixture.memberTypeId, `${fixture.memberTypeKey}-renamed`]),
        '23514',
        /member type key is immutable/u,
      );
    } finally {
      await safeRollback(definitionClient);
      if (assignmentClient) await safeRollback(assignmentClient);
      definitionClient.release();
      assignmentClient?.release();
      // The disposable database owns committed race fixtures and their cleanup.
    }
  });

  test('role deletion inspection sees descendant dependencies hidden by runtime RLS', { concurrency: false }, async () => {
    await withRollback(pool, runtimePool, async (client) => {
      const suffix = uniqueSuffix();
      const rootId = await insertNetwork(client, `Role root ${suffix}`);
      const childId = await insertNetwork(client, `Role child ${suffix}`, rootId);
      const userId = await insertUser(client, `role-user-${suffix}@example.test`);
      await insertMembership(client, childId, userId, `role-${suffix}`);
      const roleKey = `custom.runtime-${suffix}`;
      const role = await client.query(`
        INSERT INTO roles (
          scope_type, role_key, definition_state, name, description, base_role_key, is_default
        ) VALUES ('platform', $1, 'defined', 'Runtime role', '', 'user', FALSE)
        RETURNING id::TEXT
      `, [roleKey]);
      const roleId = requiredRow(role).id;

      await client.query(`
        INSERT INTO role_assignments (
          user_id, role_id, scope_type, network_id, site_id, assignment_source
        ) VALUES ($1::BIGINT, $2::BIGINT, 'network', $3::BIGINT, NULL, 'manual')
      `, [userId, roleId, childId]);
      await client.query(`
        INSERT INTO user_membership_plans (
          network_id, plan_key, name, description, status, allow_self_enrollment,
          duration_days, eligibility_conditions, assigned_role_id, exit_role_id
        ) VALUES (
          $1::BIGINT, $2, 'Runtime plan', '', 'draft', FALSE,
          NULL, NULL, $3::BIGINT, $3::BIGINT
        )
      `, [childId, `runtime-${suffix}`, roleId]);

      await setRuntimeRole(client, {
        networkId: rootId,
        userId,
        networkAdmin: true,
      });
      const hidden = await client.query(`
        SELECT
          (SELECT COUNT(*)::TEXT FROM role_assignments WHERE role_id = $1::BIGINT) AS assignments,
          (SELECT COUNT(*)::TEXT FROM user_membership_plans
             WHERE assigned_role_id = $1::BIGINT OR exit_role_id = $1::BIGINT) AS plans
      `, [roleId]);
      assert.deepEqual(hidden.rows[0], { assignments: '0', plans: '0' });

      const inspected = await client.query(`
        SELECT source_role_id::TEXT, has_assignment, has_membership_plan
        FROM inspect_role_deletion_dependencies('network', $1::BIGINT, NULL, $2)
      `, [rootId, roleKey]);
      assert.deepEqual(inspected.rows[0], {
        source_role_id: roleId,
        has_assignment: true,
        has_membership_plan: true,
      });
    });
  });

  test('reparent rejects a dependency inherited from the old ancestor', { concurrency: false }, async () => {
    await withRollback(pool, runtimePool, async (client) => {
      const suffix = uniqueSuffix();
      const oldParentId = await insertNetwork(client, `Old parent ${suffix}`);
      const movingId = await insertNetwork(client, `Moving ${suffix}`, oldParentId);
      const newParentId = await insertNetwork(client, `New parent ${suffix}`);
      const userId = await insertUser(client, `reparent-user-${suffix}@example.test`);
      const memberTypeKey = `reparent-${suffix}`;
      await insertMemberType(client, oldParentId, memberTypeKey);
      await insertMembership(client, movingId, userId, `reparent-${suffix}`, memberTypeKey);

      await client.query('SAVEPOINT rejected_reparent');
      await expectDatabaseError(
        client.query('UPDATE networks SET parent_network_id = $2::BIGINT WHERE id = $1::BIGINT', [movingId, newParentId]),
        '23514',
        /Network reparent would invalidate inherited data: member_type_assignment/u,
      );
      await client.query('ROLLBACK TO SAVEPOINT rejected_reparent');
      const unchanged = await client.query(`
        SELECT parent_network_id::TEXT FROM networks WHERE id = $1::BIGINT
      `, [movingId]);
      assert.equal(unchanged.rows[0]?.parent_network_id, oldParentId);
    });
  });

  test('child Network admin lifecycle uses the active inherited member and Profile audience', { concurrency: false }, async () => {
    await withRollback(pool, runtimePool, async (client) => {
      const suffix = uniqueSuffix();
      const parentId = await insertNetwork(client, `Lifecycle parent ${suffix}`);
      const childId = await insertNetwork(client, `Lifecycle child ${suffix}`, parentId);
      const siblingId = await insertNetwork(client, `Lifecycle sibling ${suffix}`);
      const userId = await insertUser(client, `lifecycle-user-${suffix}@example.test`);
      const ordinaryUserId = await insertUser(client, `lifecycle-ordinary-${suffix}@example.test`);
      const memberTypeKey = `lifecycle-${suffix}`;
      const roleKey = `custom.lifecycle-${suffix}`;
      await insertMemberType(client, parentId, memberTypeKey);
      const membershipId = await insertMembership(
        client,
        parentId,
        userId,
        `lifecycle-${suffix}`,
        memberTypeKey,
        'network_admin',
      );
      await insertMembership(
        client,
        parentId,
        ordinaryUserId,
        `lifecycle-ordinary-${suffix}`,
      );
      const role = await client.query(`
        INSERT INTO roles (
          scope_type, network_id, role_key, definition_state, name, description,
          base_role_key, is_default
        ) VALUES ('network', $1::BIGINT, $2, 'defined', 'Lifecycle role', '', 'user', FALSE)
        RETURNING id::TEXT
      `, [parentId, roleKey]);
      await client.query(`
        INSERT INTO role_assignments (
          user_id, role_id, scope_type, network_id, site_id, assignment_source
        ) VALUES ($1::BIGINT, $2::BIGINT, 'network', $3::BIGINT, NULL, 'manual')
      `, [userId, requiredRow(role).id, parentId]);

      const platformField = await insertProfileField(client, null, `platform_${suffix}`, 'active');
      const inactiveField = await insertProfileField(client, null, `inactive_${suffix}`, 'inactive');
      const ancestorField = await insertProfileField(client, parentId, `ancestor_${suffix}`, 'active');
      const siblingField = await insertProfileField(client, siblingId, `sibling_${suffix}`, 'active');

      await setAdminNetworkContext(client, childId);
      await insertProfileValue(client, userId, platformField, 'platform-value');
      await insertProfileValue(client, userId, inactiveField, 'inactive-value');
      await insertProfileValue(client, userId, ancestorField, 'ancestor-value');
      await setAdminNetworkContext(client, siblingId);
      await insertProfileValue(client, userId, siblingField, 'sibling-value');

      await setRuntimeRole(client, {
        networkId: childId,
        userId,
        networkAdmin: true,
      });
      const repository = new PostgreSQLUserMembershipRepository(
        new PostgreSQLProfileEligibilityReader(),
        async (_context, operation) => operation(client),
      );
      const values = await repository.transact(
        { networkId: childId, userId, networkAdmin: true },
        (transaction) => transaction.get_eligibility_values(childId, userId),
      );

      assert.equal(values[`platform_${suffix}`], 'platform-value');
      assert.equal(values[`ancestor_${suffix}`], 'ancestor-value');
      assert.equal(values[`inactive_${suffix}`], undefined);
      assert.equal(values[`sibling_${suffix}`], undefined);
      assert.equal(values.member_type, memberTypeKey);
      assert.equal(values.role, roleKey);
      await repository.transact(
        { networkId: childId, userId, networkAdmin: true },
        (transaction) => transaction.lock_network_member(childId, userId),
      );
      await setRuntimeContext(client, {
        networkId: childId,
        userId: ordinaryUserId,
        networkAdmin: false,
      });
      await client.query('SAVEPOINT unauthorized_membership_lock');
      await expectDatabaseError(
        client.query(`
          SELECT lock_active_effective_network_membership($1::BIGINT, $2::BIGINT)
        `, [childId, userId]),
        '42501',
        /effective membership lock is not authorized/u,
      );
      await client.query('ROLLBACK TO SAVEPOINT unauthorized_membership_lock');
      assert.equal(
        (await client.query('SELECT id::TEXT FROM user_data WHERE id = $1::BIGINT', [membershipId])).rows[0]?.id,
        membershipId,
      );
    });
  });
}
async function withRollback(pool, runtimePool, operation) {
  const owner = await pool.connect();
  let runtime;
  let current = owner;
  const client = {
    query: (...args) => current.query(...args),
    async enterRuntime() {
      if (runtime) return;
      runtime = await runtimePool.connect();
      // The runtime login cannot see another connection's uncommitted fixtures.
      // Committed setup stays inside this suite's disposable database.
      await owner.query('COMMIT');
      await runtime.query('BEGIN');
      await runtime.query("SET LOCAL statement_timeout = '5s'");
      await runtime.query("SET LOCAL lock_timeout = '2s'");
      current = runtime;
    },
  };
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL statement_timeout = '5s'");
    await client.query("SET LOCAL lock_timeout = '2s'");
    return await operation(client);
  } finally {
    await safeRollback(owner);
    if (runtime) { await safeRollback(runtime); runtime.release(); }
    owner.release();
  }
}

async function beginRuntimeTransaction(client, networkId, userId) {
  await client.query('BEGIN');
  await client.query("SET LOCAL statement_timeout = '5s'");
  await client.query("SET LOCAL lock_timeout = '3s'");
  await setRuntimeRole(client, { networkId, userId, networkAdmin: true });
}

async function setRuntimeRole(client, context) {
  await client.enterRuntime?.();
  await client.query('SET LOCAL ROLE app_runtime');
  await setRuntimeContext(client, context);
}

async function setRuntimeContext(client, context) {
  await client.query("SELECT set_config('app.network_id', $1, TRUE)", [context.networkId ?? '']);
  await client.query("SELECT set_config('app.site_id', $1, TRUE)", [context.siteId ?? '']);
  await client.query("SELECT set_config('app.user_id', $1, TRUE)", [context.userId ?? '']);
  await client.query("SELECT set_config('app.is_platform_admin', $1, TRUE)", [context.platformAdmin ? 'true' : 'false']);
  await client.query("SELECT set_config('app.is_network_admin', $1, TRUE)", [context.networkAdmin ? 'true' : 'false']);
  await client.query("SELECT set_config('app.is_site_admin', $1, TRUE)", [context.siteAdmin ? 'true' : 'false']);
}

async function setAdminNetworkContext(client, networkId) {
  await client.query("SELECT set_config('app.network_id', $1, TRUE)", [networkId]);
}

async function insertNetwork(client, name, parentNetworkId = null) {
  const result = await client.query(`
    INSERT INTO networks (name, parent_network_id, phone, status)
    VALUES ($1, $2::BIGINT, '', 'active')
    RETURNING id::TEXT
  `, [name, parentNetworkId]);
  const id = requiredRow(result).id;
  await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,$2,$3,true,'public')", [id, name, `https://integrity-${randomUUID()}.example.test`]);
  return id;
}

async function insertUser(client, email) {
  const result = await client.query(`
    INSERT INTO users (email, display_name, status)
    VALUES ($1, 'Runtime integrity user', 'active')
    RETURNING id::TEXT
  `, [email]);
  return requiredRow(result).id;
}

async function insertMembership(
  client,
  networkId,
  userId,
  memberSlug,
  memberTypeKey = null,
  role = 'member',
) {
  const result = await client.query(`
    INSERT INTO user_data (
      network_id, user_id, record_type, member_slug, role, status, joined_at, member_type_key
    ) VALUES ($1::BIGINT, $2::BIGINT, 'membership', $3, $4, 'active', NOW(), $5)
    RETURNING id::TEXT
  `, [networkId, userId, memberSlug, role, memberTypeKey]);
  return requiredRow(result).id;
}

async function insertMemberType(client, networkId, memberTypeKey) {
  const result = await client.query(`
    INSERT INTO member_types (
      scope_type, network_id, member_type_key, definition_state,
      singular_name, plural_name, description, status, is_default,
      allow_self_selection, directory_visibility, directory_filterable, sort_order
    ) VALUES (
      'network', $1::BIGINT, $2, 'defined',
      'Runtime member', 'Runtime members', '', 'active', FALSE,
      FALSE, 'visible', FALSE, 100
    )
    RETURNING id::TEXT
  `, [networkId, memberTypeKey]);
  return requiredRow(result).id;
}

async function insertProfileField(client, networkId, fieldKey, status) {
  const group = await client.query(`
    INSERT INTO field_groups (
      network_id, site_id, parent_group_id, context_key, schema_key, group_key,
      label, description, sort_order, status
    ) VALUES (
      $1::BIGINT, NULL, NULL, 'profile', 'default', $2,
      'Runtime group', '', 100, 'active'
    )
    RETURNING id::TEXT
  `, [networkId, `group_${fieldKey}`]);
  const groupId = requiredRow(group).id;
  const field = await client.query(`
    INSERT INTO fields (
      field_group_id, root_group_id, field_key, label, field_type, value_kind,
      is_required, is_searchable, sort_order, status
    ) VALUES (
      $1::BIGINT, $1::BIGINT, $2, 'Runtime field', 'text', 'text',
      FALSE, FALSE, 100, $3
    )
    RETURNING id::TEXT
  `, [groupId, fieldKey, status]);
  return requiredRow(field).id;
}

async function insertProfileValue(client, userId, fieldId, value) {
  await client.query(`
    INSERT INTO user_data (
      network_id, user_id, record_type, field_id, value_kind, value_text
    ) VALUES (NULL, $1::BIGINT, 'field', $2::BIGINT, 'text', $3)
  `, [userId, fieldId, value]);
}

async function createMemberTypeRaceFixture(pool, suffix) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const networkId = await insertNetwork(client, `Race network ${suffix}`);
    const userId = await insertUser(client, `race-user-${suffix}@example.test`);
    const memberTypeKey = `race-${suffix}`;
    const memberTypeId = await insertMemberType(client, networkId, memberTypeKey);
    const membershipId = await insertMembership(client, networkId, userId, `race-${suffix}`);
    await client.query('COMMIT');
    return { networkId, userId, memberTypeKey, memberTypeId, membershipId };
  } catch (error) {
    await safeRollback(client);
    throw error;
  } finally {
    client.release();
  }
}

async function waitUntilBlocked(pool, backendPid) {
  assert.ok(Number.isInteger(backendPid), 'assignment backend PID is required');
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const result = await pool.query(`
      SELECT CARDINALITY(pg_blocking_pids($1::INTEGER)) > 0 AS blocked
    `, [backendPid]);
    if (result.rows[0]?.blocked) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.fail('the assignment did not wait on the member type definition lock');
}

async function expectDatabaseError(operation, expectedCode, expectedMessage) {
  await assert.rejects(operation, (error) => {
    const candidate = databaseError(error);
    assert.equal(candidate.code, expectedCode);
    assert.match(candidate.message, expectedMessage);
    return true;
  });
}

function databaseError(error) {
  assert.ok(error instanceof Error);
  return error;
}

function requiredRow(result) {
  const row = result.rows[0];
  assert.ok(row, 'database statement did not return its required row');
  return row;
}

async function safeRollback(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // A disconnected client has already discarded its transaction.
  }
}

function uniqueSuffix() {
  return randomUUID().replaceAll('-', '').slice(0, 12);
}
