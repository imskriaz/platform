import type { PostEffectAuthorization } from './current-post-authorization.ts';
import { postCommandExpiry, postCreationCommandPolicy } from '@platform/api-client/post-creation-command';
import { createHash } from 'node:crypto';
import { parseDatabaseCount } from '../pagination.ts';
import { escapeLike } from '../sql.ts';
import type {
  AdminTerm,
  Post,
  PostEditorOptions,
  PostTermAssignment,
  ReplacePostTermAssignmentInput,
  UpdatePostInput,
} from '@platform/api-client';
import type { PoolClient } from 'pg';
import { and, eq, sql } from 'drizzle-orm';
import { transactionOrm, executeOrm } from '../../database/orm.ts';
import { termTable } from './term-table.ts';
import { withTransaction, assertTransactionContext, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { PostgresBlockRepository, readTree as readBlockTree, sameBlocks, storedBlockMetadata } from '../blocks/repository.ts';
import { BLOCK_RESOURCE_UUID } from '../blocks/patterns-validation.ts';
import { validateBlockTreeResponse } from '@platform/api-client/block-tree';
import type { ReplaceBlocks } from '@platform/api-client';
import type {
  AdminPostAccess,
  AdminPostListInput,
  AdminPostPage,
  AdminPostRevisionPage,
  AdminPostAutosave,
  AdminPostRepository,
  AdminPostMutationRepository,
  AdminTermListInput,
  AdminTermPage,
  AdminTermRepository,
  AdminTermMutationRepository,
  AdminTransactionRunner,
  EditorOptionsInput,
  PostMutationInput,
  PostMutationTarget,
  PostUpdateMutationInput,
  PreparePostBlocks,
  TermMutationInput,
  TermUpdateMutationInput,
} from './types.ts';
import {
  AdminContentCapacityError,
  AdminContentConflictError,
  AdminContentInUseError,
  AdminContentNotFoundError,
  InvalidAdminContentInputError,
  InheritedBlockPatternReferenceError,
} from './errors.ts';

type PostRow = {
  id: string; network_id: string; site_id: string; author_user_id: string | null; post_type: string;
  parent_post_id: string | null; menu_order: number; template_key: string; post_format: Post['post_format']; author_display_name: string; comment_count: string;
  origin_post_id: string;
  locale: string; translation_group_id: string; title: string; slug: string; excerpt: string | null;
  body_markdown: string; translations: Post['translations']; category_term_ids: string[]; category_terms: Post['category_terms'];
  tag_term_ids: string[]; tag_terms: Post['tag_terms']; distribution_site_ids: string[];
  status: string; visibility: string; published_at: Date | null; created_at: Date; updated_at: Date;
};
type PostListRow = PostRow & { total: string; item_present: boolean };
type TermRow = {
  id: string; network_id: string; parent_term_id: string | null; origin_term_id: string; translation_group_id: string; taxonomy: string; locale: string; name: string; slug: string;
  description: string; sort_order: number; status: string; post_count: string; created_at: Date; updated_at: Date;
};

const POST_COLUMNS = `
  post.id::TEXT AS id, post.network_id::TEXT AS network_id, post.site_id::TEXT AS site_id,
  post.origin_post_id::TEXT AS origin_post_id,
  post.parent_post_id::TEXT AS parent_post_id,
  post.menu_order,
  post.template_key,
  post.post_format,
  post.author_user_id::TEXT AS author_user_id,
  COALESCE((SELECT account.display_name FROM users AS account WHERE account.id=post.author_user_id), '') AS author_display_name,
  (SELECT COUNT(*)::TEXT FROM comment WHERE comment.post_id=post.id AND comment.status='approved') AS comment_count,
  post.post_type, post.locale,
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
  COALESCE((SELECT jsonb_agg(jsonb_build_object('id', term.id::TEXT, 'name', term.name, 'slug', term.slug)
    ORDER BY relation.sort_order, relation.term_id) FROM term_relationship relation JOIN term
    ON term.id = relation.term_id AND term.network_id = relation.network_id
    WHERE relation.network_id = post.network_id AND relation.post_id = post.id AND term.taxonomy='category'), '[]'::JSONB) AS category_terms,
  ARRAY(SELECT relation.term_id::TEXT FROM term_relationship relation JOIN term
    ON term.id = relation.term_id AND term.network_id = relation.network_id
    WHERE relation.network_id = post.network_id AND relation.post_id = post.id AND term.taxonomy='tag'
    ORDER BY relation.sort_order, relation.term_id) AS tag_term_ids,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('id', term.id::TEXT, 'name', term.name, 'slug', term.slug)
    ORDER BY relation.sort_order, relation.term_id) FROM term_relationship relation JOIN term
    ON term.id = relation.term_id AND term.network_id = relation.network_id
    WHERE relation.network_id = post.network_id AND relation.post_id = post.id AND term.taxonomy='tag'), '[]'::JSONB) AS tag_terms,
  ARRAY(SELECT distribution.target_site_id::TEXT FROM post_distribution distribution
    WHERE distribution.network_id = post.network_id AND distribution.site_id = post.site_id AND distribution.post_id = post.id
    ORDER BY distribution.target_site_id) AS distribution_site_ids,
  post.status, post.visibility, post.published_at, post.created_at, post.updated_at`;

const EFFECTIVE_ADMIN_POSTS = `
  SELECT local_post.id AS post_id
  FROM post AS local_post
  WHERE local_post.network_id = $1::BIGINT
    AND local_post.site_id = $2::BIGINT
  UNION
  SELECT effective.post_id
  FROM effective_published_site_posts($1::BIGINT, $2::BIGINT) AS effective`;

const TERM_COLUMNS = `
  term.id::TEXT AS id,
  term.network_id::TEXT AS network_id,
  term.parent_term_id::TEXT AS parent_term_id,
  term.origin_term_id::TEXT AS origin_term_id,
  term.translation_group_id::TEXT AS translation_group_id,
  term.taxonomy,
  term.locale,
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
        access.readOwn, access.userId, access.readOthers, access.readPrivate, input.locale ?? ''];
      const where = `post.post_type=$3
        AND ($4='' OR post.status=$4) AND ($5='' OR post.title ILIKE $6 ESCAPE E'\\\\' OR post.slug ILIKE $6 ESCAPE E'\\\\')
        AND (($7::BOOLEAN AND post.author_user_id=$8::BIGINT) OR ($9::BOOLEAN AND post.author_user_id IS DISTINCT FROM $8::BIGINT))
        AND (post.status='published' OR $10::BOOLEAN)
        AND (
          $11 = ''
          OR post.locale = $11
          OR (
            NOT EXISTS (
              SELECT 1
              FROM effective AS translated_effective
              JOIN post AS translated ON translated.id=translated_effective.post_id
              WHERE translated.translation_group_id=post.translation_group_id
                AND translated.locale=$11
                AND (($7::BOOLEAN AND translated.author_user_id=$8::BIGINT) OR ($9::BOOLEAN AND translated.author_user_id IS DISTINCT FROM $8::BIGINT))
                AND (translated.status='published' OR $10::BOOLEAN)
            )
            AND post.id = (
              SELECT fallback.id
              FROM effective AS fallback_effective
              JOIN post AS fallback ON fallback.id=fallback_effective.post_id
              WHERE fallback.translation_group_id=post.translation_group_id
                AND (($7::BOOLEAN AND fallback.author_user_id=$8::BIGINT) OR ($9::BOOLEAN AND fallback.author_user_id IS DISTINCT FROM $8::BIGINT))
                AND (fallback.status='published' OR $10::BOOLEAN)
              ORDER BY (fallback.locale=(SELECT default_locale FROM sites WHERE network_id=$1::BIGINT AND id=$2::BIGINT)) DESC,
                       fallback.locale, fallback.id
              LIMIT 1
            )
          )
        )`;
      const result = await client.query<PostListRow>(input.hierarchical ? `
        WITH RECURSIVE effective AS MATERIALIZED (${EFFECTIVE_ADMIN_POSTS}),
        matching_posts AS MATERIALIZED (
          SELECT post.id, post.parent_post_id, post.menu_order, post.title, post.updated_at
          FROM effective JOIN post ON post.id=effective.post_id
          WHERE ${where}
        ), post_tree AS (
          SELECT match.id, match.parent_post_id, match.updated_at,
                 ARRAY[LPAD(match.menu_order::TEXT, 7, '0') || ':' || LOWER(match.title) || ':' || LPAD(match.id::TEXT, 20, '0')] AS tree_path,
                 ARRAY[match.id] AS visited_ids
          FROM matching_posts AS match
          WHERE match.parent_post_id IS NULL
             OR NOT EXISTS (SELECT 1 FROM matching_posts AS parent WHERE parent.id=match.parent_post_id)
          UNION ALL
          SELECT child.id, child.parent_post_id, child.updated_at,
                 parent.tree_path || (LPAD(child.menu_order::TEXT, 7, '0') || ':' || LOWER(child.title) || ':' || LPAD(child.id::TEXT, 20, '0')),
                 parent.visited_ids || child.id
          FROM matching_posts AS child
          JOIN post_tree AS parent ON parent.id=child.parent_post_id
          WHERE NOT child.id=ANY(parent.visited_ids)
        ), ordered_posts AS (
          SELECT tree.id, tree.updated_at, tree.tree_path FROM post_tree AS tree
          UNION ALL
          SELECT match.id, match.updated_at, ARRAY['~', LPAD(match.id::TEXT, 20, '0')]
          FROM matching_posts AS match
          WHERE NOT EXISTS (SELECT 1 FROM post_tree AS placed WHERE placed.id=match.id)
        ), selected_page AS MATERIALIZED (
          SELECT id, updated_at, tree_path
          FROM ordered_posts
          ORDER BY tree_path
          LIMIT $12 OFFSET $13
        ), page_total AS (
          SELECT COUNT(*)::TEXT AS total FROM matching_posts
        )
        SELECT page_total.total, selected_page.id IS NOT NULL AS item_present, ${POST_COLUMNS}
        FROM page_total
        LEFT JOIN selected_page ON TRUE
        LEFT JOIN post ON post.id=selected_page.id
        ORDER BY selected_page.tree_path NULLS LAST` : `
        WITH effective AS MATERIALIZED (${EFFECTIVE_ADMIN_POSTS}),
        matching_posts AS MATERIALIZED (
          SELECT post.id, post.updated_at
          FROM effective JOIN post ON post.id=effective.post_id
          WHERE ${where}
        ), selected_page AS MATERIALIZED (
          SELECT id, updated_at
          FROM matching_posts
          ORDER BY updated_at DESC, id DESC
          LIMIT $12 OFFSET $13
        ), page_total AS (
          SELECT COUNT(*)::TEXT AS total FROM matching_posts
        )
        SELECT page_total.total, selected_page.id IS NOT NULL AS item_present, ${POST_COLUMNS}
        FROM page_total
        LEFT JOIN selected_page ON TRUE
        LEFT JOIN post ON post.id=selected_page.id
        ORDER BY selected_page.updated_at DESC NULLS LAST, selected_page.id DESC NULLS LAST`,
        [...args, input.limit, input.offset]);
      const pageRows = result.rows.filter((row) => row.item_present);
      const items = await withEffectiveTranslations(client, tenant, pageRows.map((row) => postFromRow(row, tenant, input.locale)));
      return { items, page: { limit: input.limit, offset: input.offset, total: parseDatabaseCount(result.rows[0]?.total) } };
    });
  }

  async get(tenant: TenantContext, postId: string, access: AdminPostAccess): Promise<Post | undefined> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: access.userId }, async (client) => {
      const result = await client.query<PostRow>(`
        WITH effective AS (${EFFECTIVE_ADMIN_POSTS})
        SELECT ${POST_COLUMNS}
        FROM effective JOIN post ON post.id=effective.post_id
        WHERE post.id=$3::BIGINT
          AND (($4::BOOLEAN AND post.author_user_id=$5::BIGINT) OR ($6::BOOLEAN AND post.author_user_id IS DISTINCT FROM $5::BIGINT))
          AND (post.status='published' OR $7::BOOLEAN)
        LIMIT 1`, [tenant.network_id, tenant.site_id, postId, access.readOwn, access.userId, access.readOthers, access.readPrivate]);
      if (!result.rows[0]) return undefined;
      return (await withEffectiveTranslations(client, tenant, [postFromRow(result.rows[0], tenant)]))[0];
    });
  }

  async type(tenant: TenantContext, postId: string): Promise<string | undefined> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const result = await client.query<{ post_type: string }>(`
        WITH effective AS (${EFFECTIVE_ADMIN_POSTS})
        SELECT post.post_type
        FROM effective JOIN post ON post.id=effective.post_id
        WHERE post.id=$3::BIGINT
        LIMIT 1`, [tenant.network_id, tenant.site_id, postId]);
      return result.rows[0]?.post_type;
    });
  }

  async editorOptions(tenant: TenantContext, input: EditorOptionsInput, access: AdminPostAccess): Promise<PostEditorOptions> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: access.userId }, async (client) => {
      const primary = await client.query<{ default_locale: string }>(
        `SELECT default_locale FROM sites WHERE network_id=$1::BIGINT AND id=$2::BIGINT AND status IN ('public','private')`,
        [tenant.network_id, tenant.site_id],
      );
      const primaryLocale = primary.rows[0]?.default_locale;
      if (!primaryLocale) throw new Error('The resolved Site is not available.');
      const sites = await client.query<{ id: string; name: string; url: string; default_locale: string }>(
        `SELECT id::TEXT AS id, name, url, default_locale FROM sites
         WHERE network_id=$1::BIGINT AND id<>$2::BIGINT AND status IN ('public','private')
         ORDER BY is_primary DESC, name, id LIMIT 100`, [tenant.network_id, tenant.site_id],
      );
      const search = `%${escapeLike(input.search ?? '')}%`;
      const candidates = await client.query<{ id: string; locale: string; title: string; status: 'draft' | 'published' }>(
        `WITH effective AS (${EFFECTIVE_ADMIN_POSTS})
         SELECT post.id::TEXT AS id, post.locale, post.title, post.status
         FROM effective JOIN post ON post.id=effective.post_id
         WHERE post.post_type=$3
           AND ($4='' OR post.locale<>$4) AND ($5='' OR post.id<>$5::BIGINT)
           AND ($6='' OR post.title ILIKE $7 ESCAPE E'\\\\' OR post.slug ILIKE $7 ESCAPE E'\\\\')
           AND (($8::BOOLEAN AND post.author_user_id=$9::BIGINT) OR ($10::BOOLEAN AND post.author_user_id IS DISTINCT FROM $9::BIGINT))
           AND (post.status='published' OR $11::BOOLEAN) AND post.status<>'archived'
         ORDER BY post.updated_at DESC,post.id DESC LIMIT $12`,
        [tenant.network_id, tenant.site_id, input.post_type, input.locale ?? '', input.exclude_post_id ?? '', input.search ?? '', search,
          access.readOwn, access.userId, access.readOthers, access.readPrivate, input.limit],
      );
      const parentCandidates = input.hierarchical
        ? await client.query<PostEditorOptions['parent_candidates'][number]>(`
          WITH RECURSIVE effective AS (${EFFECTIVE_ADMIN_POSTS}), excluded_descendants AS (
            SELECT post.id
            FROM effective JOIN post ON post.id=effective.post_id
            WHERE post.id=NULLIF($5, '')::BIGINT
            UNION ALL
            SELECT child.id
            FROM effective JOIN post AS child ON child.id=effective.post_id
            JOIN excluded_descendants AS parent ON child.parent_post_id=parent.id
          ), candidate_matches AS MATERIALIZED (
            SELECT post.id, post.parent_post_id, post.menu_order, post.title
            FROM effective JOIN post ON post.id=effective.post_id
            WHERE post.post_type=$3
              AND post.network_id=$1::BIGINT AND post.site_id=$2::BIGINT
              AND ($4='' OR post.locale=$4)
              AND NOT EXISTS (SELECT 1 FROM excluded_descendants AS excluded WHERE excluded.id=post.id)
              AND ($6='' OR post.title ILIKE $7 ESCAPE E'\\\\' OR post.slug ILIKE $7 ESCAPE E'\\\\')
              AND (($8::BOOLEAN AND post.author_user_id=$9::BIGINT) OR ($10::BOOLEAN AND post.author_user_id IS DISTINCT FROM $9::BIGINT))
              AND (post.status='published' OR $11::BOOLEAN) AND post.status<>'archived'
          ), candidate_tree AS (
            SELECT match.id, match.parent_post_id, match.title,
                   ARRAY[LPAD(match.menu_order::TEXT, 7, '0') || ':' || LOWER(match.title) || ':' || LPAD(match.id::TEXT, 20, '0')] AS tree_path,
                   ARRAY[match.id] AS visited_ids
            FROM candidate_matches AS match
            WHERE match.parent_post_id IS NULL
               OR NOT EXISTS (SELECT 1 FROM candidate_matches AS parent WHERE parent.id=match.parent_post_id)
            UNION ALL
            SELECT child.id, child.parent_post_id, child.title,
                   parent.tree_path || (LPAD(child.menu_order::TEXT, 7, '0') || ':' || LOWER(child.title) || ':' || LPAD(child.id::TEXT, 20, '0')),
                   parent.visited_ids || child.id
            FROM candidate_matches AS child
            JOIN candidate_tree AS parent ON parent.id=child.parent_post_id
            WHERE NOT child.id=ANY(parent.visited_ids)
          ), ordered_candidates AS (
            SELECT id, parent_post_id, title, tree_path FROM candidate_tree
            UNION ALL
            SELECT match.id, match.parent_post_id, match.title, ARRAY['~', LPAD(match.id::TEXT, 20, '0')]
            FROM candidate_matches AS match
            WHERE NOT EXISTS (SELECT 1 FROM candidate_tree AS placed WHERE placed.id=match.id)
          )
          SELECT candidate.id::TEXT AS id, candidate.title, candidate.parent_post_id::TEXT AS parent_post_id
          FROM ordered_candidates AS candidate
          ORDER BY candidate.tree_path
          LIMIT $12`,
          [tenant.network_id, tenant.site_id, input.post_type, input.locale ?? '', input.exclude_post_id ?? '', input.search ?? '', search,
            access.readOwn, access.userId, access.readOthers, access.readPrivate, input.limit],
        )
        : { rows: [] };
      return {
        network_id: tenant.network_id,
        network_name: tenant.network_name,
        primary_locale: primaryLocale,
        languages: [],
        distribution_sites: sites.rows.map((site) => ({ id: site.id, name: site.name, url: site.url, primary_locale: site.default_locale })),
        translation_candidates: candidates.rows.map((candidate) => ({ post_id: candidate.id, locale: candidate.locale, title: candidate.title, status: candidate.status })),
        parent_candidates: parentCandidates.rows,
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
        WHERE site.network_id=$1::BIGINT AND site.id=$2::BIGINT AND site.status IN ('public','private')
        GROUP BY site.id, site.default_locale`, [tenant.network_id, tenant.site_id]);
      const row = result.rows[0];
      if (!row?.primary_locale) throw new Error('The resolved Site is not active.');
      return { structure: row.structure, primaryLocale: row.primary_locale };
    });
  }

  async revisions(tenant: TenantContext, postId: string, limit: number, offset: number): Promise<AdminPostRevisionPage> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const result = await client.query<{ id: string; post_id: string; author_user_id: string; author_display_name: string; snapshot: UpdatePostInput; created_at: Date; total: string }>(`
        SELECT revision.id::TEXT, revision.post_id::TEXT, revision.author_user_id::TEXT,
               COALESCE(account.display_name, '') AS author_display_name,
               revision.snapshot, revision.created_at, COUNT(*) OVER()::TEXT AS total
        FROM post_revision revision LEFT JOIN users account ON account.id=revision.author_user_id
        WHERE revision.network_id=$1::BIGINT AND revision.site_id=$2::BIGINT AND revision.post_id=$3::BIGINT
        ORDER BY revision.created_at DESC, revision.id DESC LIMIT $4 OFFSET $5`, [tenant.network_id, tenant.site_id, postId, limit, offset]);
      return { items: result.rows.map((row) => ({ id: row.id, post_id: row.post_id, author_user_id: row.author_user_id, author_display_name: row.author_display_name, snapshot: storedPostSnapshot(row.snapshot, row.post_id), created_at: row.created_at.toISOString() })), page: { limit, offset, total: parseDatabaseCount(result.rows[0]?.total ?? '0') } };
    });
  }

  async autosave(tenant: TenantContext, userId: string, postId: string): Promise<AdminPostAutosave | null> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId }, async (client) => {
      const row = (await client.query<{ post_id: string; base_revision: string; snapshot: PostUpdateMutationInput; updated_at: Date }>(`SELECT post_id::TEXT, base_revision, snapshot, updated_at FROM post_autosave WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND post_id=$3::BIGINT AND author_user_id=$4::BIGINT`, [tenant.network_id, tenant.site_id, postId, userId])).rows[0];
      return row ? { post_id: row.post_id, base_revision: row.base_revision, snapshot: storedPostSnapshot(row.snapshot, row.post_id), updated_at: row.updated_at.toISOString() } : null;
    });
  }

  async replaceAutosave(tenant: TenantContext, userId: string, postId: string, baseRevision: string, snapshot: UpdatePostInput, authorizeEffect: PostEffectAuthorization, signal?: AbortSignal, prepareBlocks?: PreparePostBlocks): Promise<AdminPostAutosave> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId, signal }, async (client) => {
      const effectTarget = await readEffectivePost(client, tenant, postId);
      if (!effectTarget) throw new AdminContentNotFoundError();
      await authorizeEffect(client, effectTarget);
      // The existing override identity fence also serializes source updates,
      // deletion and inherited snapshots; acquire before any Post row lock.
      await client.query('SELECT pg_advisory_xact_lock(1129270868, $1::INTEGER)', [advisoryKey(effectTarget.origin_post_id)]);
      const effectLocked = await readPostForUpdate(client, tenant, postId);
      if (!effectLocked && !effectTarget.inherited) throw new AdminContentNotFoundError();
      if (effectLocked && effectLocked.post_type !== effectTarget.post_type) throw new AdminContentConflictError();
      if (effectLocked) await authorizeEffect(client, effectLocked);
      if (!effectLocked || effectLocked.revision !== baseRevision) throw new AdminContentConflictError();
      let savedSnapshot = snapshot;
      if (snapshot.blocks !== undefined) {
        if (effectLocked.post_type !== 'page' || !prepareBlocks) throw new InvalidAdminContentInputError();
        const blocks = await prepareBlocks(client);
        const currentTree = await readBlockTree(client, postId, tenant.network_id, tenant.site_id);
        if (blocks.revision !== snapshot.blocks.revision || currentTree.revision !== blocks.revision) throw new AdminContentConflictError();
        savedSnapshot = { ...snapshot, blocks };
      }
      const result = await client.query<{ post_id: string; base_revision: string; snapshot: PostUpdateMutationInput; updated_at: Date }>(`
        INSERT INTO post_autosave (post_id, network_id, site_id, author_user_id, base_revision, snapshot)
        VALUES ($3::BIGINT, $1::BIGINT, $2::BIGINT, $4::BIGINT, $5, $6::JSONB)
        ON CONFLICT (post_id, author_user_id) DO UPDATE SET base_revision=EXCLUDED.base_revision, snapshot=EXCLUDED.snapshot, updated_at=NOW()
        RETURNING post_id::TEXT, base_revision, snapshot, updated_at`, [tenant.network_id, tenant.site_id, postId, userId, baseRevision, JSON.stringify(savedSnapshot)]);
      const row = result.rows[0];
      if (!row) throw new Error('Post autosave did not persist.');
      return { post_id: row.post_id, base_revision: row.base_revision, snapshot: storedPostSnapshot(row.snapshot, row.post_id), updated_at: row.updated_at.toISOString() };
    });
  }

  async deleteAutosave(tenant: TenantContext, userId: string, postId: string, authorizeEffect: PostEffectAuthorization, signal?: AbortSignal): Promise<void> {
    await this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId, signal }, async (client) => {
      const effectTarget = await readEffectivePost(client, tenant, postId);
      if (!effectTarget) throw new AdminContentNotFoundError();
      await authorizeEffect(client, effectTarget);
      // The existing override identity fence also serializes source updates,
      // deletion and inherited snapshots; acquire before any Post row lock.
      await client.query('SELECT pg_advisory_xact_lock(1129270868, $1::INTEGER)', [advisoryKey(effectTarget.origin_post_id)]);
      const effectLocked = await readPostForUpdate(client, tenant, postId);
      if (!effectLocked && !effectTarget.inherited) throw new AdminContentNotFoundError();
      if (effectLocked && effectLocked.post_type !== effectTarget.post_type) throw new AdminContentConflictError();
      if (effectLocked) await authorizeEffect(client, effectLocked);
      await client.query('DELETE FROM post_autosave WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND post_id=$3::BIGINT AND author_user_id=$4::BIGINT', [tenant.network_id, tenant.site_id, postId, userId]);
    });
  }

  async create(tenant: TenantContext, userId: string, input: PostMutationInput, authorizeEffect: (client: PoolClient, replay?: Post) => Promise<void>, signal?: AbortSignal): Promise<{ post: Post; created: boolean }> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId, signal }, async (client) => {
      await authorizeEffect(client);
      const scope = [tenant.network_id, tenant.site_id, userId];
      const requestHash = createHash('sha256').update(JSON.stringify(
        Object.fromEntries(Object.entries(input).filter(([key]) => key !== 'command_key').sort(([left], [right]) => left.localeCompare(right))),
      )).digest('hex');
      // Serialize this user's Site admissions, cleanup, replay and result deletion.
      // The pool's lock/statement deadlines bound contention across processes.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended('post-create:' || $1 || ':' || $2 || ':' || $3, 0))", scope);
      const clock = await client.query<{ now_ms: string }>("SELECT (extract(epoch FROM clock_timestamp()) * 1000)::BIGINT::TEXT AS now_ms");
      const now = Number(clock.rows[0]?.now_ms);
      const expiresAt = postCommandExpiry(input.command_key, now);
      if (!expiresAt) throw new AdminContentConflictError();
      const existing = await client.query<{ request_hash: string; post_id: string | null }>(`
        SELECT request_hash, post_id::TEXT AS post_id FROM post_creation_command
        WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT AND command_key=$4::UUID
      `, [...scope, input.command_key]);
      const replay = existing.rows[0];
      if (replay) {
        if (replay.request_hash !== requestHash) throw new AdminContentConflictError();
        if (!replay.post_id) throw new AdminContentNotFoundError();
        const post = await readPost(client, tenant, replay.post_id);
        await authorizeEffect(client, post);
        return { post, created: false };
      }
      await client.query(`
        DELETE FROM post_creation_command WHERE (network_id, site_id, requester_user_id, command_key) IN (
          SELECT network_id, site_id, requester_user_id, command_key FROM post_creation_command
          WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT AND expires_at <= clock_timestamp()
          ORDER BY expires_at, command_key LIMIT $4
        )
      `, [...scope, postCreationCommandPolicy.cleanupBatch]);
      const capacity = await client.query<{ total: string }>(`
        SELECT count(*)::TEXT AS total FROM post_creation_command
        WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT
      `, scope);
      const total = Number(capacity.rows[0]?.total);
      if (!Number.isSafeInteger(total) || total >= postCreationCommandPolicy.maximumPendingPerUserSite) {
        throw new AdminContentCapacityError();
      }
      const parentPostId = await resolveTranslatedParentPostID(client, tenant, input.post_type, input.locale, input.parent_post_id);
      await validatePostParent(client, tenant, input.post_type, input.locale, '', parentPostId);
      const translationGroupId = await resolveTranslationGroup(client, tenant, '', input.post_type, input.locale, input.translation_post_id, '');
      let inserted;
      try {
        inserted = await client.query<{ id: string }>(`
          INSERT INTO post (
            network_id, site_id, parent_post_id, menu_order, template_key, post_format, author_user_id, post_type, locale, translation_group_id,
            title, slug, excerpt, body_markdown, status, visibility
          ) VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4, $5, COALESCE(NULLIF($6, ''), (SELECT default_post_format FROM site_behavior_settings WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT), 'standard'), $7::BIGINT, $8, $9, $10::BIGINT,
                    $11, $12, NULLIF($13, ''), $14, 'draft', $15)
          RETURNING id::TEXT AS id
      `, [tenant.network_id, tenant.site_id, parentPostId, input.menu_order, input.template_key ?? 'default', input.post_format ?? '', userId, input.post_type, input.locale, translationGroupId,
          input.title, input.slug, input.excerpt, input.body_markdown, input.visibility]);
      } catch (error) {
        throw mapDatabaseMutationError(error);
      }
      const postId = inserted.rows[0]?.id;
      if (!postId) throw new Error('Post insert did not return an id.');
      const categoryIDs = input.category_term_ids.length > 0
        ? input.category_term_ids
        : (await client.query<{ id: string }>('SELECT default_post_category_term_id::TEXT AS id FROM site_behavior_settings WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND default_post_category_term_id IS NOT NULL', [tenant.network_id, tenant.site_id])).rows.map((row) => row.id);
      await replacePostTaxonomy(client, tenant, postId, input.locale, 'category', [], categoryIDs);
      await replacePostTaxonomy(client, tenant, postId, input.locale, 'tag', [], input.tag_term_ids);
      await replaceDistribution(client, tenant, postId, input.distribution_site_ids);
      const commandSaved = await client.query(`
        INSERT INTO post_creation_command (network_id, site_id, requester_user_id, command_key, request_hash, post_id, expires_at)
        SELECT $1::BIGINT, $2::BIGINT, $3::BIGINT, $4::UUID, $5, $6::BIGINT, $7::TIMESTAMPTZ
        WHERE $7::TIMESTAMPTZ > clock_timestamp()
        RETURNING command_key
      `, [...scope, input.command_key, requestHash, postId, new Date(expiresAt).toISOString()]);
      if (commandSaved.rows.length !== 1) throw new AdminContentConflictError();
      return { post: await readPost(client, tenant, postId), created: true };
    });
  }

  async getForMutation(tenant: TenantContext, postId: string): Promise<PostMutationTarget | undefined> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const result = await client.query<PostRow>(`
        WITH effective AS (${EFFECTIVE_ADMIN_POSTS})
        SELECT ${POST_COLUMNS}
        FROM effective JOIN post ON post.id=effective.post_id
        WHERE post.id = $3::BIGINT
        LIMIT 1
      `, [tenant.network_id, tenant.site_id, postId]);
      if (!result.rows[0]) return undefined;
      return (await withEffectiveTranslations(client, tenant, [mutationTargetFromRow(result.rows[0], tenant)]))[0];
    });
  }

  async update(tenant: TenantContext, userId: string, postId: string, input: PostUpdateMutationInput, authorizeEffect: PostEffectAuthorization, signal?: AbortSignal, prepareBlocks?: PreparePostBlocks): Promise<Post> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId, signal }, async (client) => {
      const effectTarget = await readEffectivePost(client, tenant, postId);
      if (!effectTarget) throw new AdminContentNotFoundError();
      await authorizeEffect(client, effectTarget);
      // The existing override identity fence also serializes source updates,
      // deletion and inherited snapshots; acquire before any Post row lock.
      await client.query('SELECT pg_advisory_xact_lock(1129270868, $1::INTEGER)', [advisoryKey(effectTarget.origin_post_id)]);
      const effectLocked = await readPostForUpdate(client, tenant, postId);
      if (!effectLocked && !effectTarget.inherited) throw new AdminContentNotFoundError();
      if (effectLocked && effectLocked.post_type !== effectTarget.post_type) throw new AdminContentConflictError();
      if (effectLocked) await authorizeEffect(client, effectLocked);
      const target = effectLocked ? { ...effectTarget, ...effectLocked } : await readEffectivePost(client, tenant, postId);
      if (!target) throw new AdminContentNotFoundError();
      if (target.post_type !== effectTarget.post_type) throw new AdminContentConflictError();
      if (!effectLocked) await authorizeEffect(client, target);
      const currentTree = target.post_type === 'page'
        ? await readBlockTree(client, target.id, target.network_id, target.site_id) : undefined;
      let nextBlocks: ReplaceBlocks | undefined;
      if (input.blocks !== undefined) {
        if (!currentTree || !prepareBlocks) throw new InvalidAdminContentInputError();
        nextBlocks = await prepareBlocks(client);
        if (nextBlocks.revision !== input.blocks.revision) throw new AdminContentConflictError();
        if (currentTree.revision !== nextBlocks.revision && !sameBlocks(currentTree.blocks, nextBlocks.blocks)) throw new AdminContentConflictError();
      }
      const blocksChanged = Boolean(currentTree && nextBlocks && !sameBlocks(currentTree.blocks, nextBlocks.blocks));
      if (target.revision !== input.revision) {
        if (!blocksChanged && samePostUpdate(target, input)) return target;
        throw new AdminContentConflictError();
      }
      if (target.inherited) {
        const created = await createPostOverride(client, tenant, userId, target, input, nextBlocks);
        if (nextBlocks) {
          if (blocksChanged) await client.query(`INSERT INTO post_revision (network_id, site_id, post_id, author_user_id, snapshot) VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4::BIGINT, $5::JSONB)`, [tenant.network_id, tenant.site_id, created.id, userId, JSON.stringify({ ...postUpdateSnapshot(target), blocks: currentTree && { revision: currentTree.revision, blocks: currentTree.blocks } })]);
          const localTree = await readBlockTree(client, created.id, tenant.network_id, tenant.site_id);
          await new PostgresBlockRepository().replace(tenant, created.id, localTree.revision, nextBlocks.blocks, client, async () => authorizeEffect(client, created));
        }
        return created;
      }
      const current = effectLocked;
      if (!current) throw new AdminContentNotFoundError();
      if (current.revision !== input.revision) {
        if (!blocksChanged && samePostUpdate(current, input)) return current;
        throw new AdminContentConflictError();
      }
      if (!blocksChanged && samePostUpdate(current, input)) return current;
      await client.query(`INSERT INTO post_revision (network_id, site_id, post_id, author_user_id, snapshot) VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4::BIGINT, $5::JSONB)`, [tenant.network_id, tenant.site_id, current.id, userId, JSON.stringify({ ...postUpdateSnapshot(current), ...(currentTree ? { blocks: { revision: currentTree.revision, blocks: currentTree.blocks } } : {}) })]);
      const translationGroupId = await resolveTranslationGroup(
        client,
        tenant,
        current.id,
        current.post_type,
        input.locale,
        input.translation_post_id,
        current.translation_group_id,
      );
      await validatePostParent(client, tenant, current.post_type, input.locale, current.id, input.parent_post_id);
      try {
        await client.query(`
          UPDATE post
          SET parent_post_id = $4::BIGINT,
              menu_order = $5,
              template_key = $6,
              post_format = $7,
              locale = $8,
              translation_group_id = $9::BIGINT,
              title = $10,
              slug = $11,
              excerpt = NULLIF($12, ''),
              body_markdown = $13,
              status = $14::VARCHAR,
              visibility = $15,
              published_at = CASE
                WHEN $14::VARCHAR = 'published' THEN COALESCE($16::TIMESTAMPTZ, published_at, NOW())
                ELSE published_at
              END
          WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT
        `, [tenant.network_id, tenant.site_id, current.id, input.parent_post_id, input.menu_order, input.template_key ?? 'default', input.post_format ?? 'standard', input.locale, translationGroupId, input.title,
          input.slug, input.excerpt, input.body_markdown, input.status, input.visibility, input.published_at]);
      } catch (error) {
        throw mapDatabaseMutationError(error);
      }
      await replacePostTaxonomy(client, tenant, current.id, input.locale, 'category', input.expected_category_term_ids, input.category_term_ids);
      await replacePostTaxonomy(client, tenant, current.id, input.locale, 'tag', input.expected_tag_term_ids, input.tag_term_ids);
      await replaceDistribution(client, tenant, current.id, input.distribution_site_ids);
      if (nextBlocks && blocksChanged) await new PostgresBlockRepository().replace(tenant, current.id, currentTree!.revision, nextBlocks.blocks, client, async () => authorizeEffect(client, current));
      return readPost(client, tenant, current.id);
    });
  }

  async delete(tenant: TenantContext, userId: string, postId: string, expectedRevision: string, authorizeEffect: PostEffectAuthorization, signal?: AbortSignal): Promise<void> {
    await this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId, signal }, async (client) => {
      const effectTarget = await readEffectivePost(client, tenant, postId);
      if (!effectTarget) throw new AdminContentNotFoundError();
      await authorizeEffect(client, effectTarget);
      // The existing override identity fence also serializes source updates,
      // deletion and inherited snapshots; acquire before any Post row lock.
      await client.query('SELECT pg_advisory_xact_lock(1129270868, $1::INTEGER)', [advisoryKey(effectTarget.origin_post_id)]);
      const effectLocked = await readPostForUpdate(client, tenant, postId);
      if (!effectLocked && !effectTarget.inherited) throw new AdminContentNotFoundError();
      if (effectLocked && effectLocked.post_type !== effectTarget.post_type) throw new AdminContentConflictError();
      if (effectLocked) await authorizeEffect(client, effectLocked);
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
        WHERE id = $3::BIGINT
          AND EXISTS (
            SELECT 1 FROM (${EFFECTIVE_ADMIN_POSTS}) AS effective
            WHERE effective.post_id = post.id
          )
        LIMIT 1
      `, [tenant.network_id, tenant.site_id, postId]);
      const row = result.rows[0];
      return row ? { authorUserId: row.author_user_id ?? '', postType: row.post_type } : undefined;
    });
  }

  async assignment(tenant: TenantContext, postId: string, taxonomy: string): Promise<PostTermAssignment> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id }, async (client) => {
      const post = await readEffectivePost(client, tenant, postId);
      if (!post) throw new AdminContentNotFoundError();
      return {
        taxonomy: taxonomy as PostTermAssignment['taxonomy'],
        term_ids: await assignedTermIDs(client, post.network_id, post.id, taxonomy),
      };
    });
  }

  async replaceAssignment(
    tenant: TenantContext,
    userId: string,
    postId: string,
    input: ReplacePostTermAssignmentInput,
    authorizeEffect: PostEffectAuthorization,
    signal?: AbortSignal,
  ): Promise<PostTermAssignment> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId, signal }, async (client) => {
      const effectTarget = await readEffectivePost(client, tenant, postId);
      if (!effectTarget) throw new AdminContentNotFoundError();
      await authorizeEffect(client, effectTarget);
      // The existing override identity fence also serializes source updates,
      // deletion and inherited snapshots; acquire before any Post row lock.
      await client.query('SELECT pg_advisory_xact_lock(1129270868, $1::INTEGER)', [advisoryKey(effectTarget.origin_post_id)]);
      const effectLocked = await readPostForUpdate(client, tenant, postId);
      if (!effectLocked && !effectTarget.inherited) throw new AdminContentNotFoundError();
      if (effectLocked && effectLocked.post_type !== effectTarget.post_type) throw new AdminContentConflictError();
      if (effectLocked) await authorizeEffect(client, effectLocked);
      const owner = await lockPost(client, tenant, postId);
      if (!owner) throw new AdminContentNotFoundError();
      const current = await assignedTermIDs(client, tenant.network_id, postId, input.taxonomy);
      if (!sameIDs(current, input.expected_term_ids)) throw new AdminContentConflictError();
      await replacePostTaxonomy(client, tenant, postId, owner.locale, input.taxonomy, input.expected_term_ids, input.term_ids);
      return { taxonomy: input.taxonomy, term_ids: input.term_ids };
    });
  }

}

export class PostgresAdminTermRepository implements AdminTermRepository, AdminTermMutationRepository {
  private readonly runTransaction: AdminTransactionRunner;
  constructor(runTransaction: AdminTransactionRunner = withTransaction) { this.runTransaction = runTransaction; }

  async list(tenant: TenantContext, input: AdminTermListInput, context: TransactionContext, authorize: (client: PoolClient) => Promise<void>): Promise<AdminTermPage> {
    assertTermTransaction(tenant, context);
    return this.runTransaction(context, async (client) => {
      await authorize(client);
      context.assertActive?.();
      context.signal?.throwIfAborted();
      const search = `%${escapeLike(input.search ?? '')}%`;
      const args = [tenant.network_id, input.taxonomy, input.locale, input.status ?? '', input.search ?? '', search];
      const where = `term.taxonomy=$2 AND (
          term.locale=$3
          OR (
            NOT EXISTS (
              SELECT 1
              FROM effective_terms AS translated_effective
              JOIN term AS translated ON translated.id=translated_effective.term_id
              WHERE translated.taxonomy=term.taxonomy
                AND translated.translation_group_id=term.translation_group_id
                AND translated.locale=$3
            )
            AND term.id = (
              SELECT fallback.id
              FROM effective_terms AS fallback_effective
              JOIN term AS fallback ON fallback.id=fallback_effective.term_id
              WHERE fallback.taxonomy=term.taxonomy
                AND fallback.translation_group_id=term.translation_group_id
              ORDER BY (fallback.locale=(SELECT default_locale FROM networks WHERE id=$1::BIGINT)) DESC,
                       fallback.locale, fallback.id
              LIMIT 1
            )
          )
        ) AND ($4='' OR term.status=$4)
        AND ($5='' OR term.name ILIKE $6 ESCAPE E'\\\\' OR term.slug ILIKE $6 ESCAPE E'\\\\')`;
      const count = await client.query<{ total: string }>(`
        WITH effective_terms AS MATERIALIZED (SELECT * FROM effective_network_terms($1::BIGINT))
        SELECT COUNT(*)::TEXT AS total
        FROM effective_terms AS effective
        JOIN term ON term.id=effective.term_id
        WHERE ${where}
      `, args);
      const rows = await client.query<TermRow>(`
        WITH effective_terms AS MATERIALIZED (SELECT * FROM effective_network_terms($1::BIGINT))
        SELECT ${TERM_COLUMNS}
        FROM effective_terms AS effective
        JOIN term ON term.id=effective.term_id
        WHERE ${where}
        ORDER BY term.sort_order,term.name,term.id LIMIT $7 OFFSET $8
      `, [...args, input.limit, input.offset]);
      return { items: rows.rows.map((row) => termFromRow(row, tenant, input.locale)), page: { limit: input.limit, offset: input.offset, total: parseDatabaseCount(count.rows[0]?.total) } };
    });
  }

  async get(tenant: TenantContext, termId: string, context: TransactionContext, authorize: (client: PoolClient) => Promise<void>): Promise<AdminTerm | undefined> {
    assertTermTransaction(tenant, context);
    return this.runTransaction(context, async (client) => {
      await authorize(client);
      context.assertActive?.();
      context.signal?.throwIfAborted();
      const result = await client.query<TermRow>(`
        SELECT ${TERM_COLUMNS}
        FROM effective_network_terms($1::BIGINT) AS effective
        JOIN term ON term.id=effective.term_id
        WHERE term.id=$2::BIGINT
        LIMIT 1
      `, [tenant.network_id, termId]);
      return result.rows[0] ? termFromRow(result.rows[0], tenant) : undefined;
    });
  }

  async create(tenant: TenantContext, input: TermMutationInput, context: TransactionContext, authorize: (client: PoolClient) => Promise<void>): Promise<AdminTerm> {
    assertTermTransaction(tenant, context);
    return this.runTransaction(context, async (client) => {
      await authorize(client);
      context.assertActive?.();
      context.signal?.throwIfAborted();
      const translationGroupId = await resolveTermTranslationGroup(client, tenant.network_id, input.taxonomy, input.locale, input.translation_term_id ?? null);
      const parentTermId = input.parent_term_id === null
        ? null
        : (await materializeTermIDs(client, tenant.network_id, input.taxonomy, input.locale, [input.parent_term_id], []))[0] ?? null;
      await validateParent(client, tenant.network_id, input.taxonomy, input.locale, '', parentTermId);
      let result;
      try {
        result = await executeOrm<{ id: string }>(client, transactionOrm(client).insert(termTable).values({
          networkId: tenant.network_id, parentTermId, taxonomy: input.taxonomy, locale: input.locale,
          translationGroupId, name: input.name, slug: input.slug,
          description: input.description === '' ? null : input.description, sortOrder: input.sort_order,
        }).returning({ id: sql<string>`${termTable.id}::TEXT` }));
      } catch (error) {
        throw mapDatabaseMutationError(error);
      }
      const termId = result.rows[0]?.id;
      if (!termId) throw new Error('Term insert did not return an id.');
      return readTerm(client, tenant, termId);
    });
  }

  async getForMutation(tenant: TenantContext, termId: string, context: TransactionContext, authorize: (client: PoolClient) => Promise<void>): Promise<AdminTerm | undefined> {
    assertTermTransaction(tenant, context);
    return this.runTransaction(context, async (client) => {
      await authorize(client);
      context.assertActive?.();
      context.signal?.throwIfAborted();
      const result = await client.query<TermRow>(`
        SELECT ${TERM_COLUMNS}
        FROM term
        WHERE id = $1::BIGINT AND network_id = $2::BIGINT
        LIMIT 1
      `, [termId, tenant.network_id]);
      return result.rows[0] ? termFromRow(result.rows[0], tenant) : undefined;
    });
  }

  async update(tenant: TenantContext, termId: string, input: TermUpdateMutationInput, context: TransactionContext, authorize: (client: PoolClient) => Promise<void>): Promise<AdminTerm> {
    assertTermTransaction(tenant, context);
    return this.runTransaction(context, async (client) => {
      await authorize(client);
      context.assertActive?.();
      context.signal?.throwIfAborted();
      const current = await readTermForUpdate(client, tenant, termId);
      if (!current) throw new AdminContentNotFoundError();
      if (current.revision !== input.revision) throw new AdminContentConflictError();
      const parentTermId = input.parent_term_id === null
        ? null
        : (await materializeTermIDs(client, tenant.network_id, current.taxonomy, current.locale, [input.parent_term_id], []))[0] ?? null;
      await validateParent(client, tenant.network_id, current.taxonomy, current.locale, termId, parentTermId);
      try {
        await executeOrm(client, transactionOrm(client).update(termTable).set({
          parentTermId, name: input.name, slug: input.slug,
          description: input.description === '' ? null : input.description,
          sortOrder: input.sort_order, status: input.status,
        }).where(and(eq(termTable.networkId, tenant.network_id), eq(termTable.id, termId))));
      } catch (error) {
        throw mapDatabaseMutationError(error);
      }
      return readTerm(client, tenant, termId);
    });
  }

  async delete(tenant: TenantContext, termId: string, expectedRevision: string, context: TransactionContext, authorize: (client: PoolClient) => Promise<void>): Promise<void> {
    assertTermTransaction(tenant, context);
    await this.runTransaction(context, async (client) => {
      await authorize(client);
      context.assertActive?.();
      context.signal?.throwIfAborted();
      const current = await readTermForUpdate(client, tenant, termId);
      if (!current) throw new AdminContentNotFoundError();
      if (current.revision !== expectedRevision) throw new AdminContentConflictError();
      const children = await client.query<{ count: string }>(`
        SELECT COUNT(*)::TEXT AS count FROM term
        WHERE network_id = $1::BIGINT AND parent_term_id = $2::BIGINT
      `, [tenant.network_id, termId]);
      if (Number(children.rows[0]?.count ?? 0) !== 0) throw new AdminContentInUseError();
      try {
        await executeOrm(client, transactionOrm(client).delete(termTable)
          .where(and(eq(termTable.networkId, tenant.network_id), eq(termTable.id, termId))));
      } catch (error) {
        if (databaseErrorCode(error) === '23503') throw new AdminContentInUseError();
        throw error;
      }
    });
  }
}

function postFromRow(row: PostRow, tenant?: TenantContext, requestedLocale?: string): Post {
  const value: Post = {
    id: row.id, origin_post_id: row.origin_post_id,
    ...(tenant === undefined ? {} : { inherited: row.network_id !== tenant.network_id || row.site_id !== tenant.site_id }),
    ...(requestedLocale && row.locale !== requestedLocale ? { translation_missing: true } : {}),
    network_id: row.network_id, site_id: row.site_id, parent_post_id: row.parent_post_id, menu_order: row.menu_order, template_key: row.template_key ?? 'default', post_format: row.post_format ?? 'standard',
    author_user_id: row.author_user_id ?? '', author_display_name: row.author_display_name, post_type: row.post_type,
    comment_count: parseDatabaseCount(row.comment_count),
    locale: row.locale, permalink_path: '/', translation_group_id: row.translation_group_id, translations: row.translations ?? [], title: row.title,
    slug: row.slug, body_markdown: row.body_markdown, category_term_ids: row.category_term_ids ?? [], category_terms: row.category_terms ?? [],
    tag_term_ids: row.tag_term_ids ?? [], tag_terms: row.tag_terms ?? [],
    distribution_site_ids: row.distribution_site_ids ?? [], status: row.status, visibility: row.visibility as Post['visibility'],
    created_at: row.created_at.toISOString(), updated_at: row.updated_at.toISOString(), revision: revision(row),
  };
  if (row.excerpt) value.excerpt = row.excerpt;
  if (row.published_at) value.published_at = row.published_at.toISOString();
  return value;
}

function mutationTargetFromRow(row: PostRow, tenant: TenantContext): PostMutationTarget {
  return postFromRow(row, tenant) as PostMutationTarget;
}

type EffectiveTranslationRow = Post['translations'][number] & { translation_group_id: string };

async function withEffectiveTranslations<T extends Post>(
  client: PoolClient,
  tenant: TenantContext,
  posts: readonly T[],
): Promise<T[]> {
  if (posts.length === 0) return [];
  const groupIDs = [...new Set(posts.map(({ translation_group_id: groupId }) => groupId))];
  const result = await client.query<EffectiveTranslationRow>(`
    WITH effective AS (${EFFECTIVE_ADMIN_POSTS})
    SELECT post.translation_group_id::TEXT,
           post.id::TEXT AS post_id,
           post.locale,
           post.title,
           post.status
    FROM effective
    JOIN post ON post.id=effective.post_id
    WHERE post.translation_group_id=ANY($3::BIGINT[])
    ORDER BY post.translation_group_id,post.locale,post.id
  `, [tenant.network_id, tenant.site_id, groupIDs]);
  const byGroup = new Map<string, Post['translations']>();
  for (const row of result.rows) {
    const translations = byGroup.get(row.translation_group_id) ?? [];
    translations.push({ post_id: row.post_id, locale: row.locale, title: row.title, status: row.status });
    byGroup.set(row.translation_group_id, translations);
  }
  return posts.map((post) => ({
    ...post,
    translations: (byGroup.get(post.translation_group_id) ?? [])
      .filter(({ post_id: postId }) => postId !== post.id),
  }));
}

function termFromRow(row: TermRow, tenant: TenantContext, requestedLocale?: string): AdminTerm {
  return {
    id: row.id, network_id: row.network_id, inherited: row.network_id !== tenant.network_id,
    translation_group_id: row.translation_group_id, parent_term_id: row.parent_term_id, taxonomy: row.taxonomy as AdminTerm['taxonomy'], locale: row.locale,
    ...(requestedLocale && row.locale !== requestedLocale ? { translation_missing: true } : {}),
    name: row.name, slug: row.slug, description: row.description, sort_order: row.sort_order, status: row.status as AdminTerm['status'],
    post_count: parseDatabaseCount(row.post_count), created_at: row.created_at.toISOString(), updated_at: row.updated_at.toISOString(), revision: revision(row),
  };
}

function revision(row: object): string {
  return createHash('sha256').update(JSON.stringify(row)).digest('base64url');
}

async function readPost(client: PoolClient, tenant: TenantContext, postId: string): Promise<Post> {
  const result = await client.query<PostRow>(`
    SELECT ${POST_COLUMNS}
    FROM post
    WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT
    LIMIT 1
  `, [postId, tenant.network_id, tenant.site_id]);
  const row = result.rows[0];
  if (!row) throw new AdminContentNotFoundError();
  const post = (await withEffectiveTranslations(client, tenant, [postFromRow(row, tenant)]))[0];
  if (!post) throw new AdminContentNotFoundError();
  return post;
}

async function readPostForUpdate(client: PoolClient, tenant: TenantContext, postId: string): Promise<Post | undefined> {
  const result = await client.query<PostRow>(`
    SELECT ${POST_COLUMNS}
    FROM post
    WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT
    FOR UPDATE
  `, [postId, tenant.network_id, tenant.site_id]);
  if (!result.rows[0]) return undefined;
  return (await withEffectiveTranslations(client, tenant, [postFromRow(result.rows[0], tenant)]))[0];
}

async function readEffectivePost(
  client: PoolClient,
  tenant: TenantContext,
  postId: string,
): Promise<PostMutationTarget | undefined> {
  const result = await client.query<PostRow>(`
    WITH effective AS (${EFFECTIVE_ADMIN_POSTS})
    SELECT ${POST_COLUMNS}
    FROM effective
    JOIN post ON post.id = effective.post_id
    WHERE post.id = $3::BIGINT
    LIMIT 1
  `, [tenant.network_id, tenant.site_id, postId]);
  if (!result.rows[0]) return undefined;
  return (await withEffectiveTranslations(client, tenant, [mutationTargetFromRow(result.rows[0], tenant)]))[0];
}

async function createPostOverride(
  client: PoolClient,
  tenant: TenantContext,
  userId: string,
  source: PostMutationTarget,
  input: PostUpdateMutationInput,
  blocks?: ReplaceBlocks,
): Promise<Post> {
  await client.query('SELECT pg_advisory_xact_lock(1129270868, $1::INTEGER)', [advisoryKey(source.origin_post_id)]);
  const existing = await client.query<{ id: string }>(`
    SELECT id::TEXT
    FROM post
    WHERE network_id = $1::BIGINT
      AND origin_post_id = $2::BIGINT
    FOR UPDATE
  `, [tenant.network_id, source.origin_post_id]);
  if (existing.rows[0]) throw new AdminContentConflictError();

  if (blocks) {
    const patterns = [...new Set(blocks.blocks.filter(block => block.block_type === 'core.pattern').map(block => {
      const id = block.content.pattern_id;
      if (typeof id !== 'string' || !BLOCK_RESOURCE_UUID.test(id.toLowerCase())) throw new InvalidAdminContentInputError();
      return id.toLowerCase();
    }))];
    if (patterns.length) {
      const local = await client.query(`SELECT id FROM block_pattern WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND id=ANY($3::UUID[]) FOR KEY SHARE`, [tenant.network_id, tenant.site_id, patterns]);
      if (local.rows.length !== patterns.length) throw new InheritedBlockPatternReferenceError();
    }
  } else {
    const references = await client.query(`SELECT 1 FROM page_block WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND post_id=$3::BIGINT AND block_type='core.pattern' LIMIT 1`, [source.network_id, source.site_id, source.id]);
    if (references.rows.length) throw new InheritedBlockPatternReferenceError();
  }

  await validatePostParent(client, tenant, source.post_type, input.locale, '', input.parent_post_id);

  const translationGroupId = await resolveTranslationGroup(
    client,
    tenant,
    source.id,
    source.post_type,
    input.locale,
    input.translation_post_id,
    source.translation_group_id,
  );
  let inserted;
  try {
    inserted = await client.query<{ id: string }>(`
      INSERT INTO post (
        network_id, site_id, parent_post_id, menu_order, author_user_id, post_type, locale,
        translation_group_id, title, slug, excerpt, body_markdown,
        status, visibility, published_at, origin_post_id, template_key, post_format
      ) VALUES (
        $1::BIGINT, $2::BIGINT, $3::BIGINT, $4, $5::BIGINT, $6, $7,
        $8::BIGINT, $9, $10, NULLIF($11, ''), $12,
        $13::VARCHAR, $14::VARCHAR, CASE WHEN $13::TEXT='published'
          THEN COALESCE($15::TIMESTAMPTZ, NOW()) ELSE NULL END,
        $16::BIGINT, $17, $18
      )
      RETURNING id::TEXT AS id
    `, [
      tenant.network_id, tenant.site_id, input.parent_post_id, input.menu_order, userId, source.post_type, input.locale,
      translationGroupId, input.title, input.slug, input.excerpt, input.body_markdown,
      input.status, input.visibility, input.published_at, source.origin_post_id, input.template_key ?? 'default', input.post_format ?? 'standard',
    ]);
  } catch (error) {
    throw mapDatabaseMutationError(error);
  }
  const postId = inserted.rows[0]?.id;
  if (!postId) throw new Error('Post override insert did not return an id.');

  if (!blocks) await cloneBlocks(client, source, tenant, postId);
  await replacePostTaxonomy(client, tenant, postId, input.locale, 'category', [], input.category_term_ids);
  await replacePostTaxonomy(client, tenant, postId, input.locale, 'tag', [], input.tag_term_ids);
  await replaceDistribution(client, tenant, postId, input.distribution_site_ids);
  return readPost(client, tenant, postId);
}

type CloneBlockRow = {
  client_id: string;
  parent_client_id: string | null;
  block_type: string;
  sort_order: number;
  content_json: Record<string, unknown>;
  metadata_json: unknown;
};

async function cloneBlocks(
  client: PoolClient,
  source: PostMutationTarget,
  tenant: TenantContext,
  postId: string,
): Promise<void> {
  const sourceBlocks = await client.query<CloneBlockRow>(`
    SELECT block.client_id,
           parent.client_id AS parent_client_id,
           block.block_type,
           block.sort_order,
           block.content_json,
           block.metadata_json
    FROM page_block AS block
    LEFT JOIN page_block AS parent
      ON parent.id = block.parent_block_id
     AND parent.post_id = block.post_id
    WHERE block.network_id = $1::BIGINT
      AND block.site_id = $2::BIGINT
      AND block.post_id = $3::BIGINT
    ORDER BY block.parent_block_id NULLS FIRST, block.sort_order, block.id
  `, [source.network_id, source.site_id, source.id]);
  const ids = new Map<string, string>();
  for (const block of sourceBlocks.rows) {
    const parentId = block.parent_client_id ? ids.get(block.parent_client_id) : undefined;
    if (block.parent_client_id && !parentId) throw new Error('Inherited block tree is not ordered.');
    const inserted = await client.query<{ id: string }>(`
      INSERT INTO page_block (
        network_id, site_id, post_id, client_id, parent_block_id,
        block_type, sort_order, content_json, metadata_json
      ) VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4, $5::BIGINT, $6, $7, $8::JSONB, $9::JSONB)
      RETURNING id::TEXT AS id
    `, [
      tenant.network_id, tenant.site_id, postId, block.client_id, parentId ?? null,
      block.block_type, block.sort_order, JSON.stringify(block.content_json), JSON.stringify(storedBlockMetadata(block.metadata_json)),
    ]);
    const id = inserted.rows[0]?.id;
    if (!id) throw new Error('Inherited block insert did not return an id.');
    ids.set(block.client_id, id);
  }
}

function storedPostSnapshot(snapshot: UpdatePostInput | PostUpdateMutationInput, postId: string): UpdatePostInput {
  try {
    if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) throw new TypeError();
    if (Object.hasOwn(snapshot, 'blocks')) {
      const tree = snapshot.blocks;
      if (!tree || typeof tree !== 'object' || Array.isArray(tree)) throw new TypeError();
      validateBlockTreeResponse({ ...tree, post_id: postId }, postId);
    }
    return snapshot as UpdatePostInput;
  } catch { throw new Error('Stored Page revision or autosave blocks are invalid; repair the affected snapshot or discard the invalid autosave.'); }
}

function advisoryKey(id: string): number {
  return Number(BigInt(id) % BigInt(2_147_483_647));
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
      WITH effective AS (${EFFECTIVE_ADMIN_POSTS})
      SELECT post.translation_group_id::TEXT AS translation_group_id, post.post_type, post.locale
      FROM effective JOIN post ON post.id=effective.post_id
      WHERE post.id = $3::BIGINT
      LIMIT 1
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
    return currentGroupId;
  }
  const sequence = await client.query<{ id: string }>(`SELECT nextval('post_translation_group_id_seq')::TEXT AS id`);
  const id = sequence.rows[0]?.id;
  if (!id) throw new Error('Translation group sequence did not return an id.');
  return id;
}

async function resolveTranslatedParentPostID(
  client: PoolClient,
  tenant: TenantContext,
  postType: string,
  locale: string,
  parentPostId: string | null,
): Promise<string | null> {
  if (parentPostId === null) return null;
  const parent = await client.query<{ id: string; post_type: string; locale: string; translation_group_id: string }>(`
    WITH effective AS (${EFFECTIVE_ADMIN_POSTS})
    SELECT post.id::TEXT, post.post_type, post.locale, post.translation_group_id::TEXT
    FROM effective JOIN post ON post.id=effective.post_id
    WHERE post.id=$3::BIGINT
    LIMIT 1
  `, [tenant.network_id, tenant.site_id, parentPostId]);
  const source = parent.rows[0];
  if (!source || source.post_type !== postType) throw new InvalidAdminContentInputError();
  if (source.locale === locale) return source.id;
  const translation = await client.query<{ id: string }>(`
    WITH effective AS (${EFFECTIVE_ADMIN_POSTS})
    SELECT post.id::TEXT
    FROM effective JOIN post ON post.id=effective.post_id
    WHERE post.post_type=$3
      AND post.translation_group_id=$4::BIGINT
      AND post.locale=$5
    ORDER BY post.network_id=$1::BIGINT DESC, post.id DESC
    LIMIT 1
  `, [tenant.network_id, tenant.site_id, postType, source.translation_group_id, locale]);
  const translatedParentId = translation.rows[0]?.id;
  if (!translatedParentId) throw new InvalidAdminContentInputError();
  return translatedParentId;
}

async function resolveTermTranslationGroup(
  client: PoolClient,
  networkId: string,
  taxonomy: string,
  locale: string,
  translationTermId: string | null,
): Promise<string> {
  if (translationTermId !== null) {
    const target = await client.query<{ translation_group_id: string; taxonomy: string; locale: string }>(`
      SELECT term.translation_group_id::TEXT, term.taxonomy, term.locale
      FROM effective_network_terms($1::BIGINT) AS effective
      JOIN term ON term.id=effective.term_id
      WHERE term.id=$2::BIGINT
      LIMIT 1
    `, [networkId, translationTermId]);
    const row = target.rows[0];
    if (!row || row.taxonomy !== taxonomy || row.locale === locale) throw new InvalidAdminContentInputError();
    const duplicate = await client.query<{ exists: boolean }>(`
      SELECT EXISTS (
        SELECT 1 FROM term
        WHERE network_id=$1::BIGINT AND taxonomy=$2 AND translation_group_id=$3::BIGINT AND locale=$4
      ) AS exists
    `, [networkId, taxonomy, row.translation_group_id, locale]);
    if (duplicate.rows[0]?.exists) throw new AdminContentConflictError();
    return row.translation_group_id;
  }
  const sequence = await client.query<{ id: string }>(`SELECT nextval('term_translation_group_id_seq')::TEXT AS id`);
  const id = sequence.rows[0]?.id;
  if (!id) throw new Error('Term translation group sequence did not return an id.');
  return id;
}

async function replacePostTaxonomy(
  client: PoolClient,
  tenant: TenantContext,
  postId: string,
  locale: string,
  taxonomy: string,
  expectedTermIDs: readonly string[],
  termIDs: readonly string[],
): Promise<void> {
  const localTermIDs = await materializeTermIDs(client, tenant.network_id, taxonomy, locale, termIDs, expectedTermIDs);
  await client.query(`
    DELETE FROM term_relationship
    USING term
    WHERE term_relationship.network_id = $1::BIGINT
      AND term_relationship.post_id = $2::BIGINT
      AND term.id = term_relationship.term_id
      AND term.network_id = term_relationship.network_id
      AND term.taxonomy = $3
  `, [tenant.network_id, postId, taxonomy]);
  if (localTermIDs.length > 0) {
    await client.query(`
      INSERT INTO term_relationship (network_id, term_id, post_id, sort_order)
      SELECT $1::BIGINT, term_id, $2::BIGINT, ordinal - 1
      FROM unnest($3::BIGINT[]) WITH ORDINALITY AS values(term_id, ordinal)
    `, [tenant.network_id, postId, localTermIDs]);
  }
}

type MaterializedTermRow = {
  id: string;
  network_id: string;
  parent_term_id: string | null;
  origin_term_id: string;
  translation_group_id: string;
  taxonomy: string;
  locale: string;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  status: 'active' | 'inactive';
  requested: boolean;
};

async function materializeTermIDs(
  client: PoolClient,
  networkId: string,
  taxonomy: string,
  locale: string,
  termIDs: readonly string[],
  expectedTermIDs: readonly string[],
): Promise<string[]> {
  if (termIDs.length === 0) return [];
  const uniqueTermIDs = [...new Set(termIDs)];
  if (uniqueTermIDs.length !== termIDs.length) throw new InvalidAdminContentInputError();

  const source = await client.query<MaterializedTermRow>(`
    WITH RECURSIVE requested AS (
      SELECT term.id, term.network_id, term.parent_term_id, term.origin_term_id,
             term.translation_group_id, term.taxonomy, term.locale, term.name, term.slug, term.description,
             term.sort_order, term.status, TRUE AS requested
      FROM effective_network_terms($1::BIGINT) AS effective
      JOIN term ON term.id = effective.term_id
      WHERE term.id = ANY($3::BIGINT[])
        AND term.taxonomy = $2
        AND (term.locale = $5 OR term.locale = (SELECT default_locale FROM networks WHERE id=$1::BIGINT))
        AND (term.status = 'active' OR term.id = ANY($4::BIGINT[]))
    ), lineage AS (
      SELECT requested.* FROM requested
      UNION
      SELECT parent.id, parent.network_id, parent.parent_term_id, parent.origin_term_id,
             parent.translation_group_id, parent.taxonomy, parent.locale, parent.name, parent.slug, parent.description,
             parent.sort_order, parent.status, FALSE AS requested
      FROM lineage AS child
      JOIN term AS parent
        ON parent.network_id = child.network_id
       AND parent.id = child.parent_term_id
    )
    SELECT DISTINCT ON (lineage.id)
           lineage.id::TEXT, lineage.network_id::TEXT,
           lineage.parent_term_id::TEXT, lineage.origin_term_id::TEXT,
           lineage.translation_group_id::TEXT,
           lineage.taxonomy, lineage.locale, lineage.name, lineage.slug, lineage.description,
           lineage.sort_order, lineage.status, lineage.requested
    FROM lineage
    ORDER BY lineage.id, lineage.requested DESC
  `, [networkId, taxonomy, uniqueTermIDs, expectedTermIDs, locale]);
  const requestedRows = source.rows.filter(({ requested }) => requested);
  if (requestedRows.length !== uniqueTermIDs.length) throw new InvalidAdminContentInputError();

  const origins = [...new Set(source.rows.map(({ origin_term_id: originTermId }) => originTermId))]
    .sort((left, right) => advisoryKey(left) - advisoryKey(right)
      || (BigInt(left) < BigInt(right) ? -1 : BigInt(left) > BigInt(right) ? 1 : 0));
  const translationGroups = [...new Set(source.rows.map(({ translation_group_id: groupId }) => groupId))];
  for (const originTermId of origins) {
    await client.query('SELECT pg_advisory_xact_lock(1129270869, $1::INTEGER)', [advisoryKey(originTermId)]);
  }

  const existing = await client.query<{ id: string; origin_term_id: string; translation_group_id: string; locale: string }>(`
    SELECT id::TEXT, origin_term_id::TEXT, translation_group_id::TEXT, locale
    FROM term
    WHERE network_id = $1::BIGINT
      AND (origin_term_id = ANY($2::BIGINT[]) OR translation_group_id = ANY($3::BIGINT[]))
    FOR UPDATE
  `, [networkId, origins, translationGroups]);
  const localByOrigin = new Map(existing.rows.map((row) => [row.origin_term_id, row.id]));
  const localByTranslation = new Map(existing.rows.map((row) => [`${row.translation_group_id}:${row.locale}`, row.id]));
  const sourceById = new Map(source.rows.map((row) => [row.id, row]));
  const materializing = new Set<string>();

  const ensureLocal: (row: MaterializedTermRow) => Promise<string> = async (row) => {
    const current = localByTranslation.get(`${row.translation_group_id}:${locale}`);
    if (current) return current;
    if (row.network_id === networkId && row.locale === locale) {
      localByTranslation.set(`${row.translation_group_id}:${locale}`, row.id);
      return row.id;
    }
    try {
      if (materializing.has(row.id)) throw new Error('Inherited term lineage contains a cycle.');
      materializing.add(row.id);
      const parentId = row.parent_term_id === null
        ? null
        : await ensureLocalTermParent(row.parent_term_id, sourceById, ensureLocal);
      let inserted;
      try {
        inserted = await client.query<{ id: string }>(`
          INSERT INTO term (
            network_id, parent_term_id, origin_term_id, translation_group_id, taxonomy, locale,
            name, slug, description, sort_order, status
          ) VALUES (
            $1::BIGINT, $2::BIGINT, NULLIF($3, '')::BIGINT, $4::BIGINT, $5, $6,
            $7, $8, $9, $10, $11
          )
          RETURNING id::TEXT
        `, [
          networkId, parentId, row.network_id === networkId || row.locale !== locale ? '' : row.origin_term_id, row.translation_group_id,
          row.taxonomy, locale, row.name, row.slug, row.description, row.sort_order, row.status,
        ]);
      } catch (error) {
        throw mapDatabaseMutationError(error);
      }
      const id = inserted.rows[0]?.id;
      if (!id) throw new Error('Inherited term materialization did not return an id.');
      localByOrigin.set(row.origin_term_id, id);
      localByTranslation.set(`${row.translation_group_id}:${locale}`, id);
      return id;
    } finally {
      materializing.delete(row.id);
    }
  };

  const result: string[] = [];
  for (const termId of termIDs) {
    const row = sourceById.get(termId);
    if (!row?.requested) throw new InvalidAdminContentInputError();
    result.push(await ensureLocal(row));
  }
  if (new Set(result).size !== result.length) throw new InvalidAdminContentInputError();
  return result;
}

async function ensureLocalTermParent(
  parentTermId: string,
  sourceById: ReadonlyMap<string, MaterializedTermRow>,
  ensureLocal: (row: MaterializedTermRow) => Promise<string>,
): Promise<string> {
  const parent = sourceById.get(parentTermId);
  if (!parent) throw new Error('Inherited term parent is outside its materialization lineage.');
  return ensureLocal(parent);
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
        AND status IN ('public','private')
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
): Promise<{ authorUserId: string; postType: string; locale: string } | undefined> {
  const result = await client.query<{ author_user_id: string | null; post_type: string; locale: string }>(`
    SELECT author_user_id::TEXT AS author_user_id, post_type, locale
    FROM post
    WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT
    FOR UPDATE
  `, [tenant.network_id, tenant.site_id, postId]);
  const row = result.rows[0];
  return row ? { authorUserId: row.author_user_id ?? '', postType: row.post_type, locale: row.locale } : undefined;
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

function postUpdateSnapshot(post: Post): UpdatePostInput {
  return {
    revision: post.revision,
    locale: post.locale,
    parent_post_id: post.parent_post_id,
    menu_order: post.menu_order,
    template_key: post.template_key ?? 'default',
    post_format: post.post_format ?? 'standard',
    translation_post_id: null,
    title: post.title,
    slug: post.slug,
    excerpt: post.excerpt ?? undefined,
    body_markdown: post.body_markdown,
    status: post.status as UpdatePostInput['status'],
    visibility: post.visibility,
    published_at: post.published_at ?? null,
    expected_category_term_ids: post.category_term_ids,
    expected_tag_term_ids: post.tag_term_ids,
    category_term_ids: post.category_term_ids,
    tag_term_ids: post.tag_term_ids,
    distribution_site_ids: post.distribution_site_ids,
  };
}

function samePostUpdate(current: Post, input: PostUpdateMutationInput): boolean {
  const translationGroupUnchanged = input.translation_post_id === null
    ? true
    : current.translations.some((translation) => translation.post_id === input.translation_post_id);
  const publishedAtUnchanged = input.status !== 'published'
    || input.published_at === null && current.published_at !== undefined
    || input.published_at !== null && current.published_at !== undefined
      && input.published_at === current.published_at;
  return current.parent_post_id === input.parent_post_id
    && current.menu_order === input.menu_order
    && current.template_key === (input.template_key ?? 'default')
    && current.post_format === (input.post_format ?? 'standard')
    && current.locale === input.locale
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

async function validatePostParent(
  client: PoolClient,
  tenant: TenantContext,
  postType: string,
  locale: string,
  postId: string,
  parentPostId: string | null,
): Promise<void> {
  if (parentPostId === null) return;
  if (postId !== '' && parentPostId === postId) throw new InvalidAdminContentInputError();
  await client.query('SELECT pg_advisory_xact_lock(1347376212, $1::INTEGER)', [advisoryKey(tenant.site_id)]);
  const parent = await client.query<{ post_type: string; locale: string }>(`
    SELECT post_type, locale
    FROM post
    WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND id=$3::BIGINT
    FOR SHARE
  `, [tenant.network_id, tenant.site_id, parentPostId]);
  if (!parent.rows[0]
    || parent.rows[0].post_type !== postType
    || parent.rows[0].locale !== locale) {
    throw new InvalidAdminContentInputError();
  }
  if (postId === '') return;
  const cycle = await client.query<{ exists: boolean }>(`
    WITH RECURSIVE descendants AS (
      SELECT id
      FROM post
      WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND parent_post_id=$3::BIGINT
      UNION ALL
      SELECT child.id
      FROM post AS child
      JOIN descendants AS parent ON child.parent_post_id=parent.id
      WHERE child.network_id=$1::BIGINT AND child.site_id=$2::BIGINT
    )
    SELECT EXISTS(SELECT 1 FROM descendants WHERE id=$4::BIGINT) AS exists
  `, [tenant.network_id, tenant.site_id, postId, parentPostId]);
  if (cycle.rows[0]?.exists) throw new InvalidAdminContentInputError();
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
  return termFromRow(row, tenant);
}

async function readTermForUpdate(client: PoolClient, tenant: TenantContext, termId: string): Promise<AdminTerm | undefined> {
  const result = await client.query<TermRow>(`
    SELECT ${TERM_COLUMNS}
    FROM term
    WHERE network_id = $1::BIGINT AND id = $2::BIGINT
    FOR UPDATE
  `, [tenant.network_id, termId]);
  return result.rows[0] ? termFromRow(result.rows[0], tenant) : undefined;
}

async function validateParent(
  client: PoolClient,
  networkId: string,
  taxonomy: string,
  locale: string,
  termId: string,
  parentTermId: string | null,
): Promise<void> {
  if (parentTermId === null) return;
  if (termId !== '' && parentTermId === termId) throw new InvalidAdminContentInputError();
  const parent = await client.query<{ taxonomy: string; locale: string }>(`
    SELECT taxonomy, locale FROM term WHERE network_id = $1::BIGINT AND id = $2::BIGINT
  `, [networkId, parentTermId]);
  if (!parent.rows[0] || parent.rows[0].taxonomy !== taxonomy || parent.rows[0].locale !== locale) {
    throw new InvalidAdminContentInputError();
  }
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
  if (['23503', '23505', '23514'].includes(databaseErrorCode(error) ?? '')) {
    return new AdminContentConflictError();
  }
  return error;
}

function databaseErrorCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String(error.code)
    : undefined;
}

function assertTermTransaction(tenant: TenantContext, context: TransactionContext): void {
  assertTransactionContext(context);
  if (context.networkId !== tenant.network_id || context.siteId !== tenant.site_id || !context.userId) throw new Error('Taxonomy requester scope is invalid.');
  context.assertActive?.();
  context.signal?.throwIfAborted();
}
