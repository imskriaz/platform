import { createHash } from 'node:crypto';
import type {
  AdminTerm,
  Post,
  PostEditorOptions,
  PostTermAssignment,
  ReplacePostTermAssignmentInput,
} from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type {
  AdminPostAccess,
  AdminPostListInput,
  AdminPostPage,
  AdminPostRepository,
  AdminPostMutationRepository,
  AdminTermListInput,
  AdminTermPage,
  AdminTermRepository,
  AdminTermMutationRepository,
  AdminTransactionRunner,
  EditorOptionsInput,
  PostMutationInput,
  PostUpdateMutationInput,
  TermMutationInput,
  TermUpdateMutationInput,
} from './types.ts';
import {
  AdminContentConflictError,
  AdminContentInUseError,
  AdminContentNotFoundError,
  InvalidAdminContentInputError,
} from './errors.ts';

type PostRow = {
  id: string; network_id: string; site_id: string; author_user_id: string | null; post_type: string;
  locale: string; translation_group_id: string; title: string; slug: string; excerpt: string | null;
  body_markdown: string; translations: Post['translations']; category_term_ids: string[]; tag_term_ids: string[]; distribution_site_ids: string[];
  status: string; visibility: string; published_at: Date | null; created_at: Date; updated_at: Date;
};
type TermRow = {
  id: string; network_id: string; parent_term_id: string | null; taxonomy: string; name: string; slug: string;
  description: string; sort_order: number; status: string; post_count: string; created_at: Date; updated_at: Date;
};

const POST_COLUMNS = `
  post.id::TEXT AS id, post.network_id::TEXT AS network_id, post.site_id::TEXT AS site_id,
  post.author_user_id::TEXT AS author_user_id, post.post_type, post.locale,
  post.translation_group_id::TEXT AS translation_group_id, post.title, post.slug,
  COALESCE(post.excerpt, '') AS excerpt, post.body_markdown,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('post_id', translated.id::TEXT, 'locale', translated.locale,
    'title', translated.title, 'status', translated.status) ORDER BY translated.locale, translated.id)
    FROM post translated WHERE translated.network_id=post.network_id AND translated.site_id=post.site_id
      AND translated.translation_group_id=post.translation_group_id AND translated.id<>post.id), '[]'::JSONB) AS translations,
  ARRAY(SELECT relation.term_id::TEXT FROM term_relationship relation JOIN term
    ON term.id = relation.term_id AND term.network_id = relation.network_id
    WHERE relation.network_id = post.network_id AND relation.post_id = post.id AND term.taxonomy='category'
    ORDER BY relation.sort_order, relation.term_id) AS category_term_ids,
  ARRAY(SELECT relation.term_id::TEXT FROM term_relationship relation JOIN term
    ON term.id = relation.term_id AND term.network_id = relation.network_id
    WHERE relation.network_id = post.network_id AND relation.post_id = post.id AND term.taxonomy='tag'
    ORDER BY relation.sort_order, relation.term_id) AS tag_term_ids,
  ARRAY(SELECT distribution.target_site_id::TEXT FROM post_distribution distribution
    WHERE distribution.network_id = post.network_id AND distribution.site_id = post.site_id AND distribution.post_id = post.id
    ORDER BY distribution.target_site_id) AS distribution_site_ids,
  post.status, post.visibility, post.published_at, post.created_at, post.updated_at`;

const TERM_COLUMNS = `
  term.id::TEXT AS id,
  term.network_id::TEXT AS network_id,
  term.parent_term_id::TEXT AS parent_term_id,
  term.taxonomy,
  term.name,
  term.slug,
  COALESCE(term.description, '') AS description,
  term.sort_order,
  term.status,
  (SELECT COUNT(*)::TEXT FROM term_relationship relation
   WHERE relation.network_id = term.network_id AND relation.term_id = term.id) AS post_count,
  term.created_at,
  term.updated_at`;

export class PostgresAdminPostRepository implements AdminPostRepository, AdminPostMutationRepository {
  private readonly runTransaction: AdminTransactionRunner;
  constructor(runTransaction: AdminTransactionRunner = withTransaction) { this.runTransaction = runTransaction; }

  async list(tenant: TenantContext, input: AdminPostListInput, access: AdminPostAccess): Promise<AdminPostPage> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: access.userId }, async (client) => {
      const search = `%${escapeLike(input.search ?? '')}%`;
      const args: unknown[] = [tenant.network_id, tenant.site_id, input.post_type, input.status ?? '', input.search ?? '', search,
        access.readOwn, access.userId, access.readOthers, access.readPrivate];
      const where = `network_id=$1::BIGINT AND site_id=$2::BIGINT AND post_type=$3
        AND ($4='' OR status=$4) AND ($5='' OR title ILIKE $6 ESCAPE E'\\\\' OR slug ILIKE $6 ESCAPE E'\\\\')
        AND (($7::BOOLEAN AND author_user_id=$8::BIGINT) OR ($9::BOOLEAN AND author_user_id IS DISTINCT FROM $8::BIGINT))
        AND (status='published' OR $10::BOOLEAN)`;
      const count = await client.query<{ total: string }>(`SELECT COUNT(*)::TEXT AS total FROM post WHERE ${where}`, args);
      const rows = await client.query<PostRow>(`SELECT ${POST_COLUMNS} FROM post WHERE ${where}
        ORDER BY updated_at DESC, id DESC LIMIT $11 OFFSET $12`, [...args, input.limit, input.offset]);
      return { items: rows.rows.map(postFromRow), page: { limit: input.limit, offset: input.offset, total: parseCount(count.rows[0]?.total) } };
    });
  }

  async get(tenant: TenantContext, postId: string, access: AdminPostAccess): Promise<Post | undefined> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: access.userId }, async (client) => {
      const result = await client.query<PostRow>(`SELECT ${POST_COLUMNS} FROM post WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT
        AND (($4::BOOLEAN AND author_user_id=$5::BIGINT) OR ($6::BOOLEAN AND author_user_id IS DISTINCT FROM $5::BIGINT))
        AND (status='published' OR $7::BOOLEAN) LIMIT 1`, [postId, tenant.network_id, tenant.site_id, access.readOwn, access.userId, access.readOthers, access.readPrivate]);
      return result.rows[0] ? postFromRow(result.rows[0]) : undefined;
    });
  }

  async type(tenant: TenantContext, postId: string): Promise<string | undefined> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const result = await client.query<{ post_type: string }>('SELECT post_type FROM post WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT LIMIT 1', [postId, tenant.network_id, tenant.site_id]);
      return result.rows[0]?.post_type;
    });
  }

  async editorOptions(tenant: TenantContext, input: EditorOptionsInput, access: AdminPostAccess): Promise<PostEditorOptions> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: access.userId }, async (client) => {
      const primary = await client.query<{ default_locale: string }>(
        `SELECT default_locale FROM sites WHERE network_id=$1::BIGINT AND id=$2::BIGINT AND status='active'`,
        [tenant.network_id, tenant.site_id],
      );
      const primaryLocale = primary.rows[0]?.default_locale;
      if (!primaryLocale) throw new Error('The resolved Site is not active.');
      const sites = await client.query<{ id: string; name: string; url: string; default_locale: string }>(
        `SELECT id::TEXT AS id, name, url, default_locale FROM sites
         WHERE network_id=$1::BIGINT AND id<>$2::BIGINT AND status='active'
         ORDER BY is_primary DESC, name, id LIMIT 100`, [tenant.network_id, tenant.site_id],
      );
      const search = `%${escapeLike(input.search ?? '')}%`;
      const candidates = await client.query<{ id: string; locale: string; title: string; status: 'draft' | 'published' }>(
        `SELECT id::TEXT AS id, locale, title, status FROM post
         WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND post_type=$3
           AND ($4='' OR locale<>$4) AND ($5='' OR id<>$5::BIGINT)
           AND ($6='' OR title ILIKE $7 ESCAPE E'\\\\' OR slug ILIKE $7 ESCAPE E'\\\\')
           AND (($8::BOOLEAN AND author_user_id=$9::BIGINT) OR ($10::BOOLEAN AND author_user_id IS DISTINCT FROM $9::BIGINT))
           AND (status='published' OR $11::BOOLEAN) AND status<>'archived'
         ORDER BY updated_at DESC,id DESC LIMIT $12`,
        [tenant.network_id, tenant.site_id, input.post_type, input.locale ?? '', input.exclude_post_id ?? '', input.search ?? '', search,
          access.readOwn, access.userId, access.readOthers, access.readPrivate, input.limit],
      );
      return {
        network_id: tenant.network_id,
        network_name: tenant.network_name,
        primary_locale: primaryLocale,
        languages: [],
        distribution_sites: sites.rows.map((site) => ({ id: site.id, name: site.name, url: site.url, primary_locale: site.default_locale })),
        translation_candidates: candidates.rows.map((candidate) => ({ post_id: candidate.id, locale: candidate.locale, title: candidate.title, status: candidate.status })),
      };
    });
  }

  async permalinkSettings(tenant: TenantContext): Promise<{ structure: string; primaryLocale: string }> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const result = await client.query<{ structure: string; primary_locale: string }>(`
        SELECT site.default_locale AS primary_locale,
          COALESCE(MAX(setting.value_text) FILTER (
            WHERE setting.setting_key='permalink_structure' AND setting.value_kind='text'
          ), '') AS structure
        FROM sites site LEFT JOIN setting
          ON setting.network_id=site.network_id AND setting.site_id=site.id
         AND setting.setting_key='permalink_structure'
        WHERE site.network_id=$1::BIGINT AND site.id=$2::BIGINT AND site.status='active'
        GROUP BY site.id, site.default_locale`, [tenant.network_id, tenant.site_id]);
      const row = result.rows[0];
      if (!row?.primary_locale) throw new Error('The resolved Site is not active.');
      return { structure: row.structure, primaryLocale: row.primary_locale };
    });
  }

  async create(tenant: TenantContext, userId: string, input: PostMutationInput): Promise<Post> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId }, async (client) => {
      const translationGroupId = await resolveTranslationGroup(client, tenant, '', input.post_type, input.locale, input.translation_post_id, '');
      let inserted;
      try {
        inserted = await client.query<{ id: string }>(`
          INSERT INTO post (
            network_id, site_id, author_user_id, post_type, locale, translation_group_id,
            title, slug, excerpt, body_markdown, status, visibility
          ) VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4, $5, $6::BIGINT,
                    $7, $8, NULLIF($9, ''), $10, 'draft', $11)
          RETURNING id::TEXT AS id
        `, [tenant.network_id, tenant.site_id, userId, input.post_type, input.locale, translationGroupId,
          input.title, input.slug, input.excerpt, input.body_markdown, input.visibility]);
      } catch (error) {
        throw mapDatabaseMutationError(error);
      }
      const postId = inserted.rows[0]?.id;
      if (!postId) throw new Error('Post insert did not return an id.');
      await replacePostTaxonomy(client, tenant.network_id, postId, 'category', [], input.category_term_ids);
      await replacePostTaxonomy(client, tenant.network_id, postId, 'tag', [], input.tag_term_ids);
      await replaceDistribution(client, tenant, postId, input.distribution_site_ids);
      return readPost(client, tenant, postId);
    });
  }

  async getForMutation(tenant: TenantContext, postId: string): Promise<Post | undefined> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const result = await client.query<PostRow>(`
        SELECT ${POST_COLUMNS}
        FROM post
        WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT
        LIMIT 1
      `, [postId, tenant.network_id, tenant.site_id]);
      return result.rows[0] ? postFromRow(result.rows[0]) : undefined;
    });
  }

  async update(tenant: TenantContext, postId: string, input: PostUpdateMutationInput): Promise<Post> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const current = await readPostForUpdate(client, tenant, postId);
      if (!current) throw new AdminContentNotFoundError();
      if (current.revision !== input.revision) {
        if (samePostUpdate(current, input)) return current;
        throw new AdminContentConflictError();
      }
      const translationGroupId = await resolveTranslationGroup(
        client,
        tenant,
        postId,
        current.post_type,
        input.locale,
        input.translation_post_id,
        current.translation_group_id,
      );
      try {
        await client.query(`
          UPDATE post
          SET locale = $4,
              translation_group_id = $5::BIGINT,
              title = $6,
              slug = $7,
              excerpt = NULLIF($8, ''),
              body_markdown = $9,
              status = $10,
              visibility = $11,
              published_at = CASE
                WHEN $10 = 'published' THEN COALESCE($12::TIMESTAMPTZ, published_at, NOW())
                ELSE published_at
              END
          WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT
        `, [tenant.network_id, tenant.site_id, postId, input.locale, translationGroupId, input.title,
          input.slug, input.excerpt, input.body_markdown, input.status, input.visibility, input.published_at]);
      } catch (error) {
        throw mapDatabaseMutationError(error);
      }
      await replacePostTaxonomy(client, tenant.network_id, postId, 'category', input.expected_category_term_ids, input.category_term_ids);
      await replacePostTaxonomy(client, tenant.network_id, postId, 'tag', input.expected_tag_term_ids, input.tag_term_ids);
      await replaceDistribution(client, tenant, postId, input.distribution_site_ids);
      return readPost(client, tenant, postId);
    });
  }

  async delete(tenant: TenantContext, postId: string, expectedRevision: string): Promise<void> {
    await this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const current = await readPostForUpdate(client, tenant, postId);
      if (!current) throw new AdminContentNotFoundError();
      if (current.revision !== expectedRevision) throw new AdminContentConflictError();
      if (current.status !== 'archived') throw new InvalidAdminContentInputError();
      await client.query(`
        DELETE FROM post
        WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT
      `, [postId, tenant.network_id, tenant.site_id]);
    });
  }

  async owner(tenant: TenantContext, postId: string): Promise<{ authorUserId: string; postType: string } | undefined> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const result = await client.query<{ author_user_id: string | null; post_type: string }>(`
        SELECT author_user_id::TEXT AS author_user_id, post_type
        FROM post
        WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT
        LIMIT 1
      `, [postId, tenant.network_id, tenant.site_id]);
      const row = result.rows[0];
      return row ? { authorUserId: row.author_user_id ?? '', postType: row.post_type } : undefined;
    });
  }

  async assignment(tenant: TenantContext, postId: string, taxonomy: string): Promise<PostTermAssignment> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const owner = await lockPost(client, tenant, postId);
      if (!owner) throw new AdminContentNotFoundError();
      return { taxonomy: taxonomy as PostTermAssignment['taxonomy'], term_ids: await assignedTermIDs(client, tenant.network_id, postId, taxonomy) };
    });
  }

  async replaceAssignment(
    tenant: TenantContext,
    postId: string,
    input: ReplacePostTermAssignmentInput,
  ): Promise<PostTermAssignment> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const owner = await lockPost(client, tenant, postId);
      if (!owner) throw new AdminContentNotFoundError();
      const current = await assignedTermIDs(client, tenant.network_id, postId, input.taxonomy);
      if (!sameIDs(current, input.expected_term_ids)) throw new AdminContentConflictError();
      await replacePostTaxonomy(client, tenant.network_id, postId, input.taxonomy, input.expected_term_ids, input.term_ids);
      return { taxonomy: input.taxonomy, term_ids: input.term_ids };
    });
  }

}

export class PostgresAdminTermRepository implements AdminTermRepository, AdminTermMutationRepository {
  private readonly runTransaction: AdminTransactionRunner;
  constructor(runTransaction: AdminTransactionRunner = withTransaction) { this.runTransaction = runTransaction; }

  async list(tenant: TenantContext, input: AdminTermListInput): Promise<AdminTermPage> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const search = `%${escapeLike(input.search ?? '')}%`;
      const args = [tenant.network_id, input.taxonomy, input.status ?? '', input.search ?? '', search];
      const where = `network_id=$1::BIGINT AND taxonomy=$2 AND ($3='' OR status=$3)
        AND ($4='' OR name ILIKE $5 ESCAPE E'\\\\' OR slug ILIKE $5 ESCAPE E'\\\\')`;
      const count = await client.query<{ total: string }>(`SELECT COUNT(*)::TEXT AS total FROM term WHERE ${where}`, args);
      const rows = await client.query<TermRow>(`SELECT term.id::TEXT AS id, term.network_id::TEXT AS network_id,
        term.parent_term_id::TEXT AS parent_term_id, term.taxonomy, term.name, term.slug,
        COALESCE(term.description,'') AS description, term.sort_order, term.status,
        (SELECT COUNT(*)::TEXT FROM term_relationship relation WHERE relation.network_id=term.network_id AND relation.term_id=term.id) AS post_count,
        term.created_at, term.updated_at FROM term WHERE ${where}
        ORDER BY sort_order,name,id LIMIT $6 OFFSET $7`, [...args, input.limit, input.offset]);
      return { items: rows.rows.map(termFromRow), page: { limit: input.limit, offset: input.offset, total: parseCount(count.rows[0]?.total) } };
    });
  }

  async get(tenant: TenantContext, termId: string): Promise<AdminTerm | undefined> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const result = await client.query<TermRow>(`SELECT term.id::TEXT AS id, term.network_id::TEXT AS network_id,
        term.parent_term_id::TEXT AS parent_term_id, term.taxonomy, term.name, term.slug,
        COALESCE(term.description,'') AS description, term.sort_order, term.status,
        (SELECT COUNT(*)::TEXT FROM term_relationship relation WHERE relation.network_id=term.network_id AND relation.term_id=term.id) AS post_count,
        term.created_at, term.updated_at FROM term WHERE term.id=$1::BIGINT AND term.network_id=$2::BIGINT LIMIT 1`, [termId, tenant.network_id]);
      return result.rows[0] ? termFromRow(result.rows[0]) : undefined;
    });
  }

  async create(tenant: TenantContext, input: TermMutationInput): Promise<AdminTerm> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      await validateParent(client, tenant.network_id, input.taxonomy, '', input.parent_term_id);
      let result;
      try {
        result = await client.query<{ id: string }>(`
          INSERT INTO term (network_id, parent_term_id, taxonomy, name, slug, description, sort_order)
          VALUES ($1::BIGINT, $2::BIGINT, $3, $4, $5, NULLIF($6, ''), $7)
          RETURNING id::TEXT AS id
        `, [tenant.network_id, input.parent_term_id, input.taxonomy, input.name, input.slug, input.description, input.sort_order]);
      } catch (error) {
        throw mapDatabaseMutationError(error);
      }
      const termId = result.rows[0]?.id;
      if (!termId) throw new Error('Term insert did not return an id.');
      return readTerm(client, tenant, termId);
    });
  }

  async getForMutation(tenant: TenantContext, termId: string): Promise<AdminTerm | undefined> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const result = await client.query<TermRow>(`
        SELECT ${TERM_COLUMNS}
        FROM term
        WHERE id = $1::BIGINT AND network_id = $2::BIGINT
        LIMIT 1
      `, [termId, tenant.network_id]);
      return result.rows[0] ? termFromRow(result.rows[0]) : undefined;
    });
  }

  async update(tenant: TenantContext, termId: string, input: TermUpdateMutationInput): Promise<AdminTerm> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const current = await readTermForUpdate(client, tenant, termId);
      if (!current) throw new AdminContentNotFoundError();
      if (current.revision !== input.revision) throw new AdminContentConflictError();
      await validateParent(client, tenant.network_id, current.taxonomy, termId, input.parent_term_id);
      try {
        await client.query(`
          UPDATE term
          SET parent_term_id = $3::BIGINT,
              name = $4,
              slug = $5,
              description = NULLIF($6, ''),
              sort_order = $7,
              status = $8
          WHERE network_id = $1::BIGINT AND id = $2::BIGINT
        `, [tenant.network_id, termId, input.parent_term_id, input.name, input.slug, input.description, input.sort_order, input.status]);
      } catch (error) {
        throw mapDatabaseMutationError(error);
      }
      return readTerm(client, tenant, termId);
    });
  }

  async delete(tenant: TenantContext, termId: string, expectedRevision: string): Promise<void> {
    await this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const current = await readTermForUpdate(client, tenant, termId);
      if (!current) throw new AdminContentNotFoundError();
      if (current.revision !== expectedRevision) throw new AdminContentConflictError();
      const children = await client.query<{ count: string }>(`
        SELECT COUNT(*)::TEXT AS count FROM term
        WHERE network_id = $1::BIGINT AND parent_term_id = $2::BIGINT
      `, [tenant.network_id, termId]);
      if (Number(children.rows[0]?.count ?? 0) !== 0) throw new AdminContentInUseError();
      await client.query(`DELETE FROM term WHERE network_id = $1::BIGINT AND id = $2::BIGINT`, [tenant.network_id, termId]);
    });
  }
}

function postFromRow(row: PostRow): Post {
  const value: Post = {
    id: row.id, network_id: row.network_id, site_id: row.site_id, author_user_id: row.author_user_id ?? '', post_type: row.post_type,
    locale: row.locale, permalink_path: '/', translation_group_id: row.translation_group_id, translations: row.translations ?? [], title: row.title,
    slug: row.slug, body_markdown: row.body_markdown, category_term_ids: row.category_term_ids ?? [], tag_term_ids: row.tag_term_ids ?? [],
    distribution_site_ids: row.distribution_site_ids ?? [], status: row.status, visibility: row.visibility as Post['visibility'],
    created_at: row.created_at.toISOString(), updated_at: row.updated_at.toISOString(), revision: revision(row),
  };
  if (row.excerpt) value.excerpt = row.excerpt;
  if (row.published_at) value.published_at = row.published_at.toISOString();
  return value;
}

function termFromRow(row: TermRow): AdminTerm {
  return {
    id: row.id, network_id: row.network_id, parent_term_id: row.parent_term_id, taxonomy: row.taxonomy as AdminTerm['taxonomy'],
    name: row.name, slug: row.slug, description: row.description, sort_order: row.sort_order, status: row.status as AdminTerm['status'],
    post_count: parseCount(row.post_count), created_at: row.created_at.toISOString(), updated_at: row.updated_at.toISOString(), revision: revision(row),
  };
}

function revision(row: object): string {
  return createHash('sha256').update(JSON.stringify(row)).digest('base64url');
}
function parseCount(value: string | undefined): number {
  if (!value || !/^(?:0|[1-9][0-9]*)$/u.test(value)) throw new Error('PostgreSQL count is invalid.');
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw new Error('PostgreSQL count exceeds the supported range.');
  return result;
}
function escapeLike(value: string): string { return value.replace(/[\\%_]/gu, (character) => `\\${character}`); }

async function readPost(client: PoolClient, tenant: TenantContext, postId: string): Promise<Post> {
  const result = await client.query<PostRow>(`
    SELECT ${POST_COLUMNS}
    FROM post
    WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT
    LIMIT 1
  `, [postId, tenant.network_id, tenant.site_id]);
  const row = result.rows[0];
  if (!row) throw new AdminContentNotFoundError();
  return postFromRow(row);
}

async function readPostForUpdate(client: PoolClient, tenant: TenantContext, postId: string): Promise<Post | undefined> {
  const result = await client.query<PostRow>(`
    SELECT ${POST_COLUMNS}
    FROM post
    WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT
    FOR UPDATE
  `, [postId, tenant.network_id, tenant.site_id]);
  return result.rows[0] ? postFromRow(result.rows[0]) : undefined;
}

async function resolveTranslationGroup(
  client: PoolClient,
  tenant: TenantContext,
  currentPostId: string,
  postType: string,
  locale: string,
  translationPostId: string | null,
  currentGroupId: string,
): Promise<string> {
  if (translationPostId !== null) {
    if (translationPostId === currentPostId) throw new InvalidAdminContentInputError();
    const target = await client.query<{ translation_group_id: string; post_type: string; locale: string }>(`
      SELECT translation_group_id::TEXT AS translation_group_id, post_type, locale
      FROM post
      WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT
      FOR SHARE
    `, [tenant.network_id, tenant.site_id, translationPostId]);
    const targetRow = target.rows[0];
    if (!targetRow || targetRow.post_type !== postType || targetRow.locale === locale) {
      throw new InvalidAdminContentInputError();
    }
    const duplicate = await client.query<{ exists: boolean }>(`
      SELECT EXISTS (
        SELECT 1 FROM post
        WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
          AND translation_group_id = $3::BIGINT AND locale = $4
          AND ($5 = '' OR id <> $5::BIGINT)
      ) AS exists
    `, [tenant.network_id, tenant.site_id, targetRow.translation_group_id, locale, currentPostId]);
    if (duplicate.rows[0]?.exists) throw new AdminContentConflictError();
    return targetRow.translation_group_id;
  }
  if (currentPostId !== '') {
    const members = await client.query<{ count: string }>(`
      SELECT COUNT(*)::TEXT AS count
      FROM post
      WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND translation_group_id = $3::BIGINT
    `, [tenant.network_id, tenant.site_id, currentGroupId]);
    if (Number(members.rows[0]?.count ?? 0) === 1) return currentGroupId;
  }
  const sequence = await client.query<{ id: string }>(`SELECT nextval('post_translation_group_id_seq')::TEXT AS id`);
  const id = sequence.rows[0]?.id;
  if (!id) throw new Error('Translation group sequence did not return an id.');
  return id;
}

async function replacePostTaxonomy(
  client: PoolClient,
  networkId: string,
  postId: string,
  taxonomy: string,
  expectedTermIDs: readonly string[],
  termIDs: readonly string[],
): Promise<void> {
  if (termIDs.length > 0) {
    const count = await client.query<{ total: string }>(`
      SELECT COUNT(*)::TEXT AS total
      FROM term
      WHERE network_id = $1::BIGINT
        AND taxonomy = $2
        AND id = ANY($3::BIGINT[])
        AND (status = 'active' OR id = ANY($4::BIGINT[]))
    `, [networkId, taxonomy, termIDs, expectedTermIDs]);
    if (Number(count.rows[0]?.total ?? 0) !== termIDs.length) throw new InvalidAdminContentInputError();
  }
  await client.query(`
    DELETE FROM term_relationship
    USING term
    WHERE term_relationship.network_id = $1::BIGINT
      AND term_relationship.post_id = $2::BIGINT
      AND term.id = term_relationship.term_id
      AND term.network_id = term_relationship.network_id
      AND term.taxonomy = $3
  `, [networkId, postId, taxonomy]);
  if (termIDs.length > 0) {
    await client.query(`
      INSERT INTO term_relationship (network_id, term_id, post_id, sort_order)
      SELECT $1::BIGINT, term_id, $2::BIGINT, ordinal - 1
      FROM unnest($3::BIGINT[]) WITH ORDINALITY AS values(term_id, ordinal)
    `, [networkId, postId, termIDs]);
  }
}

async function replaceDistribution(
  client: PoolClient,
  tenant: TenantContext,
  postId: string,
  siteIDs: readonly string[],
): Promise<void> {
  if (siteIDs.length > 0) {
    const count = await client.query<{ total: string }>(`
      SELECT COUNT(*)::TEXT AS total
      FROM sites
      WHERE network_id = $1::BIGINT
        AND id = ANY($2::BIGINT[])
        AND id <> $3::BIGINT
        AND status = 'active'
    `, [tenant.network_id, siteIDs, tenant.site_id]);
    if (Number(count.rows[0]?.total ?? 0) !== siteIDs.length) throw new InvalidAdminContentInputError();
  }
  await client.query(`
    DELETE FROM post_distribution
    WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND post_id = $3::BIGINT
  `, [tenant.network_id, tenant.site_id, postId]);
  if (siteIDs.length > 0) {
    await client.query(`
      INSERT INTO post_distribution (network_id, site_id, post_id, target_site_id)
      SELECT $1::BIGINT, $2::BIGINT, $3::BIGINT, target_site_id
      FROM unnest($4::BIGINT[]) AS values(target_site_id)
    `, [tenant.network_id, tenant.site_id, postId, siteIDs]);
  }
}

async function lockPost(
  client: PoolClient,
  tenant: TenantContext,
  postId: string,
): Promise<{ authorUserId: string; postType: string } | undefined> {
  const result = await client.query<{ author_user_id: string | null; post_type: string }>(`
    SELECT author_user_id::TEXT AS author_user_id, post_type
    FROM post
    WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT
    FOR UPDATE
  `, [tenant.network_id, tenant.site_id, postId]);
  const row = result.rows[0];
  return row ? { authorUserId: row.author_user_id ?? '', postType: row.post_type } : undefined;
}

async function assignedTermIDs(
  client: PoolClient,
  networkId: string,
  postId: string,
  taxonomy: string,
): Promise<string[]> {
  const result = await client.query<{ term_id: string }>(`
    SELECT relationship.term_id::TEXT AS term_id
    FROM term_relationship AS relationship
    JOIN term ON term.id = relationship.term_id AND term.network_id = relationship.network_id
    WHERE relationship.network_id = $1::BIGINT
      AND relationship.post_id = $2::BIGINT
      AND term.taxonomy = $3
    ORDER BY relationship.term_id
  `, [networkId, postId, taxonomy]);
  return result.rows.map((row) => row.term_id);
}

function sameIDs(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function samePostUpdate(current: Post, input: PostUpdateMutationInput): boolean {
  const translationGroupUnchanged = input.translation_post_id === null
    ? current.translations.length === 0
    : current.translations.some((translation) => translation.post_id === input.translation_post_id);
  const publishedAtUnchanged = input.status !== 'published'
    || input.published_at === null && current.published_at !== undefined
    || input.published_at !== null && current.published_at !== undefined
      && input.published_at === current.published_at;
  return current.locale === input.locale
    && translationGroupUnchanged
    && current.title === input.title
    && current.slug === input.slug
    && (current.excerpt ?? '') === input.excerpt
    && current.body_markdown === input.body_markdown
    && current.status === input.status
    && current.visibility === input.visibility
    && publishedAtUnchanged
    && sameIDs(current.category_term_ids, input.category_term_ids)
    && sameIDs(current.tag_term_ids, input.tag_term_ids)
    && sameIDs(current.distribution_site_ids, input.distribution_site_ids);
}

async function readTerm(client: PoolClient, tenant: TenantContext, termId: string): Promise<AdminTerm> {
  const result = await client.query<TermRow>(`
    SELECT ${TERM_COLUMNS}
    FROM term
    WHERE network_id = $1::BIGINT AND id = $2::BIGINT
    LIMIT 1
  `, [tenant.network_id, termId]);
  const row = result.rows[0];
  if (!row) throw new AdminContentNotFoundError();
  return termFromRow(row);
}

async function readTermForUpdate(client: PoolClient, tenant: TenantContext, termId: string): Promise<AdminTerm | undefined> {
  const result = await client.query<TermRow>(`
    SELECT ${TERM_COLUMNS}
    FROM term
    WHERE network_id = $1::BIGINT AND id = $2::BIGINT
    FOR UPDATE
  `, [tenant.network_id, termId]);
  return result.rows[0] ? termFromRow(result.rows[0]) : undefined;
}

async function validateParent(
  client: PoolClient,
  networkId: string,
  taxonomy: string,
  termId: string,
  parentTermId: string | null,
): Promise<void> {
  if (parentTermId === null) return;
  if (termId !== '' && parentTermId === termId) throw new InvalidAdminContentInputError();
  const parent = await client.query<{ taxonomy: string }>(`
    SELECT taxonomy FROM term WHERE network_id = $1::BIGINT AND id = $2::BIGINT
  `, [networkId, parentTermId]);
  if (!parent.rows[0] || parent.rows[0].taxonomy !== taxonomy) throw new InvalidAdminContentInputError();
  if (termId === '') return;
  const cycle = await client.query<{ exists: boolean }>(`
    WITH RECURSIVE descendants AS (
      SELECT id FROM term WHERE network_id = $1::BIGINT AND parent_term_id = $2::BIGINT
      UNION ALL
      SELECT child.id
      FROM term AS child
      JOIN descendants AS parent ON child.parent_term_id = parent.id
      WHERE child.network_id = $1::BIGINT
    )
    SELECT EXISTS(SELECT 1 FROM descendants WHERE id = $3::BIGINT) AS exists
  `, [networkId, termId, parentTermId]);
  if (cycle.rows[0]?.exists) throw new InvalidAdminContentInputError();
}

function mapDatabaseMutationError(error: unknown): unknown {
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505') {
    return new AdminContentConflictError();
  }
  return error;
}
