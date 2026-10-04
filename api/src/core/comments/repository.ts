import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import { parseDatabaseCount } from '../pagination.ts';
import { escapeLike } from '../sql.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import {
  CommentConflictError,
  CommentForbiddenError,
  CommentInUseError,
  CommentNotFoundError,
  InvalidCommentInputError,
} from './errors.ts';
import type {
  AdminComment,
  AdminCommentListInput,
  AdminCommentPage,
  Comment,
  CommentActor,
  CommentMeta,
  CommentMetaValue,
  CommentPage,
  CommentReaction,
  CommentRepositoryContract,
  CommentTransactionRunner,
  CommentUpdatesInput,
  EditCommentInput,
  ModerateCommentInput,
  PublicCommentListInput,
  SubmitCommentInput,
  SubscriptionInput,
} from './types.ts';
import { encodeCommentUpdateCursor } from './validation.ts';

type CommentRow = {
  id: string;
  post_id: string;
  post_type: string;
  parent_comment_id: string | null;
  author_user_id: string;
  author_display_name: string;
  attachment_asset_id: string | null;
  body_markdown: string;
  status: string;
  status_before_trash: string | null;
  moderated_by_user_id: string | null;
  moderated_at: Date | null;
  edited_by_user_id: string | null;
  edited_at: Date | null;
  created_at: Date;
  updated_at: Date;
  reaction_counts: Record<string, number> | null;
  viewer_reaction: string | null;
  reply_count: string;
  meta: RawMeta[] | null;
};

type RawMeta = {
  key: string;
  kind: CommentMetaValue['kind'];
  value_text: string | null;
  value_integer: number | null;
  value_decimal: string | null;
  value_boolean: boolean | null;
  value_timestamp: string | null;
  value_json: unknown;
};

const COMMENT_COLUMNS = (viewerParameter: string) => `
  comment.id::TEXT AS id,
  comment.post_id::TEXT AS post_id,
  post.post_type,
  comment.parent_comment_id::TEXT AS parent_comment_id,
  comment.author_user_id::TEXT AS author_user_id,
  account.display_name AS author_display_name,
  comment.attachment_asset_id::TEXT AS attachment_asset_id,
  comment.body_markdown,
  comment.status,
  comment.status_before_trash,
  comment.moderated_by_user_id::TEXT AS moderated_by_user_id,
  comment.moderated_at,
  comment.edited_by_user_id::TEXT AS edited_by_user_id,
  comment.edited_at,
  comment.created_at,
  comment.updated_at,
  COALESCE((
    SELECT jsonb_object_agg(summary.reaction_key, summary.reaction_count)
    FROM (
      SELECT reaction.reaction_key, COUNT(*)::INTEGER AS reaction_count
      FROM comment_reaction AS reaction
      WHERE reaction.comment_id = comment.id
      GROUP BY reaction.reaction_key
    ) AS summary
  ), '{}'::JSONB) AS reaction_counts,
  (SELECT viewer.reaction_key FROM comment_reaction AS viewer
   WHERE viewer.comment_id = comment.id AND viewer.user_id = NULLIF(${viewerParameter}, '')::BIGINT) AS viewer_reaction,
  (SELECT COUNT(*)::TEXT FROM comment AS reply
   WHERE reply.parent_comment_id = comment.id AND reply.status = 'approved') AS reply_count,
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'key', meta.meta_key, 'kind', meta.value_kind,
      'value_text', meta.value_text, 'value_integer', meta.value_integer,
      'value_decimal', meta.value_decimal, 'value_boolean', meta.value_boolean,
      'value_timestamp', meta.value_timestamp, 'value_json', meta.value_json
    ) ORDER BY meta.meta_key)
    FROM comment_meta AS meta WHERE meta.comment_id = comment.id
  ), '[]'::JSONB) AS meta`;

export class PostgreSQLCommentRepository implements CommentRepositoryContract {
  readonly #runTransaction: CommentTransactionRunner;

  constructor(runTransaction: CommentTransactionRunner = withTransaction) {
    this.#runTransaction = runTransaction;
  }

  async postType(tenant: TenantContext, postId: string, viewer?: CommentActor): Promise<string | undefined> {
    return this.#runTransaction(publicContext(tenant, viewer), async (client) => {
      const result = await client.query<{ post_type: string }>(`SELECT post_type FROM post
        WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT
          AND status='published' AND visibility='public' LIMIT 1`, [postId, tenant.network_id, tenant.site_id]);
      return result.rows[0]?.post_type;
    });
  }

  async listApproved(
    tenant: TenantContext,
    postId: string,
    viewer: CommentActor | undefined,
    input: PublicCommentListInput,
  ): Promise<CommentPage> {
    return this.#runTransaction(publicContext(tenant, viewer), async (client) => {
      await requirePublishedPost(client, tenant, postId);
      const values = [tenant.network_id, tenant.site_id, postId, input.parentCommentId, input.afterId ?? '0', viewer?.userId ?? ''];
      const count = await client.query<{ total: string }>(`
        SELECT COUNT(*)::TEXT AS total
        FROM comment
        WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND post_id = $3::BIGINT
          AND parent_comment_id IS NOT DISTINCT FROM $4::BIGINT AND status = 'approved'`, values.slice(0, 4));
      const result = await client.query<CommentRow>(`
        SELECT ${COMMENT_COLUMNS('$6')}
        FROM comment
        JOIN users AS account ON account.id = comment.author_user_id
        JOIN post ON post.id = comment.post_id
        WHERE comment.network_id = $1::BIGINT AND comment.site_id = $2::BIGINT AND comment.post_id = $3::BIGINT
          AND comment.parent_comment_id IS NOT DISTINCT FROM $4::BIGINT
          AND comment.status = 'approved' AND comment.id > $5::BIGINT
        ORDER BY comment.id
        LIMIT $7`, [...values, input.limit]);
      const items = result.rows.map(publicCommentFromRow);
      return {
        items,
        page: {
          limit: input.limit,
          total: parseDatabaseCount(count.rows[0]?.total),
          ...(items.length === input.limit ? { next_cursor: items.at(-1)?.id } : {}),
        },
      };
    });
  }

  async listApprovedUpdates(
    tenant: TenantContext,
    postId: string,
    viewer: CommentActor | undefined,
    input: CommentUpdatesInput,
  ): Promise<CommentPage> {
    return this.#runTransaction(publicContext(tenant, viewer), async (client) => {
      await requirePublishedPost(client, tenant, postId);
      const cursorTime = input.cursor?.updatedAt ?? input.updatedSince;
      const cursorId = input.cursor?.id ?? '0';
      const result = await client.query<CommentRow>(`
        SELECT ${COMMENT_COLUMNS('$6')}
        FROM comment
        JOIN users AS account ON account.id = comment.author_user_id
        JOIN post ON post.id = comment.post_id
        WHERE comment.network_id = $1::BIGINT AND comment.site_id = $2::BIGINT AND comment.post_id = $3::BIGINT
          AND comment.status = 'approved' AND comment.updated_at >= $4::TIMESTAMPTZ
          AND (comment.updated_at, comment.id) > ($5::TIMESTAMPTZ, $7::BIGINT)
        ORDER BY comment.updated_at, comment.id
        LIMIT $8`, [tenant.network_id, tenant.site_id, postId, input.updatedSince, cursorTime, viewer?.userId ?? '', cursorId, input.limit]);
      const items = result.rows.map(publicCommentFromRow);
      const last = result.rows.at(-1);
      return {
        items,
        page: {
          limit: input.limit,
          total: items.length,
          ...(last && items.length === input.limit
            ? { next_cursor: encodeCommentUpdateCursor(last.updated_at, last.id) }
            : {}),
        },
      };
    });
  }

  async submit(tenant: TenantContext, actor: CommentActor, postId: string, input: SubmitCommentInput): Promise<AdminComment> {
    return this.#runTransaction(actor.transactionContext, async (client) => {
      await requirePublishedPost(client, tenant, postId);
      if (input.parentCommentId !== null) await requireApprovedParent(client, tenant, postId, input.parentCommentId);
      if (input.attachmentAssetId !== null) await requireAttachment(client, tenant, actor.userId, input.attachmentAssetId);
      const hash = createHash('sha256').update(input.idempotencyKey).digest('hex');
      const result = await client.query<{ id: string }>(`
        INSERT INTO comment (
          network_id, site_id, post_id, parent_comment_id, author_user_id,
          attachment_asset_id, body_markdown, idempotency_key_hash
        ) VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4::BIGINT, $5::BIGINT, $6::BIGINT, $7, $8)
        ON CONFLICT (network_id, site_id, post_id, author_user_id, idempotency_key_hash)
        DO UPDATE SET idempotency_key_hash = EXCLUDED.idempotency_key_hash
        WHERE comment.parent_comment_id IS NOT DISTINCT FROM EXCLUDED.parent_comment_id
          AND comment.attachment_asset_id IS NOT DISTINCT FROM EXCLUDED.attachment_asset_id
          AND comment.body_markdown = EXCLUDED.body_markdown
        RETURNING id::TEXT`, [tenant.network_id, tenant.site_id, postId, input.parentCommentId, actor.userId,
        input.attachmentAssetId, input.bodyMarkdown, hash]);
      const id = result.rows[0]?.id;
      if (!id) throw new CommentConflictError('The idempotency key was already used for another comment payload.');
      return requiredComment(client, tenant, id, actor.userId);
    });
  }

  async get(tenant: TenantContext, actor: CommentActor, commentId: string): Promise<AdminComment | undefined> {
    return this.#runTransaction(actor.transactionContext, (client) => readComment(client, tenant, commentId, actor.userId));
  }

  async adminList(
    tenant: TenantContext,
    actor: CommentActor,
    input: AdminCommentListInput,
    supportedPostTypes: readonly string[],
  ): Promise<AdminCommentPage> {
    return this.#runTransaction(actor.transactionContext, async (client) => {
      const search = `%${escapeLike(input.search ?? '')}%`;
      const values = [tenant.network_id, tenant.site_id, input.postId ?? '', input.status ?? '', input.search ?? '', search, supportedPostTypes, actor.userId];
      const where = `comment.network_id = $1::BIGINT AND comment.site_id = $2::BIGINT
        AND ($3 = '' OR comment.post_id = $3::BIGINT)
        AND (($4 = '' AND comment.status IN ('pending', 'approved')) OR comment.status = $4)
        AND post.post_type = ANY($7::VARCHAR[])
        AND ($5 = '' OR comment.body_markdown ILIKE $6 ESCAPE E'\\\\' OR account.display_name ILIKE $6 ESCAPE E'\\\\')`;
      const count = await client.query<{ total: string }>(`
        SELECT COUNT(*)::TEXT AS total FROM comment
        JOIN users AS account ON account.id = comment.author_user_id
        JOIN post ON post.id = comment.post_id WHERE ${where}`, values.slice(0, 7));
      const result = await client.query<CommentRow>(`
        SELECT ${COMMENT_COLUMNS('$8')}
        FROM comment JOIN users AS account ON account.id = comment.author_user_id
        JOIN post ON post.id = comment.post_id
        WHERE ${where}
        ORDER BY comment.updated_at DESC, comment.id DESC LIMIT $9 OFFSET $10`, [...values, input.limit, input.offset]);
      return {
        items: result.rows.map(adminCommentFromRow),
        page: { limit: input.limit, offset: input.offset, total: parseDatabaseCount(count.rows[0]?.total) },
      };
    });
  }

  async edit(
    tenant: TenantContext,
    actor: CommentActor,
    commentId: string,
    input: EditCommentInput,
    mode: 'owner' | 'admin',
  ): Promise<AdminComment> {
    return this.#runTransaction(actor.transactionContext, async (client) => {
      const current = await lockedComment(client, tenant, commentId, actor.userId);
      if (!current) throw new CommentNotFoundError();
      if (current.revision !== input.revision) throw new CommentConflictError();
      if (mode === 'owner' && (
        current.author_user_id !== actor.userId
        || !['pending', 'approved'].includes(current.status)
        || Date.now() - Date.parse(current.created_at) > 15 * 60_000
      )) throw new CommentForbiddenError();
      if (input.attachmentAssetId !== null) await requireAttachment(client, tenant, actor.userId, input.attachmentAssetId, mode === 'admin');
      const update = await client.query(`
        UPDATE comment SET body_markdown = $4, attachment_asset_id = $5::BIGINT,
          edited_by_user_id = $6::BIGINT, edited_at = NOW()
        WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT
          AND ($7 = 'admin' OR (author_user_id = $6::BIGINT AND created_at >= NOW() - INTERVAL '15 minutes'))
        RETURNING id`, [tenant.network_id, tenant.site_id, commentId, input.bodyMarkdown,
        input.attachmentAssetId, actor.userId, mode]);
      if (!update.rows[0]) throw new CommentForbiddenError();
      return requiredComment(client, tenant, commentId, actor.userId);
    });
  }

  async moderate(
    tenant: TenantContext,
    actor: CommentActor,
    commentId: string,
    input: ModerateCommentInput,
  ): Promise<AdminComment> {
    return this.#runTransaction(actor.transactionContext, async (client) => {
      const current = await lockedComment(client, tenant, commentId, actor.userId);
      if (!current) throw new CommentNotFoundError();
      if (current.revision !== input.revision) throw new CommentConflictError();
      const statusBeforeTrash = input.status === 'trash'
        ? (current.status === 'trash' ? current.status_before_trash : current.status)
        : null;
      await client.query(`
        UPDATE comment SET status = $4,
          status_before_trash = $5,
          moderated_by_user_id = CASE WHEN $4 = 'pending' THEN NULL ELSE $6::BIGINT END,
          moderated_at = CASE WHEN $4 = 'pending' THEN NULL ELSE NOW() END
        WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT`,
      [tenant.network_id, tenant.site_id, commentId, input.status, statusBeforeTrash, actor.userId]);
      return requiredComment(client, tenant, commentId, actor.userId);
    });
  }

  async delete(tenant: TenantContext, actor: CommentActor, commentId: string, revision: string): Promise<void> {
    await this.#runTransaction(actor.transactionContext, async (client) => {
      const current = await lockedComment(client, tenant, commentId, actor.userId);
      if (!current) throw new CommentNotFoundError();
      if (current.revision !== revision) throw new CommentConflictError();
      if (current.status !== 'trash') throw new CommentForbiddenError();
      // Match the scope enforced by the parent foreign key, even for privileged callers.
      const child = await client.query(`SELECT 1 FROM comment
        WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT
          AND parent_comment_id = $3::BIGINT LIMIT 1`,
      [tenant.network_id, tenant.site_id, commentId]);
      if (child.rows[0]) throw new CommentInUseError('A comment with replies cannot be permanently deleted.');
      await client.query(`DELETE FROM comment WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT`,
        [tenant.network_id, tenant.site_id, commentId]);
    });
  }

  async setReaction(
    tenant: TenantContext,
    actor: CommentActor,
    commentId: string,
    reaction: CommentReaction | null,
  ): Promise<Comment> {
    return this.#runTransaction(actor.transactionContext, async (client) => {
      const target = await client.query(`SELECT 1 FROM comment
        WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND id=$3::BIGINT AND status='approved'`,
      [tenant.network_id, tenant.site_id, commentId]);
      if (!target.rows[0]) throw new CommentNotFoundError();
      if (reaction === null) {
        await client.query(`DELETE FROM comment_reaction
          WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT
            AND comment_id=$3::BIGINT AND user_id=$4::BIGINT`,
        [tenant.network_id, tenant.site_id, commentId, actor.userId]);
      } else {
        await client.query(`INSERT INTO comment_reaction (network_id,site_id,comment_id,user_id,reaction_key)
          VALUES ($1::BIGINT,$2::BIGINT,$3::BIGINT,$4::BIGINT,$5)
          ON CONFLICT (comment_id,user_id) DO UPDATE SET reaction_key=EXCLUDED.reaction_key`,
        [tenant.network_id, tenant.site_id, commentId, actor.userId, reaction]);
      }
      const value = await readComment(client, tenant, commentId, actor.userId);
      if (!value || value.status !== 'approved') throw new CommentNotFoundError();
      return publicComment(value);
    });
  }

  async setSubscription(
    tenant: TenantContext,
    actor: CommentActor,
    postId: string,
    input: SubscriptionInput,
  ): Promise<{ subscribed: boolean }> {
    return this.#runTransaction(actor.transactionContext, async (client) => {
      await requirePublishedPost(client, tenant, postId);
      if (input.commentId !== null) await requireApprovedParent(client, tenant, postId, input.commentId);
      await client.query(`
        INSERT INTO comment_subscription (network_id,site_id,post_id,comment_id,user_id,status,unsubscribed_at)
        VALUES ($1::BIGINT,$2::BIGINT,$3::BIGINT,$4::BIGINT,$5::BIGINT,$6,
          CASE WHEN $6='active' THEN NULL ELSE NOW() END)
        ON CONFLICT (network_id,site_id,post_id,comment_id,user_id) DO UPDATE
          SET status=EXCLUDED.status, subscribed_at=CASE WHEN EXCLUDED.status='active' THEN NOW() ELSE comment_subscription.subscribed_at END,
              unsubscribed_at=EXCLUDED.unsubscribed_at`,
      [tenant.network_id, tenant.site_id, postId, input.commentId, actor.userId, input.subscribed ? 'active' : 'unsubscribed']);
      return { subscribed: input.subscribed };
    });
  }

  async subscriberUserIds(
    tenant: TenantContext,
    actor: CommentActor,
    comment: Pick<Comment, 'id' | 'post_id' | 'parent_comment_id' | 'author_user_id'>,
  ): Promise<string[]> {
    return this.#runTransaction(actor.transactionContext, async (client) => {
      const result = await client.query<{ user_id: string }>(`
        SELECT DISTINCT subscription.user_id::TEXT AS user_id
        FROM comment_subscription AS subscription
        WHERE subscription.network_id=$1::BIGINT AND subscription.site_id=$2::BIGINT
          AND subscription.post_id=$3::BIGINT AND subscription.status='active'
          AND (subscription.comment_id IS NULL OR subscription.comment_id=$4::BIGINT)
          AND subscription.user_id<>$5::BIGINT
        ORDER BY user_id::BIGINT LIMIT 101`, [tenant.network_id, tenant.site_id, comment.post_id,
        comment.parent_comment_id, comment.author_user_id]);
      if (result.rows.length > 100) throw new CommentInUseError('A comment notification fan-out exceeds the synchronous bound.');
      return result.rows.map(({ user_id: userId }) => userId);
    });
  }

  async setMeta(tenant: TenantContext, actor: CommentActor, commentId: string, meta: CommentMeta): Promise<AdminComment> {
    return this.#runTransaction(actor.transactionContext, async (client) => {
      if (!await commentExists(client, tenant, commentId)) throw new CommentNotFoundError();
      const columns = metaColumns(meta.value);
      await client.query(`
        INSERT INTO comment_meta (network_id,site_id,comment_id,meta_key,value_kind,value_text,value_integer,
          value_decimal,value_boolean,value_timestamp,value_json)
        VALUES ($1::BIGINT,$2::BIGINT,$3::BIGINT,$4,$5,$6,$7::BIGINT,$8::NUMERIC,$9::BOOLEAN,$10::TIMESTAMPTZ,$11::JSONB)
        ON CONFLICT (comment_id,meta_key) DO UPDATE SET value_kind=EXCLUDED.value_kind,value_text=EXCLUDED.value_text,
          value_integer=EXCLUDED.value_integer,value_decimal=EXCLUDED.value_decimal,value_boolean=EXCLUDED.value_boolean,
          value_timestamp=EXCLUDED.value_timestamp,value_json=EXCLUDED.value_json`,
      [tenant.network_id, tenant.site_id, commentId, meta.key, meta.value.kind, ...columns]);
      return requiredComment(client, tenant, commentId, actor.userId);
    });
  }

  async deleteMeta(tenant: TenantContext, actor: CommentActor, commentId: string, key: string): Promise<AdminComment> {
    return this.#runTransaction(actor.transactionContext, async (client) => {
      if (!await commentExists(client, tenant, commentId)) throw new CommentNotFoundError();
      await client.query(`DELETE FROM comment_meta WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT
        AND comment_id=$3::BIGINT AND meta_key=$4`, [tenant.network_id, tenant.site_id, commentId, key]);
      return requiredComment(client, tenant, commentId, actor.userId);
    });
  }
}

function publicContext(tenant: TenantContext, viewer?: CommentActor) {
  return viewer?.transactionContext ?? { networkId: tenant.network_id, siteId: tenant.site_id };
}

async function requirePublishedPost(client: PoolClient, tenant: TenantContext, postId: string): Promise<void> {
  const result = await client.query(`SELECT 1 FROM post WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT
    AND status='published' AND visibility='public' LIMIT 1`, [postId, tenant.network_id, tenant.site_id]);
  if (!result.rows[0]) throw new CommentNotFoundError();
}

async function requireApprovedParent(client: PoolClient, tenant: TenantContext, postId: string, parentId: string): Promise<void> {
  const result = await client.query(`SELECT 1 FROM comment WHERE id=$1::BIGINT AND network_id=$2::BIGINT
    AND site_id=$3::BIGINT AND post_id=$4::BIGINT AND status='approved' LIMIT 1`,
  [parentId, tenant.network_id, tenant.site_id, postId]);
  if (!result.rows[0]) throw new InvalidCommentInputError();
}

async function requireAttachment(
  client: PoolClient,
  tenant: TenantContext,
  userId: string,
  assetId: string,
  allowOtherUploader = false,
): Promise<void> {
  const result = await client.query(`SELECT 1 FROM assets WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT
    AND status='active' AND ($4::BOOLEAN OR uploaded_by_user_id=$5::BIGINT)
    AND (mime_type LIKE 'image/%' OR mime_type LIKE 'video/%' OR mime_type LIKE 'audio/%' OR mime_type='application/pdf') LIMIT 1`,
  [assetId, tenant.network_id, tenant.site_id, allowOtherUploader, userId]);
  if (!result.rows[0]) throw new InvalidCommentInputError();
}

async function readComment(
  client: PoolClient,
  tenant: TenantContext,
  commentId: string,
  viewerUserId: string,
): Promise<AdminComment | undefined> {
  const result = await client.query<CommentRow>(`SELECT ${COMMENT_COLUMNS('$4')}
    FROM comment JOIN users AS account ON account.id=comment.author_user_id
    JOIN post ON post.id=comment.post_id
    WHERE comment.id=$1::BIGINT AND comment.network_id=$2::BIGINT AND comment.site_id=$3::BIGINT LIMIT 1`,
  [commentId, tenant.network_id, tenant.site_id, viewerUserId]);
  return result.rows[0] ? adminCommentFromRow(result.rows[0]) : undefined;
}

async function requiredComment(client: PoolClient, tenant: TenantContext, id: string, viewer: string): Promise<AdminComment> {
  const value = await readComment(client, tenant, id, viewer);
  if (!value) throw new CommentNotFoundError();
  return value;
}

async function lockedComment(client: PoolClient, tenant: TenantContext, id: string, viewer: string): Promise<AdminComment | undefined> {
  const lock = await client.query(`SELECT 1 FROM comment WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT FOR UPDATE`,
    [id, tenant.network_id, tenant.site_id]);
  return lock.rows[0] ? readComment(client, tenant, id, viewer) : undefined;
}

async function commentExists(client: PoolClient, tenant: TenantContext, id: string): Promise<boolean> {
  const result = await client.query(`SELECT 1 FROM comment WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT`,
    [id, tenant.network_id, tenant.site_id]);
  return Boolean(result.rows[0]);
}

function adminCommentFromRow(row: CommentRow): AdminComment {
  const base = baseCommentFromRow(row);
  return {
    ...base,
    status_before_trash: row.status_before_trash as AdminComment['status_before_trash'],
    moderated_by_user_id: row.moderated_by_user_id,
    moderated_at: isoOrNull(row.moderated_at),
    edited_by_user_id: row.edited_by_user_id,
    meta: (row.meta ?? []).map(metaFromRow),
  };
}

function publicCommentFromRow(row: CommentRow): Comment {
  return publicComment(adminCommentFromRow(row));
}

function publicComment(value: AdminComment): Comment {
  const { status_before_trash: _statusBeforeTrash, moderated_by_user_id: _moderator,
    moderated_at: _moderatedAt, edited_by_user_id: _editor, meta: _meta, ...comment } = value;
  return comment;
}

function baseCommentFromRow(row: CommentRow): Comment {
  const reactionCounts: Partial<Record<CommentReaction, number>> = {};
  for (const [key, count] of Object.entries(row.reaction_counts ?? {})) {
    if (Number.isSafeInteger(count) && count >= 0) reactionCounts[key as CommentReaction] = count;
  }
  const value = {
    id: row.id,
    post_id: row.post_id,
    post_type: row.post_type,
    parent_comment_id: row.parent_comment_id,
    author_user_id: row.author_user_id,
    author_display_name: row.author_display_name,
    attachment_asset_id: row.attachment_asset_id,
    attachment_content_url: row.attachment_asset_id === null ? null : `/api/v1/assets/${row.attachment_asset_id}/content`,
    body_markdown: row.body_markdown,
    status: row.status as Comment['status'],
    reaction_counts: reactionCounts,
    viewer_reaction: row.viewer_reaction as CommentReaction | null,
    reply_count: parseDatabaseCount(row.reply_count),
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
    edited_at: isoOrNull(row.edited_at),
  };
  return { ...value, revision: revision(value) };
}

function metaFromRow(row: RawMeta): CommentMeta {
  const values = {
    text: row.value_text,
    integer: row.value_integer,
    decimal: row.value_decimal,
    boolean: row.value_boolean,
    timestamp: row.value_timestamp === null ? null : new Date(row.value_timestamp).toISOString(),
    json: row.value_json,
  } as const;
  return { key: row.key, value: { kind: row.kind, value: values[row.kind] } as CommentMetaValue };
}

function metaColumns(value: CommentMetaValue): [unknown, unknown, unknown, unknown, unknown, unknown] {
  return [
    value.kind === 'text' ? value.value : null,
    value.kind === 'integer' ? value.value : null,
    value.kind === 'decimal' ? value.value : null,
    value.kind === 'boolean' ? value.value : null,
    value.kind === 'timestamp' ? value.value : null,
    value.kind === 'json' ? JSON.stringify(value.value) : null,
  ];
}

function revision(value: object): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('base64url');
}

function isoOrNull(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

function databaseCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : undefined;
}
