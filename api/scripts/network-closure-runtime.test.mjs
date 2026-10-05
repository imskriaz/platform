import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { openPostgreSQLTestDatabase } from '../src/database/postgresql-test-database.mts';

const connectionString = process.env.DATABASE_URL;

test('Network closure matches authoritative recursion beyond 64 levels and after reparent', {
  skip: connectionString ? false : 'DATABASE_URL is required for runtime-role acceptance.',
}, async () => {
  const database = await openPostgreSQLTestDatabase();
  let client = database.owner;
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.is_platform_admin', 'true', true)`);

    const ids = [];
    let parentId = null;
    for (let depth = 0; depth < 70; depth += 1) {
      const inserted = await client.query(`
        INSERT INTO networks (name, parent_network_id)
        VALUES ($1, $2::BIGINT)
        RETURNING id::TEXT AS id
      `, [`Closure depth ${depth}`, parentId]);
      parentId = inserted.rows[0].id;
      ids.push(parentId);
    }
    const secondRoot = await client.query(`
      INSERT INTO networks (name, parent_network_id)
      VALUES ('Closure second root', NULL)
      RETURNING id::TEXT AS id
    `);
    const secondRootId = secondRoot.rows[0].id;
    ids.push(secondRootId);

    const ancestorChain = await client.query(`
      -- Raw recursive authority is an owner-only migration diagnostic.
      SELECT network_id::TEXT AS network_id, distance_from_candidate
      FROM network_ancestor_chain_raw($1::BIGINT)
      ORDER BY distance_from_candidate
    `, [parentId]);
    assert.equal(ancestorChain.rows.length, 70);
    assert.deepEqual(
      ancestorChain.rows.map((row) => row.distance_from_candidate),
      Array.from({ length: 70 }, (_value, index) => index),
    );

    await assertProjectionMatchesAuthority(client, ids);
    await client.query(`
      UPDATE networks SET parent_network_id = $2::BIGINT WHERE id = $1::BIGINT
    `, [ids[0], secondRootId]);
    await assertProjectionMatchesAuthority(client, ids);

    await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) SELECT id,'Closure root',$2 || id::TEXT || '.example.test',true,'public' FROM unnest($1::BIGINT[]) id", [ids, `https://closure-${randomUUID()}-`]);
    await client.query('COMMIT');
    client = database.runtime;
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query(`SELECT set_config('app.is_platform_admin', 'true', true)`);
    const authorizedChain = await client.query(`
      SELECT network_id::TEXT AS network_id, depth
      FROM network_ancestor_chain($1::BIGINT)
      ORDER BY depth
    `, [parentId]);
    assert.equal(authorizedChain.rows.length, 71);
    await assertPermissionDenied(client, 'SELECT * FROM network_closure LIMIT 1');
    await assertPermissionDenied(
      client,
      'SELECT * FROM network_ancestor_chain_raw($1::BIGINT)',
      [parentId],
    );
    const runtimeChild = await client.query(`
      INSERT INTO networks (name, parent_network_id)
      VALUES ('Closure runtime child', $1::BIGINT)
      RETURNING id::TEXT AS id
    `, [parentId]);
    const runtimeChildId = runtimeChild.rows[0].id;
    await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Closure runtime root',$2,true,'public')", [runtimeChildId, `https://closure-${randomUUID()}.example.test`]);
    const insertedChain = await client.query(
      'SELECT COUNT(*)::INTEGER AS count FROM network_ancestor_chain($1::BIGINT)',
      [runtimeChildId],
    );
    assert.equal(insertedChain.rows[0].count, 72);
    await client.query(
      'UPDATE networks SET parent_network_id = $2::BIGINT WHERE id = $1::BIGINT',
      [runtimeChildId, secondRootId],
    );
    await client.query('COMMIT');
    client = database.owner;
    await client.query('BEGIN');
    ids.push(runtimeChildId);
    await assertProjectionMatchesAuthority(client, ids);

    await client.query('ANALYZE network_closure');
    const plan = await client.query(`
      EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, FORMAT JSON)
      SELECT ancestor_network_id, distance
      FROM network_closure
      WHERE descendant_network_id = $1::BIGINT
      ORDER BY distance
    `, [parentId]);
    const queryPlan = plan.rows[0]['QUERY PLAN'][0].Plan;
    const indexNode = findPlanNode(
      queryPlan,
      (node) => node['Index Name'] === 'network_closure_descendant_distance_idx',
    );
    assert.ok(indexNode, 'ancestor lookup must use the descendant-distance index');
    assert.equal(indexNode['Actual Rows'], 71);

    await assert.rejects(
      client.query(`UPDATE networks SET parent_network_id = $2::BIGINT WHERE id = $1::BIGINT`, [
        secondRootId,
        parentId,
      ]),
      /cycle/u,
    );
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await database.close();
  }
});

async function assertProjectionMatchesAuthority(client, networkIds) {
  const mismatch = await client.query(`
    WITH RECURSIVE authority AS (
      SELECT network.id AS ancestor_network_id,
             network.id AS descendant_network_id,
             network.parent_network_id,
             0 AS distance,
             ARRAY[network.id] AS visited_network_ids
      FROM networks AS network
      WHERE network.id = ANY($1::BIGINT[])

      UNION ALL

      SELECT parent.id,
             authority.descendant_network_id,
             parent.parent_network_id,
             authority.distance + 1,
             authority.visited_network_ids || parent.id
      FROM authority
      JOIN networks AS parent ON parent.id = authority.parent_network_id
      WHERE NOT parent.id = ANY(authority.visited_network_ids)
    ), expected AS (
      SELECT ancestor_network_id, descendant_network_id, distance FROM authority
    ), projected AS (
      SELECT ancestor_network_id, descendant_network_id, distance
      FROM network_closure
      WHERE descendant_network_id = ANY($1::BIGINT[])
    ), difference AS (
      (SELECT * FROM expected EXCEPT SELECT * FROM projected)
      UNION ALL
      (SELECT * FROM projected EXCEPT SELECT * FROM expected)
    )
    SELECT COUNT(*)::INTEGER AS mismatch_count FROM difference
  `, [networkIds]);
  assert.equal(mismatch.rows[0].mismatch_count, 0);
}

function findPlanNode(plan, predicate) {
  if (predicate(plan)) return plan;
  for (const child of plan.Plans ?? []) {
    const match = findPlanNode(child, predicate);
    if (match) return match;
  }
  return undefined;
}

async function assertPermissionDenied(client, sql, values = []) {
  await client.query('SAVEPOINT closure_permission_check');
  try {
    await assert.rejects(client.query(sql, values), /permission denied/u);
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT closure_permission_check');
    await client.query('RELEASE SAVEPOINT closure_permission_check');
  }
}
