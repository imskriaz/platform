import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type {
  PublicPostListInput,
  PublishedPostRecord,
  PublishedPostRecords,
} from './types.ts';
import { parseDatabaseCount } from '../pagination.ts';

const PUBLISHED_POST_COLUMNS = `
  post.id::TEXT AS id,
  COALESCE(post.author_user_id::TEXT, '') AS author_user_id,
  COALESCE((
    SELECT membership.member_slug
    FROM user_data AS membership
    WHERE membership.network_id = post.network_id
      AND membership.membership_user_id = post.author_user_id
      AND membership.record_type = 'membership'
  ), '') AS author_slug,
  post.post_type,
  post.site_id::TEXT AS source_site_id,
  post.locale,
  source_site.default_locale AS primary_locale,
  post.title,
  post.slug,
  COALESCE(post.excerpt, '') AS excerpt,
  post.body_markdown,
  ARRAY(
    SELECT relationship.term_id::TEXT
    FROM term_relationship AS relationship
    JOIN term
      ON term.id = relationship.term_id
     AND term.network_id = relationship.network_id
    WHERE relationship.network_id = post.network_id
      AND relationship.post_id = post.id
      AND term.taxonomy = 'category'
    ORDER BY relationship.term_id
  ) AS category_term_ids,
  ARRAY(
    SELECT relationship.term_id::TEXT
    FROM term_relationship AS relationship
    JOIN term
      ON term.id = relationship.term_id
     AND term.network_id = relationship.network_id
    WHERE relationship.network_id = post.network_id
      AND relationship.post_id = post.id
      AND term.taxonomy = 'tag'
    ORDER BY relationship.term_id
  ) AS tag_term_ids,
  COALESCE((
    SELECT category.slug
    FROM term_relationship AS relationship
    JOIN term AS category
      ON category.id = relationship.term_id
     AND category.network_id = relationship.network_id
    WHERE relationship.network_id = post.network_id
      AND relationship.post_id = post.id
      AND category.taxonomy = 'category'
    ORDER BY relationship.sort_order, relationship.term_id
    LIMIT 1
  ), '') AS primary_category_slug,
  post.published_at,
  post.created_at,
  post.updated_at
`;

type PublishedPostRow = {
  total: string;
  permalink_structure: string;
  id: string | null;
  author_user_id: string;
  author_slug: string;
  post_type: string;
  source_site_id: string;
  locale: string;
  primary_locale: string;
  title: string;
  slug: string;
  excerpt: string;
  body_markdown: string;
  category_term_ids: string[];
  tag_term_ids: string[];
  primary_category_slug: string;
  published_at: Date;
  created_at: Date;
  updated_at: Date;
};

export type TransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class PublishedPostRepository {
  private readonly runTransaction: TransactionRunner;

  constructor(runTransaction: TransactionRunner = withTransaction) {
    this.runTransaction = runTransaction;
  }

  async listPublished(
    tenant: TenantContext,
    input: PublicPostListInput,
    publicPostTypes: readonly string[],
  ): Promise<PublishedPostRecords> {
    return this.runTransaction(
      { networkId: tenant.network_id, siteId: tenant.site_id },
      async (client) => {
        const result = await client.query<PublishedPostRow>(`
          WITH site_configuration AS (
            SELECT MAX(site.default_locale) AS default_locale,
              COALESCE(MAX(setting.value_text) FILTER (
              WHERE setting.setting_key='permalink_structure' AND setting.value_kind='text'
            ), '') AS permalink_structure
            FROM sites AS site
            LEFT JOIN setting
              ON setting.network_id=site.network_id
             AND setting.site_id=site.id
             AND setting.setting_key='permalink_structure'
            WHERE site.network_id=$1::BIGINT AND site.id=$2::BIGINT AND site.status IN ('public','private')
            GROUP BY site.id
          ),
          effective_posts AS (
            SELECT effective.post_id
            FROM effective_published_site_posts($1::BIGINT, $2::BIGINT) AS effective
          ),
          locale_posts AS (
            SELECT DISTINCT ON (post.translation_group_id)
              ${PUBLISHED_POST_COLUMNS}
            FROM effective_posts
            JOIN post ON post.id = effective_posts.post_id
            JOIN sites AS source_site
              ON source_site.network_id=post.network_id AND source_site.id=post.site_id
            CROSS JOIN site_configuration
            WHERE post.post_type = ANY($3::VARCHAR[])
            ORDER BY post.translation_group_id,
              (post.locale = COALESCE(NULLIF($6, ''), site_configuration.default_locale)) DESC,
              (post.locale = site_configuration.default_locale) DESC,
              (post.site_id = $2::BIGINT) DESC,
              post.locale, post.id DESC
          ),
          visible_count AS (
            SELECT COUNT(*)::TEXT AS total FROM locale_posts
          ),
          visible_posts AS (
            SELECT * FROM locale_posts
            ORDER BY COALESCE(published_at, created_at) DESC,id DESC
            LIMIT $4 OFFSET $5
          )
          SELECT visible_count.total,site_configuration.permalink_structure,visible_posts.*
          FROM site_configuration
          CROSS JOIN visible_count
          LEFT JOIN visible_posts ON TRUE
        `, [tenant.network_id, tenant.site_id, publicPostTypes, input.limit, input.offset, input.locale ?? '']);
        const first = result.rows[0];
        if (!first) throw new Error('The resolved Site is not active.');
        const total = parseDatabaseCount(first.total, {
          invalid: 'Post count was not returned by PostgreSQL.',
          overflow: 'Post count exceeds the supported range.',
        });

        return {
          items: result.rows.filter(hasPost).map(postRecordFromRow),
          limit: input.limit,
          offset: input.offset,
          total,
          permalinkStructure: first.permalink_structure,
        };
      },
    );
  }
}

function hasPost(row: PublishedPostRow): row is PublishedPostRow & { id: string } {
  return row.id !== null;
}

function postRecordFromRow(row: PublishedPostRow & { id: string }): PublishedPostRecord {
  return {
    id: row.id,
    authorUserId: row.author_user_id,
    authorSlug: row.author_slug,
    postType: row.post_type,
    sourceSiteId: row.source_site_id,
    locale: row.locale,
    primaryLocale: row.primary_locale,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    bodyMarkdown: row.body_markdown,
    categoryTermIds: row.category_term_ids,
    tagTermIds: row.tag_term_ids,
    primaryCategorySlug: row.primary_category_slug,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
