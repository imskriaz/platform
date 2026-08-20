import { createHash } from 'node:crypto';
import type { AdminTerm, Post, PostEditorOptions } from '@alumnicommons/api-client';
import { withTransaction } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type {
  AdminPostAccess,
  AdminPostListInput,
  AdminPostPage,
  AdminPostRepository,
  AdminTermListInput,
  AdminTermPage,
  AdminTermRepository,
  AdminTransactionRunner,
  EditorOptionsInput,
} from './types.ts';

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

export class PostgresAdminPostRepository implements AdminPostRepository {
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

}

export class PostgresAdminTermRepository implements AdminTermRepository {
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
