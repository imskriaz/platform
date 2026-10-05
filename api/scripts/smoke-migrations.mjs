import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const sourceURL = process.env.MIGRATION_DATABASE_URL || process.env.DATABASE_URL;
if (!sourceURL) throw new Error('MIGRATION_DATABASE_URL or DATABASE_URL is required.');
const databaseName = `platform_migration_smoke_${randomUUID().replaceAll('-', '')}`;
const maintenanceURL = new URL(sourceURL);
maintenanceURL.pathname = '/postgres';
const targetURL = new URL(sourceURL);
targetURL.pathname = `/${databaseName}`;
// Schema ownership and runtime acceptance use their separate configured logins.
const acceptanceURL = new URL(process.env.DATABASE_URL || sourceURL);
acceptanceURL.pathname = `/${databaseName}`;
const maintenance = new pg.Client({ connectionString: maintenanceURL.toString(), connectionTimeoutMillis: 10_000 });
const migrationsDirectories = [path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../db/migrations')];

async function authoritativeTableCount() {
  const tables = new Set();
  for (const directory of migrationsDirectories) {
    const migrationNames = (await readdir(directory)).filter((name) => /^\d+_.*\.sql$/u.test(name)).sort();
    for (const name of migrationNames) {
      const source = await readFile(path.join(directory, name), 'utf8');
      const up = source.split('-- +migrate Down', 1)[0] ?? '';
      for (const match of up.matchAll(/^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?(?:public\.)?([a-z][a-z0-9_]*)/gimu)) {
        tables.add(match[1]);
      }
      for (const match of up.matchAll(/^DROP TABLE\s+(?:IF EXISTS\s+)?(?:public\.)?([a-z][a-z0-9_]*)/gimu)) {
        tables.delete(match[1]);
      }
    }
  }
  return tables.size;
}

function runMigration(command) {
  const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'migrate.mjs');
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, command], {
      env: {
        ...process.env,
        DATABASE_URL: targetURL.toString(),
        MIGRATION_DATABASE_URL: targetURL.toString(),
        DEVELOPMENT_RESET_DATABASE: databaseName,
      },
      stdio: 'inherit',
      windowsHide: true,
    });
    child.once('error', reject);
    child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`Migration runner exited with status ${code}.`)));
  });
}

await maintenance.connect();
try {
  const expectedTables = await authoritativeTableCount();
  await maintenance.query(`CREATE DATABASE "${databaseName}"`);
  await runMigration('reset');
  const target = new pg.Client({ connectionString: acceptanceURL.toString(), connectionTimeoutMillis: 10_000 });
  await target.connect();
  try {
    await assertNearestAncestorResolution(target);
    await assertManagedChannelStateBoundary(target);
    await assertLongTermIntegrity(target);
    await assertMembershipExpiry(target);
    await assertFormTemplateAdmission(target);
    await assertConcurrentFormTemplateAdmission(target);
    await target.query('BEGIN');
    await target.query("SELECT set_config('app.is_platform_admin', 'true', true)");
    const result = await target.query(`
      SELECT
        (SELECT COUNT(*) FROM platform_applied_migration) AS migrations,
        (SELECT COUNT(*) FROM sites) AS sites,
        COUNT(*) FILTER (WHERE relation.relrowsecurity AND relation.relforcerowsecurity) AS forced,
        COUNT(*) AS tables
      FROM pg_class relation
      JOIN pg_namespace namespace ON namespace.oid=relation.relnamespace
      WHERE namespace.nspname='public'
        AND relation.relkind IN ('r','p')
        AND relation.relname<>'schema_migrations'`);
    await target.query('COMMIT');
    const row = result.rows[0];
    if (
      expectedTables < 1
      || Number(row?.migrations) < 1
      || Number(row?.sites) < 1
      || Number(row?.tables) !== expectedTables
      || Number(row?.forced) !== expectedTables
    ) {
      throw new Error(
        `Migration smoke coverage mismatch: expected ${expectedTables} tables; found ${row?.tables ?? 'unknown'} tables, `
        + `${row?.forced ?? 'unknown'} with forced RLS, ${row?.migrations ?? 'unknown'} applied migration records, `
        + `and ${row?.sites ?? 'unknown'} seeded Sites.`,
      );
    }
  } finally {
    await target.end();
  }
  console.log(`Migration smoke passed for ${databaseName}.`);
} finally {
  await maintenance.query('SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()', [databaseName]);
  await maintenance.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
  await maintenance.end();
}

async function assertFormTemplateAdmission(client) {
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.is_platform_admin', 'true', true)");
    const site = (await client.query('SELECT id::TEXT, network_id::TEXT FROM sites ORDER BY id LIMIT 1')).rows[0];
    const owner = (await client.query("INSERT INTO users(email,display_name) VALUES($1,'Template smoke') RETURNING id::TEXT", [`template-${randomUUID()}@example.test`])).rows[0].id;
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query("SELECT set_config('app.is_platform_admin','false',true), set_config('app.network_id',$1,true), set_config('app.site_id',$2,true), set_config('app.user_id',$3,true)", [site.network_id, site.id, owner]);
    await client.query(`INSERT INTO form_template(network_id,site_id,owner_user_id,template_key,name,schema)
      SELECT $1,$2,$3,'user-' || gen_random_uuid()::TEXT,'Template ' || n::TEXT,'{}'::JSONB FROM generate_series(1,97) n`, [site.network_id, site.id, owner]);
    await client.query('SAVEPOINT capacity');
    let rejected = false;
    try {
      await client.query("INSERT INTO form_template(network_id,site_id,owner_user_id,template_key,name,schema) VALUES($1,$2,$3,$4,'Overflow','{}')", [site.network_id, site.id, owner, `user-${randomUUID()}`]);
    } catch (error) { if (error.code !== 'P0001' || error.constraint !== 'form_template_capacity') throw error; rejected = true; }
    await client.query('ROLLBACK TO SAVEPOINT capacity');
    if (!rejected) throw new Error('Form template capacity was not enforced.');
    await client.query("SELECT set_config('app.user_id','',true)");
    if ((await client.query('SELECT id FROM form_template WHERE network_id=$1 AND site_id=$2', [site.network_id, site.id])).rowCount !== 0) throw new Error('Form templates escaped owner RLS.');
    await client.query("SELECT set_config('app.user_id',$1,true)", [owner]);
    await client.query("DELETE FROM form_template WHERE network_id=$1 AND site_id=$2 AND owner_user_id=$3 AND name='Template 1'", [site.network_id, site.id, owner]);
    await client.query("INSERT INTO form_template(network_id,site_id,owner_user_id,template_key,name,schema) VALUES($1,$2,$3,$4,'Replacement','{}')", [site.network_id, site.id, owner, `user-${randomUUID()}`]);
    const count = await client.query('SELECT COUNT(*)::INTEGER AS total FROM form_template WHERE network_id=$1 AND site_id=$2 AND owner_user_id=$3', [site.network_id, site.id, owner]);
    if (count.rows[0].total !== 97) throw new Error('Form template inventory admission changed existing data.');
    const rls = await client.query("SELECT relrowsecurity, relforcerowsecurity FROM pg_class WHERE oid='form_template'::regclass");
    if (!rls.rows[0].relrowsecurity || !rls.rows[0].relforcerowsecurity) throw new Error('Form template RLS is not forced.');
  } finally { await client.query('ROLLBACK'); }
}

async function assertConcurrentFormTemplateAdmission(client) {
  const { PostgreSQLFormsRepository } = await import('../src/plugins/forms/repository.ts');
  const { FormTemplateCapacityError, FormTemplateConflictError } = await import('../src/plugins/forms/errors.ts');
  const schema = { context_key: 'form', schema_key: 'smoke-template', revision: 'A'.repeat(43), groups: [] };
  let site, owner;
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.is_platform_admin','true',true)");
    site = (await client.query('SELECT id::TEXT, network_id::TEXT FROM sites ORDER BY id LIMIT 1')).rows[0];
    owner = (await client.query("INSERT INTO users(email,display_name) VALUES($1,'Concurrent template smoke') RETURNING id::TEXT", [`template-race-${randomUUID()}@example.test`])).rows[0].id;
    await client.query("SELECT set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),set_config('app.user_id',$3,true)", [site.network_id, site.id, owner]);
    await client.query(`INSERT INTO form_template(network_id,site_id,owner_user_id,template_key,name,schema)
      SELECT $1,$2,$3,'user-' || gen_random_uuid()::TEXT,'Template ' || n::TEXT,$4::JSONB FROM generate_series(1,96) n`, [site.network_id, site.id, owner, JSON.stringify(schema)]);
    await client.query('COMMIT');
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  const peers = [0, 1].map(() => new pg.Client({ connectionString: acceptanceURL.toString(), connectionTimeoutMillis: 5_000, statement_timeout: 15_000 }));
  try {
    await Promise.all(peers.map((peer) => peer.connect()));
    const repositories = peers.map((peer) => new PostgreSQLFormsRepository({}, async (_context, operation) => {
      await peer.query('BEGIN');
      try {
        await peer.query('SET LOCAL ROLE app_runtime');
        await peer.query("SELECT set_config('app.is_platform_admin','false',true),set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),set_config('app.user_id',$3,true)", [site.network_id, site.id, owner]);
        const result = await operation(peer);
        await peer.query('COMMIT');
        return result;
      } catch (error) { await peer.query('ROLLBACK'); throw error; }
    }));
    const tenant = { network_id: site.network_id, site_id: site.id };
    const context = { transactionContext: { networkId: site.network_id, siteId: site.id, userId: owner } };
    const results = await Promise.allSettled(repositories.map((repo, index) => repo.saveTemplate(tenant, context, { name: `Concurrent ${index}`, description: '', schema })));
    const accepted = results.filter((result) => result.status === 'fulfilled');
    const denied = results.filter((result) => result.status === 'rejected');
    if (accepted.length !== 1 || denied.length !== 1 || !(denied[0].reason instanceof FormTemplateCapacityError)) throw new Error('Concurrent template saves did not enforce the final slot.');
    const retry = { name: accepted[0].value.label, description: '', schema };
    const recovered = await Promise.all(repositories.map((repo) => repo.saveTemplate(tenant, context, retry)));
    if (recovered.some((value) => value.key !== accepted[0].value.key)) throw new Error('Concurrent template retries did not recover the same saved identity at capacity.');
    let conflict = false;
    try { await repositories[0].saveTemplate(tenant, context, { ...retry, description: 'Changed' }); }
    catch (error) { if (!(error instanceof FormTemplateConflictError)) throw error; conflict = true; }
    if (!conflict) throw new Error('Changed template retry did not conflict.');
    const count = await repositories[0].listTemplates(tenant, context);
    if (count.items.length !== 100) throw new Error('Concurrent admission hid or duplicated retained templates.');
  } finally { await Promise.all(peers.map((peer) => peer.end())); }
}

async function assertNearestAncestorResolution(client) {
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.is_platform_admin', 'true', true)");
    await client.query(`
      INSERT INTO networks (id, parent_network_id, name, phone, status) VALUES
        (901, NULL, 'Smoke root', '', 'active'),
        (902, 901, 'Smoke middle', '', 'active'),
        (903, 902, 'Smoke leaf', '', 'active')
    `);
    await client.query(`
      INSERT INTO channels (
        network_id, site_id, channel_key, channel_type, driver_key, name, status, priority
      ) VALUES
        (901, NULL, 'core.sms', 'sms', 'core.http-json', 'Smoke root SMS', 'enabled', 100),
        (902, NULL, 'core.sms', 'sms', 'core.http-json', 'Smoke middle SMS', 'enabled', 100)
    `);
    const resolved = await client.query(`
      WITH ancestors AS (
        SELECT network_id, depth FROM network_ancestor_chain(903)
      )
      SELECT channel.network_id::TEXT
      FROM channels AS channel
      JOIN ancestors AS ancestor ON ancestor.network_id = channel.network_id
      WHERE channel.channel_key = 'core.sms'
      ORDER BY ancestor.depth DESC
      LIMIT 1
    `);
    if (resolved.rows[0]?.network_id !== '902') {
      throw new Error('Three-level channel inheritance did not select the nearest explicit ancestor.');
    }
  } finally {
    await client.query('ROLLBACK');
  }
}

async function assertManagedChannelStateBoundary(client) {
  let channelId;
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.is_platform_admin', 'true', true)");
    const created = await client.query(`
      INSERT INTO channels (
        network_id, site_id, channel_key, channel_type, driver_key,
        name, status, priority
      ) VALUES (
        2, NULL, 'smoke.managed', 'mail',
        'core.smoke-managed', 'Migration smoke managed channel', 'enabled', 100
      ) RETURNING id::TEXT
    `);
    channelId = created.rows[0]?.id;
    if (!channelId) throw new Error('Managed channel migration smoke row was not created.');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }

  await client.query('BEGIN');
  try {
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query(`
      SELECT set_config('app.network_id', '1', true),
             set_config('app.is_platform_admin', 'false', true),
             set_config('app.is_network_admin', 'false', true),
             set_config('app.notification_delivery', 'true', true)
    `);
    await client.query(`
      INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_text)
      VALUES ($1::BIGINT, 'state.core.smoke-managed.credentials', 'text', 'sealed-smoke-state')
    `, [channelId]);
    await client.query(`
      UPDATE channels SET status = 'disabled' WHERE id = $1::BIGINT
    `, [channelId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw new Error(`Descendant delivery could not update its effective managed state: ${error.message}`);
  }

  await assertRejectedTransaction(client, async () => {
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query(`
      SELECT set_config('app.network_id', '1', true),
             set_config('app.is_platform_admin', 'false', true),
             set_config('app.is_network_admin', 'false', true),
             set_config('app.notification_delivery', 'true', true)
    `);
    await client.query(`
      INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_text)
      VALUES ($1::BIGINT, 'state.other-driver.web.credentials', 'text', 'sealed-smoke-state')
    `, [channelId]);
  }, 'delivery principal wrote state outside the channel exact driver namespace');

  await assertRejectedTransaction(client, async () => {
    await client.query("SELECT set_config('app.is_platform_admin', 'true', true)");
    await client.query(`
      UPDATE channels SET driver_key = 'replacement-managed.web'
      WHERE id = $1::BIGINT
    `, [channelId]);
  }, 'channel driver changed while its managed state still existed');

  let exactChannelId;
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.is_platform_admin', 'true', true)");
    const exact = await client.query(`
      INSERT INTO channels (
        network_id, site_id, channel_key, channel_type, driver_key,
        name, status, priority
      ) VALUES (
        1, NULL, 'smoke.managed', 'mail',
        'core.smoke-managed', 'Migration smoke exact channel', 'enabled', 100
      ) RETURNING id::TEXT
    `);
    exactChannelId = exact.rows[0]?.id;
    if (!exactChannelId) throw new Error('Managed exact channel smoke row was not created.');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }

  await assertRejectedTransaction(client, async () => {
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query(`
      SELECT set_config('app.network_id', '1', true),
             set_config('app.is_platform_admin', 'false', true),
             set_config('app.is_network_admin', 'false', true),
             set_config('app.notification_delivery', 'true', true)
    `);
    await client.query(`
      INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_text)
      VALUES (
        $1::BIGINT, 'state.core.smoke-managed.inaccessible',
        'text', 'sealed-smoke-state'
      )
    `, [channelId]);
  }, 'delivery principal wrote state to a shadowed ancestor channel');

  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.is_platform_admin', 'true', true)");
    await client.query('DELETE FROM channels WHERE id = $1::BIGINT', [exactChannelId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }

  await assertRejectedTransaction(client, async () => {
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query(`
      SELECT set_config('app.network_id', '1', true),
             set_config('app.is_platform_admin', 'false', true),
             set_config('app.is_network_admin', 'false', true),
             set_config('app.notification_delivery', 'true', true)
    `);
    await client.query(`
      INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_text)
      VALUES ($1::BIGINT, 'credential_ciphertext', 'text', 'forbidden')
    `, [channelId]);
  }, 'delivery principal wrote provider configuration outside state namespace');

  await assertRejectedTransaction(client, async () => {
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query(`
      SELECT set_config('app.network_id', '1', true),
             set_config('app.is_platform_admin', 'false', true),
             set_config('app.is_network_admin', 'false', true),
             set_config('app.notification_delivery', 'true', true)
    `);
    await client.query(`
      INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_text)
      VALUES (
        $1::BIGINT, 'state.core.smoke-managed.oversized',
        'text', repeat('x', 65536)
      )
    `, [channelId]);
  }, 'managed state exceeded its per-row byte quota');

  await assertRejectedTransaction(client, async () => {
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query(`
      SELECT set_config('app.network_id', '1', true),
             set_config('app.is_platform_admin', 'false', true),
             set_config('app.is_network_admin', 'false', true),
             set_config('app.notification_delivery', 'true', true)
    `);
    await client.query(`
      INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_text)
      SELECT $1::BIGINT,
             'state.core.smoke-managed.signal.session.smoke-' || series::TEXT,
             'text', repeat('x', 64000)
      FROM generate_series(1, 132) AS series
    `, [channelId]);
  }, 'managed state exceeded its per-channel byte quota');

  await assertRejectedTransaction(client, async () => {
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query(`
      SELECT set_config('app.network_id', '1', true),
             set_config('app.is_platform_admin', 'false', true),
             set_config('app.is_network_admin', 'false', true),
             set_config('app.notification_delivery', 'true', true)
    `);
    await client.query(`
      UPDATE channels SET name = 'forbidden mutation' WHERE id = $1::BIGINT
    `, [channelId]);
  }, 'delivery principal changed managed channel configuration');

  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.is_platform_admin', 'true', true)");
    await client.query('DELETE FROM channels WHERE id = $1::BIGINT', [channelId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function assertLongTermIntegrity(client) {
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.is_platform_admin', 'true', true)");
    const created = await client.query(`
      INSERT INTO networks (id, parent_network_id, name, phone, status) VALUES
        (920, NULL, 'Integrity root', '', 'active'),
        (921, 920, 'Integrity child', '', 'active')
      RETURNING id::TEXT, revision
    `);
    if (created.rows.some((row) => Number(row.revision) !== 1)) {
      throw new Error('A new Network did not start at revision one.');
    }
    const updated = await client.query(`
      UPDATE networks SET name = 'Integrity child updated' WHERE id = 921
      RETURNING revision
    `);
    if (Number(updated.rows[0]?.revision) !== 2) {
      throw new Error('A Network update did not advance its revision exactly once.');
    }

    await client.query(`
      INSERT INTO term (id, network_id, taxonomy, locale, name, slug, sort_order) VALUES
        (9201, 921, 'category', 'en', 'Integrity A', 'integrity-a', 0),
        (9202, 921, 'category', 'en', 'Integrity B', 'integrity-b', 1)
    `);
    await client.query('UPDATE term SET parent_term_id = 9202 WHERE id = 9201');
    await client.query('SAVEPOINT taxonomy_cycle');
    try {
      await client.query('UPDATE term SET parent_term_id = 9201 WHERE id = 9202');
      throw new Error('A taxonomy cycle was accepted.');
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT taxonomy_cycle');
      if (error.message === 'A taxonomy cycle was accepted.') throw error;
    }

    await client.query(`
      INSERT INTO member_types (
        scope_type, network_id, member_type_key, definition_state,
        singular_name, plural_name, description, status, is_default,
        allow_self_selection, directory_visibility, directory_filterable, sort_order
      ) VALUES
        ('network', 921, 'member', 'defined', 'Member', 'Members', '', 'active', FALSE, FALSE, 'visible', TRUE, 0),
        ('network', 921, 'integrity-default', 'defined', 'Integrity Member', 'Integrity Members', '', 'active', TRUE, FALSE, 'visible', TRUE, 1)
    `);
    const effectiveDefault = await client.query(`
      SELECT definition.member_type_key
      FROM member_types AS definition
      WHERE definition.id = effective_member_type_default_id(921)
    `);
    if (effectiveDefault.rows[0]?.member_type_key !== 'integrity-default') {
      throw new Error('A nearer non-default Member Type failed to mask the ancestor default.');
    }
  } finally {
    await client.query('ROLLBACK');
  }
}

async function assertMembershipExpiry(client) {
  await client.query('BEGIN');
  try {
    await client.query("SELECT set_config('app.is_platform_admin', 'true', true)");
    const role = await client.query("SELECT id::TEXT FROM roles WHERE scope_type = 'platform' AND role_key = 'user'");
    const roleId = role.rows[0]?.id;
    if (!roleId) throw new Error('The smoke User role is unavailable.');
    const plan = await client.query(`
      INSERT INTO user_membership_plans (
        network_id, plan_key, name, status, assigned_role_id, exit_role_id
      ) VALUES (1, 'expiry-smoke', 'Expiry smoke', 'active', $1::BIGINT, $1::BIGINT)
      RETURNING id::TEXT
    `, [roleId]);
    const membership = await client.query(`
      INSERT INTO user_memberships (
        network_id, user_id, user_membership_plan_id, idempotency_key,
        status, started_at, expires_at
      ) VALUES (
        1, 112, $1::BIGINT, 'c45cf1e4-4351-4e08-8437-f25bf2cb76a1',
        'active', NOW() - INTERVAL '2 days', NOW() - INTERVAL '1 day'
      ) RETURNING id::TEXT
    `, [plan.rows[0]?.id]);
    await client.query(`
      INSERT INTO role_assignments (
        user_id, role_id, scope_type, network_id, site_id,
        assignment_source, source_user_membership_id
      ) VALUES (112, $1::BIGINT, 'network', 1, NULL, 'user_membership', $2::BIGINT)
      ON CONFLICT ON CONSTRAINT role_assignments_scope_user_unique DO UPDATE
      SET role_id = EXCLUDED.role_id,
          assignment_source = EXCLUDED.assignment_source,
          source_user_membership_id = EXCLUDED.source_user_membership_id
    `, [roleId, membership.rows[0]?.id]);
    const expired = await client.query('SELECT expire_due_user_memberships(100) AS count');
    const result = await client.query(`
      SELECT membership.status, assignment.assignment_source,
             assignment.source_user_membership_id
      FROM user_memberships AS membership
      JOIN role_assignments AS assignment
        ON assignment.network_id = membership.network_id
       AND assignment.user_id = membership.user_id
       AND assignment.scope_type = 'network'
      WHERE membership.id = $1::BIGINT
    `, [membership.rows[0]?.id]);
    if (Number(expired.rows[0]?.count) !== 1
      || result.rows[0]?.status !== 'expired'
      || result.rows[0]?.assignment_source !== 'manual'
      || result.rows[0]?.source_user_membership_id !== null) {
      throw new Error('Due membership expiry did not atomically end access and release role provenance.');
    }
  } finally {
    await client.query('ROLLBACK');
  }
}

async function assertRejectedTransaction(client, operation, description) {
  await client.query('BEGIN');
  try {
    await operation();
  } catch {
    await client.query('ROLLBACK');
    return;
  }
  await client.query('ROLLBACK');
  throw new Error(`Migration smoke failed: ${description}.`);
}
