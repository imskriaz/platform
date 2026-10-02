import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { Client, type PoolClient } from 'pg';
import { LiveContentTargets } from './content-targets.ts';
import type { LiveContentScope } from './content-types.ts';

test('restricted PostgreSQL live projection matches own, inherited and exact distributed Post ownership', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for live inheritance acceptance.', timeout: 30_000,
}, async () => {
  const client = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000, statement_timeout: 5000, lock_timeout: 1000 });
  const suffix = randomUUID().replaceAll('-', '');
  await client.connect();
  try {
    await client.query('BEGIN'); await client.query('SET LOCAL ROLE app_runtime');
    await client.query("SELECT set_config('app.is_platform_admin', 'true', true)");
    async function networkSite(label: string, parent: string | null = null): Promise<LiveContentScope> {
      const networkId = (await client.query<{ id: string }>('INSERT INTO networks (name, parent_network_id) VALUES ($1, $2::BIGINT) RETURNING id::TEXT',
        [label, parent])).rows[0]!.id;
      const siteId = (await client.query<{ id: string }>(`INSERT INTO sites (network_id, name, url, is_primary, status)
        VALUES ($1::BIGINT, $2, $3, TRUE, 'public') RETURNING id::TEXT`, [networkId, label, `https://${label}-${suffix}.example.test`])).rows[0]!.id;
      return { networkId, siteId };
    }
    const root = await networkSite('source');
    const child = await networkSite('child', root.networkId);
    const foreign = await networkSite('foreign');
    const sibling = { networkId: root.networkId, siteId: (await client.query<{ id: string }>(`INSERT INTO sites (network_id, name, url, status)
      VALUES ($1::BIGINT, 'recipient', $2, 'public') RETURNING id::TEXT`, [root.networkId, `https://recipient-${suffix}.example.test`])).rows[0]!.id };
    const postId = (await client.query<{ id: string }>(`INSERT INTO post (network_id, site_id, locale, title, slug, status, published_at)
      VALUES ($1::BIGINT, $2::BIGINT, 'en', 'Live source', 'live-source', 'published', NOW()) RETURNING id::TEXT`, [root.networkId, root.siteId])).rows[0]!.id;
    const otherPostId = (await client.query<{ id: string }>(`INSERT INTO post (network_id, site_id, locale, title, slug, status, published_at)
      VALUES ($1::BIGINT, $2::BIGINT, 'en', 'Other source', 'other-source', 'published', NOW()) RETURNING id::TEXT`, [root.networkId, root.siteId])).rows[0]!.id;
    await client.query('INSERT INTO post_distribution (network_id, site_id, post_id, target_site_id) VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4::BIGINT)',
      [root.networkId, root.siteId, postId, sibling.siteId]);
    const evidence: { criticalQuery?: { sql: string; values: readonly unknown[] } } = {};
    const repository = new LiveContentTargets(3000, async (context, operation) => {
      assert.equal(context.platformAdmin, true);
      return operation({ query: async (sql: string, values: readonly unknown[] = []) => {
        if (sql.includes('WITH candidates')) evidence.criticalQuery = { sql, values };
        return client.query(sql, [...values]);
      } } as unknown as PoolClient);
    });
    const candidates = [root, child, sibling, foreign];
    const select = (id: string | null = postId) => repository.resolve([{ ...root, postId: id }], candidates, new AbortController().signal);
    assert.deepEqual(await select(), [root, child, sibling]);
    assert.ok(evidence.criticalQuery); const exactPostQuery = evidence.criticalQuery;
    assert.deepEqual(await select(otherPostId), [root, child], 'an unrelated Post does not reach the distribution recipient');
    assert.deepEqual(await select(null), [root, child, sibling], 'source Site availability includes its distributed Posts');
    assert.ok(evidence.criticalQuery);
    function checkSpills(node: Record<string, unknown>) {
      assert.equal(Number(node['Temp Written Blocks'] ?? 0), 0);
      assert.doesNotMatch(String(node['Sort Method'] ?? ''), /external/u);
      for (const child of (node.Plans as Record<string, unknown>[] | undefined) ?? []) checkSpills(child);
    }
    for (const query of [exactPostQuery, evidence.criticalQuery]) {
      const explained = await client.query<{ 'QUERY PLAN': { Plan: Record<string, unknown>; 'Execution Time': number }[] }>(
        `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query.sql}`, [...query.values]);
      const plan = explained.rows[0]!['QUERY PLAN'][0]!;
      assert.ok(Number.isFinite(plan['Execution Time'])); checkSpills(plan.Plan);
    }
    await client.query('DELETE FROM post_distribution WHERE post_id=$1::BIGINT', [postId]);
    assert.deepEqual(await select(), [root, child]);
    await client.query('UPDATE networks SET parent_network_id=$2::BIGINT WHERE id=$1::BIGINT', [child.networkId, foreign.networkId]);
    assert.deepEqual(await select(), [root], 'reparenting uses the current canonical closure');
  } finally {
    await client.query('ROLLBACK').catch(() => {}); await client.end();
  }
});
