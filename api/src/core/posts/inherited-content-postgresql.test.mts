import assert from 'node:assert/strict';
import test from 'node:test';
import { Client, type PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import { PostgresAdminPostRepository } from '../admin-content/repository.ts';
import { currentSiteRequester } from '../auth/current-requester.ts';

const connectionString = process.env.DATABASE_URL;

test('a descendant can edit inherited post taxonomy and translations without changing the ancestor', {
  skip: connectionString ? false : 'DATABASE_URL is not configured for PostgreSQL integration testing.',
  timeout: 30_000,
}, async () => {
  const client = new Client({ connectionString, connectionTimeoutMillis: 10_000, statement_timeout: 20_000 });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT set_config('app.is_platform_admin', 'true', true)`);

    const port = 20_000 + Number(BigInt(Date.now()) % 30_000n);
    const parent = await insertNetworkWithSite(client, 'Inherited content parent', `http://127.0.0.1:${port}`);
    const child = await insertNetworkWithSite(client, 'Inherited content child', `http://127.0.0.1:${port + 1}`, parent.networkId);
    const alternate = await insertNetworkWithSite(client, 'Inherited content alternate', `http://127.0.0.1:${port + 2}`);
    const author = await client.query<{ id: string }>(`
      INSERT INTO users (email, display_name, is_platform_admin)
      VALUES ($1, 'Inherited content author', TRUE)
      RETURNING id::TEXT
    `, [`inherited-content-${Date.now()}-${process.pid}@example.test`]);
    const authorId = required(author.rows[0]?.id, 'author id');
    const translationGroup = await client.query<{ id: string }>(
      `SELECT nextval('post_translation_group_id_seq')::TEXT AS id`,
    );
    const translationGroupId = required(translationGroup.rows[0]?.id, 'translation group id');

    const english = await insertPublishedPost(client, {
      networkId: parent.networkId, siteId: parent.siteId, authorId, translationGroupId,
      locale: 'en', title: 'Parent title', slug: 'parent-title',
    });
    const bengali = await insertPublishedPost(client, {
      networkId: parent.networkId, siteId: parent.siteId, authorId, translationGroupId,
      locale: 'bn', title: 'মূল অনুবাদ', slug: 'parent-translation',
    });
    const parentTerm = await insertTerm(client, parent.networkId, null, 'Parent category', 'parent-category');
    const childTerm = await insertTerm(client, parent.networkId, parentTerm, 'Child category', 'child-category');
    await client.query(`
      INSERT INTO term_relationship (network_id, term_id, post_id)
      VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT)
    `, [parent.networkId, childTerm, english]);

    const repository = new PostgresAdminPostRepository(async (context, operation) => {
      await client.query("SELECT set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),set_config('app.user_id',$3,true)",
        [context.networkId ?? '', context.siteId ?? '', context.userId ?? '']);
      return operation(client as unknown as PoolClient);
    });
    const parentTenant = tenant(parent.networkId, parent.siteId, `http://127.0.0.1:${port}`);
    const childTenant = tenant(child.networkId, child.siteId, `http://127.0.0.1:${port + 1}`);
    const access = { userId: authorId, readOwn: true, readOthers: true, readPrivate: true };

    const inherited = await repository.get(childTenant, english, access);
    assert.ok(inherited);
    assert.equal(inherited.inherited, true);
    assert.deepEqual(inherited.category_term_ids, [childTerm]);
    assert.deepEqual(inherited.translations.map(({ post_id: postId }) => postId), [bengali]);

    const overridden = await repository.update(childTenant, authorId, english, {
      revision: inherited.revision,
      locale: 'en',
      parent_post_id: null,
      menu_order: 0,
      translation_post_id: bengali,
      title: 'Child override title',
      slug: 'child-override-title',
      excerpt: '',
      body_markdown: 'Child body',
      status: 'published',
      visibility: 'public',
      published_at: inherited.published_at ?? null,
      expected_category_term_ids: [childTerm],
      expected_tag_term_ids: [],
      category_term_ids: [childTerm],
      tag_term_ids: [],
      distribution_site_ids: [],
    }, async (owningClient, owner) => {
      assert.equal(owningClient, client);
      assert.equal(owner.author_user_id, authorId);
      assert.equal(owner.post_type, 'post');
      const requester = await currentSiteRequester(owningClient, childTenant, { userId: authorId }, () => new Error('Requester forbidden.'));
      assert.equal(requester.current.platformAdmin, true);
    });

    assert.equal(overridden.inherited, false);
    assert.equal(overridden.origin_post_id, english);
    assert.equal(overridden.translation_group_id, translationGroupId);
    assert.deepEqual(overridden.translations.map(({ post_id: postId }) => postId), [bengali]);

    const localTerms = await client.query<{
      id: string; origin_term_id: string; parent_term_id: string | null;
    }>(`
      SELECT id::TEXT, origin_term_id::TEXT, parent_term_id::TEXT
      FROM term
      WHERE network_id=$1::BIGINT
      ORDER BY origin_term_id
    `, [child.networkId]);
    assert.deepEqual(localTerms.rows.map(({ origin_term_id: originTermId }) => originTermId), [parentTerm, childTerm]);
    const localParent = localTerms.rows.find(({ origin_term_id: originTermId }) => originTermId === parentTerm);
    const localChild = localTerms.rows.find(({ origin_term_id: originTermId }) => originTermId === childTerm);
    assert.equal(localChild?.parent_term_id, localParent?.id);
    assert.deepEqual(overridden.category_term_ids, [localChild?.id]);

    const parentAfterOverride = await repository.get(parentTenant, english, access);
    assert.equal(parentAfterOverride?.title, 'Parent title');
    assert.equal(parentAfterOverride?.origin_post_id, english);
    assert.equal(parentAfterOverride?.translation_group_id, translationGroupId);
    assert.deepEqual(parentAfterOverride?.category_term_ids, [childTerm]);

    await client.query('DELETE FROM post WHERE id=$1::BIGINT', [overridden.id]);
    await client.query('SAVEPOINT inherited_term_reparent');
    try {
      await assert.rejects(
        client.query(
          'UPDATE networks SET parent_network_id=$2::BIGINT WHERE id=$1::BIGINT',
          [child.networkId, alternate.networkId],
        ),
        /term_origin/u,
      );
    } finally {
      await client.query('ROLLBACK TO SAVEPOINT inherited_term_reparent');
      await client.query('RELEASE SAVEPOINT inherited_term_reparent');
    }
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }
});

async function insertNetworkWithSite(
  client: Client,
  name: string,
  url: string,
  parentNetworkId: string | null = null,
): Promise<{ networkId: string; siteId: string }> {
  const network = await client.query<{ id: string }>(`
    INSERT INTO networks (name, parent_network_id)
    VALUES ($1, $2::BIGINT)
    RETURNING id::TEXT
  `, [name, parentNetworkId]);
  const networkId = required(network.rows[0]?.id, 'network id');
  const site = await client.query<{ id: string }>(`
    INSERT INTO sites (network_id, name, url, is_primary, status)
    VALUES ($1::BIGINT, $2, $3, TRUE, 'public')
    RETURNING id::TEXT
  `, [networkId, `${name} Site`, url]);
  return { networkId, siteId: required(site.rows[0]?.id, 'site id') };
}

async function insertPublishedPost(client: Client, input: {
  networkId: string;
  siteId: string;
  authorId: string;
  translationGroupId: string;
  locale: string;
  title: string;
  slug: string;
}): Promise<string> {
  const result = await client.query<{ id: string }>(`
    INSERT INTO post (
      network_id, site_id, author_user_id, post_type, locale,
      translation_group_id, title, slug, body_markdown,
      status, visibility, published_at
    ) VALUES (
      $1::BIGINT, $2::BIGINT, $3::BIGINT, 'post', $4,
      $5::BIGINT, $6, $7, '', 'published', 'public', NOW() - INTERVAL '1 minute'
    )
    RETURNING id::TEXT
  `, [input.networkId, input.siteId, input.authorId, input.locale, input.translationGroupId, input.title, input.slug]);
  return required(result.rows[0]?.id, 'post id');
}

async function insertTerm(
  client: Client,
  networkId: string,
  parentTermId: string | null,
  name: string,
  slug: string,
): Promise<string> {
  const result = await client.query<{ id: string }>(`
    INSERT INTO term (network_id, parent_term_id, taxonomy, locale, name, slug)
    VALUES ($1::BIGINT, $2::BIGINT, 'category', 'en', $3, $4)
    RETURNING id::TEXT
  `, [networkId, parentTermId, name, slug]);
  return required(result.rows[0]?.id, 'term id');
}

function tenant(networkId: string, siteId: string, url: string): TenantContext {
  return {
    network_id: networkId,
    network_name: 'Integration Network',
    site_id: siteId,
    site_name: 'Integration Site',
    site_icon_url: null,
    url,
    scope: 'site',
    status: 'public',
    origin: url,
    path_prefix: '/',
  };
}

function required(value: string | undefined, name: string): string {
  if (!value) throw new Error(`PostgreSQL did not return ${name}.`);
  return value;
}
