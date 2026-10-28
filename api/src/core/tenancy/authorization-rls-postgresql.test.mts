import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';

const connectionString = process.env.DATABASE_URL;
const postgresUnavailable = 'DATABASE_URL is not configured for PostgreSQL integration testing.';

test('every runtime-accessible application table forces row security under a restricted role', {
  skip: connectionString ? false : postgresUnavailable,
  timeout: 30_000,
}, async () => {
  await withRuntimeTransaction(async (client) => {
    const role = await client.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
      'SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user');
    assert.deepEqual(role.rows, [{ rolsuper: false, rolbypassrls: false }]);
    const unsecured = await client.query<{ relation: string }>(`
      SELECT relation.oid::regclass::TEXT AS relation
      FROM pg_class AS relation JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'public' AND relation.relkind IN ('r', 'p')
        AND has_table_privilege(relation.oid, 'SELECT, INSERT, UPDATE, DELETE')
        AND NOT (relation.relrowsecurity AND relation.relforcerowsecurity)
      ORDER BY relation.oid::regclass::TEXT`);
    assert.deepEqual(unsecured.rows, []);
  });
});

test('comments and reactions isolate Sites, Networks and missing or mismatched tenant context', {
  skip: connectionString ? false : postgresUnavailable,
  timeout: 30_000,
}, async () => {
  await withRuntimeTransaction(async (client) => {
    const suffix = randomUUID();
    await setAuthority(client, { platformAdmin: true });
    const networks = [await insertNetwork(client, 'Comment RLS own'), await insertNetwork(client, 'Comment RLS other')];
    const userId = (await client.query<{ id: string }>(`
      INSERT INTO users (email, display_name) VALUES ($1, 'Comment RLS member') RETURNING id::TEXT`,
    [`comment-rls-${suffix}@example.test`])).rows[0]!.id;
    for (const networkId of networks) {
      await client.query(`INSERT INTO user_data (network_id, user_id, member_slug, role, status, joined_at)
        VALUES ($1, $2, $3, 'member', 'active', NOW())`, [networkId, userId, `rls-${suffix}`]);
    }
    const fixtures: { networkId: string; siteId: string; commentId: string }[] = [];
    for (const [index, networkId] of [networks[0]!, networks[1]!, networks[0]!].entries()) {
      const siteId = (await client.query<{ id: string }>(`
        INSERT INTO sites (network_id, name, url, is_primary, status)
        VALUES ($1, 'Comment RLS Site', $2, $3, 'public') RETURNING id::TEXT`,
      [networkId, `https://comment-rls-${suffix}-${index}.example.test`, index < 2])).rows[0]!.id;
      const postId = (await client.query<{ id: string }>(`
        INSERT INTO post (network_id, site_id, locale, title, slug, status, published_at)
        VALUES ($1, $2, 'en', 'Comment RLS post', 'comment-rls', 'published', NOW()) RETURNING id::TEXT`,
      [networkId, siteId])).rows[0]!.id;
      await setAuthority(client, { platformAdmin: true, networkId, siteId, userId });
      const commentId = (await client.query<{ id: string }>(`
        INSERT INTO comment (network_id, site_id, post_id, author_user_id, body_markdown, idempotency_key_hash)
        VALUES ($1, $2, $3, $4, 'Comment RLS body', $5) RETURNING id::TEXT`,
      [networkId, siteId, postId, userId, 'a'.repeat(64)])).rows[0]!.id;
      await client.query(`UPDATE comment SET status = 'approved', moderated_by_user_id = $2, moderated_at = NOW()
        WHERE id = $1`, [commentId, userId]);
      await client.query(`INSERT INTO comment_reaction (network_id, site_id, comment_id, user_id, reaction_key)
        VALUES ($1, $2, $3, $4, 'like')`, [networkId, siteId, commentId, userId]);
      fixtures.push({ networkId, siteId, commentId });
    }
    const own = fixtures[0]!;
    const ids = fixtures.map(({ commentId }) => commentId);
    for (const fixture of fixtures) {
      await setAuthority(client, { ...fixture, userId });
      assert.deepEqual((await client.query('SELECT id::TEXT FROM comment WHERE id = ANY($1::BIGINT[])', [ids])).rows,
        [{ id: fixture.commentId }]);
      assert.deepEqual((await client.query('SELECT comment_id::TEXT FROM comment_reaction WHERE comment_id = ANY($1::BIGINT[])', [ids])).rows,
        [{ comment_id: fixture.commentId }]);
    }
    for (const authority of [{}, { userId }, { networkId: own.networkId, siteId: fixtures[1]!.siteId, userId }]) {
      await setAuthority(client, authority);
      assert.equal((await client.query('SELECT id FROM comment WHERE id = ANY($1::BIGINT[])', [ids])).rowCount, 0);
      assert.equal((await client.query('DELETE FROM comment_reaction WHERE comment_id = ANY($1::BIGINT[])', [ids])).rowCount, 0);
    }
    await setAuthority(client, { ...own, userId });
    for (const foreign of fixtures.slice(1)) {
      assert.equal((await client.query('DELETE FROM comment_reaction WHERE comment_id = $1', [foreign.commentId])).rowCount, 0);
      await client.query('SAVEPOINT comment_rls_write');
      try {
        await assert.rejects(client.query(`INSERT INTO comment_reaction (network_id, site_id, comment_id, user_id, reaction_key)
          VALUES ($1, $2, $3, $4, 'love') ON CONFLICT (comment_id, user_id) DO UPDATE SET reaction_key = EXCLUDED.reaction_key`,
        [own.networkId, own.siteId, foreign.commentId, userId]), isRowSecurityViolation);
      } finally {
        await client.query('ROLLBACK TO SAVEPOINT comment_rls_write');
        await client.query('RELEASE SAVEPOINT comment_rls_write');
      }
    }
    assert.equal((await client.query(`UPDATE comment_reaction SET reaction_key = 'love' WHERE comment_id = $1`, [own.commentId])).rowCount, 1);
  });
});

test('Network Admin can update only the resolved Network and cannot insert or delete Networks', {
  skip: connectionString ? false : postgresUnavailable,
  timeout: 30_000,
}, async () => {
  await withRuntimeTransaction(async (client) => {
    await setAuthority(client, { platformAdmin: true });
    const ownNetworkId = await insertNetwork(client, 'Network RLS owned');
    const otherNetworkId = await insertNetwork(client, 'Network RLS other');

    await setAuthority(client, {
      networkAdmin: true,
      networkId: ownNetworkId,
    });

    const ownUpdate = await client.query<{ name: string }>(`
      UPDATE networks
      SET name = 'Network RLS updated'
      WHERE id = $1::BIGINT
      RETURNING name
    `, [ownNetworkId]);
    assert.deepEqual(ownUpdate.rows, [{ name: 'Network RLS updated' }]);

    const otherUpdate = await client.query(`
      UPDATE networks
      SET name = 'Network RLS escaped update'
      WHERE id = $1::BIGINT
    `, [otherNetworkId]);
    assert.equal(otherUpdate.rowCount, 0);

    await client.query('SAVEPOINT network_rls_insert');
    try {
      await assert.rejects(
        client.query(`INSERT INTO networks (name) VALUES ('Network RLS forbidden insert')`),
        isRowSecurityViolation,
      );
    } finally {
      await client.query('ROLLBACK TO SAVEPOINT network_rls_insert');
      await client.query('RELEASE SAVEPOINT network_rls_insert');
    }

    const ownDelete = await client.query('DELETE FROM networks WHERE id = $1::BIGINT', [ownNetworkId]);
    const otherDelete = await client.query('DELETE FROM networks WHERE id = $1::BIGINT', [otherNetworkId]);
    assert.equal(ownDelete.rowCount, 0);
    assert.equal(otherDelete.rowCount, 0);

    await setAuthority(client, { platformAdmin: true });
    const stored = await client.query<{ id: string; name: string }>(`
      SELECT id::TEXT, name
      FROM networks
      WHERE id = ANY($1::BIGINT[])
      ORDER BY id
    `, [[ownNetworkId, otherNetworkId]]);
    assert.deepEqual(
      new Map(stored.rows.map((network) => [network.id, network.name])),
      new Map([
        [ownNetworkId, 'Network RLS updated'],
        [otherNetworkId, 'Network RLS other'],
      ]),
    );
  });
});

test('Site writes deny sibling and foreign tenants while preserving owning Network lifecycle authority', {
  skip: connectionString ? false : postgresUnavailable,
  timeout: 30_000,
}, async () => {
  await withRuntimeTransaction(async (client) => {
    const suffix = randomUUID();
    await setAuthority(client, { platformAdmin: true });
    const networkId = await insertNetwork(client, 'Site write RLS own');
    const otherNetworkId = await insertNetwork(client, 'Site write RLS other');
    const sites = (await client.query<{ id: string }>(`
      INSERT INTO sites (network_id, name, url, is_primary, status) VALUES
        ($1, 'Site write own', $3, TRUE, 'public'),
        ($1, 'Site write sibling', $4, FALSE, 'public'),
        ($2, 'Site write foreign', $5, TRUE, 'public')
      RETURNING id::TEXT`, [networkId, otherNetworkId, ...['own', 'sibling', 'foreign'].map((key) =>
      `https://site-write-${suffix}-${key}.example.test`)])).rows;
    const siteId = sites[0]!.id;
    const siblingId = sites[1]!.id;
    const foreignId = sites[2]!.id;
    for (const siteAdmin of [false, true]) {
      await setAuthority(client, { networkId, siteId, siteAdmin });
      assert.equal((await client.query('UPDATE sites SET name = name WHERE id = $1', [siteId])).rowCount, 1);
      for (const denied of [siblingId, foreignId]) {
        assert.equal((await client.query('UPDATE sites SET name = name WHERE id = $1', [denied])).rowCount, 0);
        assert.equal((await client.query('DELETE FROM sites WHERE id = $1', [denied])).rowCount, 0);
      }
      await client.query('SAVEPOINT site_rls_insert');
      try {
        await assert.rejects(client.query(`INSERT INTO sites (network_id, name, url)
          VALUES ($1, 'Forbidden sibling', $2)`, [networkId, `https://site-write-${suffix}-forbidden.example.test`]),
        isRowSecurityViolation);
      } finally {
        await client.query('ROLLBACK TO SAVEPOINT site_rls_insert');
        await client.query('RELEASE SAVEPOINT site_rls_insert');
      }
    }
    for (const authority of [{}, { networkId }, { networkId: otherNetworkId, siteId }]) {
      await setAuthority(client, authority);
      assert.equal((await client.query('UPDATE sites SET name = name WHERE id = $1', [siteId])).rowCount, 0);
    }
    await setAuthority(client, { networkId, siteId, networkAdmin: true });
    assert.equal((await client.query('UPDATE sites SET name = name WHERE id = $1', [siblingId])).rowCount, 1);
    assert.equal((await client.query('UPDATE sites SET name = name WHERE id = $1', [foreignId])).rowCount, 0);
    const created = (await client.query<{ id: string }>(`INSERT INTO sites (network_id, name, url)
      VALUES ($1, 'Allowed sibling', $2) RETURNING id::TEXT`,
    [networkId, `https://site-write-${suffix}-allowed.example.test`])).rows[0]!.id;
    assert.equal((await client.query('DELETE FROM sites WHERE id = $1', [created])).rowCount, 1);
    await setAuthority(client, { platformAdmin: true });
    assert.equal((await client.query('UPDATE sites SET name = name WHERE id = $1', [foreignId])).rowCount, 1);
  });
});

test('notification delivery resolves an enabled Platform-scoped Plugin without Platform authority', {
  skip: connectionString ? false : postgresUnavailable,
  timeout: 30_000,
}, async () => {
  await withRuntimeTransaction(async (client) => {
    await setAuthority(client, { platformAdmin: true });
    const pluginKey = `notification-rls-${Date.now()}-${process.pid}`;
    await client.query(`
      INSERT INTO plugins (network_id, site_id, plugin_key, status)
      VALUES (NULL, NULL, $1, 'enabled')
    `, [pluginKey]);

    await setAuthority(client, { notificationDelivery: true });
    const deliveryResult = await client.query<{ status: string | null }>(`
      SELECT effective_network_plugin_status(NULL, $1) AS status
    `, [pluginKey]);
    assert.equal(deliveryResult.rows[0]?.status, 'enabled');

    await setAuthority(client, {});
    const ordinaryResult = await client.query<{ status: string | null }>(`
      SELECT effective_network_plugin_status(NULL, $1) AS status
    `, [pluginKey]);
    assert.equal(ordinaryResult.rows[0]?.status, null);
  });
});

test('task payloads, attempts and producer writes preserve exact Site scope and intentional host access', {
  skip: connectionString ? false : postgresUnavailable,
  timeout: 30_000,
}, async () => {
  await withRuntimeTransaction(async (client) => {
    const suffix = randomUUID();
    await client.query(`SELECT set_config('app.task_active_capacity', '100000', TRUE),
      set_config('app.task_stored_capacity', '1000000', TRUE)`);
    await setAuthority(client, { platformAdmin: true });
    const networkId = await insertNetwork(client, 'Task RLS own');
    const otherNetworkId = await insertNetwork(client, 'Task RLS other');
    const sites = (await client.query<{ id: string }>(`
      INSERT INTO sites (network_id, name, url, is_primary, status) VALUES
        ($1, 'Task own', $3, TRUE, 'public'),
        ($1, 'Task sibling', $4, FALSE, 'public'),
        ($2, 'Task foreign', $5, TRUE, 'public') RETURNING id::TEXT`,
    [networkId, otherNetworkId, ...['own', 'sibling', 'foreign'].map((key) => `https://task-rls-${suffix}-${key}.example.test`)])).rows;
    const own = { networkId, siteId: sites[0]!.id };
    const scopes = [{}, { networkId }, own, { networkId, siteId: sites[1]!.id },
      { networkId: otherNetworkId, siteId: sites[2]!.id }];
    const ids: string[] = [];
    await setAuthority(client, { taskWorker: true });
    for (const scope of scopes) {
      const id = (await client.query<{ id: string }>(`INSERT INTO background_tasks (task_type, network_id, site_id, payload)
        VALUES ('core.tenant-rls', $1, $2, '{"private":"tenant-bound"}'::JSONB) RETURNING id::TEXT`,
      [('networkId' in scope && scope.networkId) || null, ('siteId' in scope && scope.siteId) || null])).rows[0]!.id;
      await client.query(`INSERT INTO background_task_attempts (task_id, attempt_number, outcome, duration_ms)
        VALUES ($1, 1, 'retry', 0)`, [id]);
      ids.push(id);
    }
    for (const [authority, visible] of [
      [{}, []], [{ networkId }, []], [own, [ids[2]]],
      [{ ...own, networkAdmin: true }, ids.slice(1, 4)],
      [{ platformAdmin: true }, ids], [{ taskWorker: true }, ids],
    ] as const) {
      await setAuthority(client, authority);
      assert.deepEqual((await client.query('SELECT id::TEXT FROM background_tasks WHERE id = ANY($1::BIGINT[]) ORDER BY background_tasks.id', [ids])).rows,
        visible.map((id) => ({ id })));
      assert.deepEqual((await client.query('SELECT task_id::TEXT FROM background_task_attempts WHERE task_id = ANY($1::BIGINT[]) ORDER BY background_task_attempts.task_id', [ids])).rows,
        visible.map((task_id) => ({ task_id })));
    }
    for (const admitted of [{}, { networkId }, own]) {
      await setAuthority(client, { ...admitted, taskProducer: true });
      const network = ('networkId' in admitted && admitted.networkId) || null;
      const site = ('siteId' in admitted && admitted.siteId) || null;
      // Producers need no SELECT authority to publish global or Network work.
      assert.equal((await client.query(`INSERT INTO background_tasks (task_type, network_id, site_id)
        VALUES ('core.tenant-rls', $1, $2)`, [network, site])).rowCount, 1);
    }
    await setAuthority(client, { ...own, taskProducer: true });
    for (const scope of scopes.filter((scope) => scope !== own)) {
      await client.query('SAVEPOINT task_rls_scope');
      try {
        await assert.rejects(client.query(`INSERT INTO background_tasks (task_type, network_id, site_id)
          VALUES ('core.tenant-rls', $1, $2)`,
        [('networkId' in scope && scope.networkId) || null, ('siteId' in scope && scope.siteId) || null]), isRowSecurityViolation);
      } finally {
        await client.query('ROLLBACK TO SAVEPOINT task_rls_scope');
        await client.query('RELEASE SAVEPOINT task_rls_scope');
      }
    }
  });
});

async function withRuntimeTransaction(operation: (client: Client) => Promise<void>): Promise<void> {
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 20_000,
  });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await operation(client);
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
}

async function setAuthority(client: Client, authority: {
  platformAdmin?: boolean;
  networkAdmin?: boolean;
  siteAdmin?: boolean;
  notificationDelivery?: boolean;
  networkId?: string;
  siteId?: string;
  userId?: string;
  taskWorker?: boolean;
  taskProducer?: boolean;
}): Promise<void> {
  await client.query(`
    SELECT
      set_config('app.is_platform_admin', $1, TRUE),
      set_config('app.is_network_admin', $2, TRUE),
      set_config('app.notification_delivery', $3, TRUE),
      set_config('app.notification_worker', 'false', TRUE),
      set_config('app.network_id', $4, TRUE),
      set_config('app.site_id', $5, TRUE),
      set_config('app.user_id', $6, TRUE),
      set_config('app.is_site_admin', $7, TRUE),
      set_config('app.is_authentication', 'false', TRUE),
      set_config('app.task_worker', $8, TRUE),
      set_config('app.task_producer', $9, TRUE)
  `, [
    String(authority.platformAdmin ?? false),
    String(authority.networkAdmin ?? false),
    String(authority.notificationDelivery ?? false),
    authority.networkId ?? '',
    authority.siteId ?? '',
    authority.userId ?? '',
    String(authority.siteAdmin ?? false),
    String(authority.taskWorker ?? false),
    String(authority.taskProducer ?? false),
  ]);
}

async function insertNetwork(client: Client, name: string): Promise<string> {
  const inserted = await client.query<{ id: string }>(`
    INSERT INTO networks (name)
    VALUES ($1)
    RETURNING id::TEXT
  `, [name]);
  const id = inserted.rows[0]?.id;
  if (!id) throw new Error('PostgreSQL did not return the inserted Network id.');
  return id;
}

function isRowSecurityViolation(error: unknown): boolean {
  assert.equal((error as { code?: string }).code, '42501');
  return true;
}
