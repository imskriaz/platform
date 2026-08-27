import type { PostTypeDefinition } from '@platform/api-client';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import type { NotificationDeliveryContract } from '../channels/types.ts';
import type { RoleActor, RoleScope } from '../roles/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

export const COMMENT_STATUSES = ['pending', 'approved', 'spam', 'trash'] as const;
export type CommentStatus = typeof COMMENT_STATUSES[number];
export const COMMENT_REACTIONS = ['upvote', 'downvote', 'like', 'love', 'celebrate', 'insightful'] as const;
export type CommentReaction = typeof COMMENT_REACTIONS[number];

export type CommentMetaValue =
  | { kind: 'text'; value: string }
  | { kind: 'integer'; value: number }
  | { kind: 'decimal'; value: string }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'timestamp'; value: string }
  | { kind: 'json'; value: unknown };

export type CommentMeta = { key: string; value: CommentMetaValue };

export type Comment = {
  id: string;
  post_id: string;
  post_type: string;
  parent_comment_id: string | null;
  author_user_id: string;
  author_display_name: string;
  attachment_asset_id: string | null;
  attachment_content_url: string | null;
  body_markdown: string;
  status: CommentStatus;
  reaction_counts: Partial<Record<CommentReaction, number>>;
  viewer_reaction: CommentReaction | null;
  reply_count: number;
  created_at: string;
  updated_at: string;
  edited_at: string | null;
  revision: string;
};

export type AdminComment = Comment & {
  status_before_trash: Exclude<CommentStatus, 'trash'> | null;
  moderated_by_user_id: string | null;
  moderated_at: string | null;
  edited_by_user_id: string | null;
  meta: CommentMeta[];
};

export type CommentPage = {
  items: Comment[];
  page: { limit: number; total: number; next_cursor?: string };
};

export type AdminCommentPage = {
  items: AdminComment[];
  page: { limit: number; offset: number; total: number };
};

export type CommentActor = {
  userId: string;
  transactionContext: TransactionContext;
};

export type PublicCommentListInput = {
  parentCommentId: string | null;
  afterId?: string;
  limit: number;
};

export type CommentUpdatesInput = {
  updatedSince: Date;
  cursor?: { updatedAt: Date; id: string };
  limit: number;
};

export type SubmitCommentInput = {
  parentCommentId: string | null;
  attachmentAssetId: string | null;
  bodyMarkdown: string;
  idempotencyKey: string;
};

export type EditCommentInput = {
  attachmentAssetId: string | null;
  bodyMarkdown: string;
  revision: string;
};

export type ModerateCommentInput = { status: CommentStatus; revision: string };

export type AdminCommentListInput = {
  postId?: string;
  status?: CommentStatus;
  search?: string;
  limit: number;
  offset: number;
};

export type SubscriptionInput = {
  commentId: string | null;
  subscribed: boolean;
};

export interface CommentRepositoryContract {
  postType(tenant: TenantContext, postId: string, viewer?: CommentActor): Promise<string | undefined>;
  listApproved(
    tenant: TenantContext,
    postId: string,
    viewer: CommentActor | undefined,
    input: PublicCommentListInput,
  ): Promise<CommentPage>;
  listApprovedUpdates(
    tenant: TenantContext,
    postId: string,
    viewer: CommentActor | undefined,
    input: CommentUpdatesInput,
  ): Promise<CommentPage>;
  submit(tenant: TenantContext, actor: CommentActor, postId: string, input: SubmitCommentInput): Promise<AdminComment>;
  get(tenant: TenantContext, actor: CommentActor, commentId: string): Promise<AdminComment | undefined>;
  adminList(
    tenant: TenantContext,
    actor: CommentActor,
    input: AdminCommentListInput,
    supportedPostTypes: readonly string[],
  ): Promise<AdminCommentPage>;
  edit(
    tenant: TenantContext,
    actor: CommentActor,
    commentId: string,
    input: EditCommentInput,
    mode: 'owner' | 'admin',
  ): Promise<AdminComment>;
  moderate(
    tenant: TenantContext,
    actor: CommentActor,
    commentId: string,
    input: ModerateCommentInput,
  ): Promise<AdminComment>;
  delete(tenant: TenantContext, actor: CommentActor, commentId: string, revision: string): Promise<void>;
  setReaction(
    tenant: TenantContext,
    actor: CommentActor,
    commentId: string,
    reaction: CommentReaction | null,
  ): Promise<Comment>;
  setSubscription(
    tenant: TenantContext,
    actor: CommentActor,
    postId: string,
    input: SubscriptionInput,
  ): Promise<{ subscribed: boolean }>;
  subscriberUserIds(
    tenant: TenantContext,
    actor: CommentActor,
    comment: Pick<Comment, 'id' | 'post_id' | 'parent_comment_id' | 'author_user_id'>,
  ): Promise<string[]>;
  setMeta(
    tenant: TenantContext,
    actor: CommentActor,
    commentId: string,
    meta: CommentMeta,
  ): Promise<AdminComment>;
  deleteMeta(tenant: TenantContext, actor: CommentActor, commentId: string, key: string): Promise<AdminComment>;
}

export interface CommentRoleAuthorization {
  allowed(
    actor: RoleActor,
    scope: RoleScope,
    capability: string,
    action: string,
    transactionContext?: TransactionContext,
  ): Promise<boolean>;
}

export interface CommentPostTypeCatalog {
  types(): readonly PostTypeDefinition[];
}

export interface CommentSitePostTypeProvider {
  effectiveTypes(tenant: TenantContext): Promise<readonly PostTypeDefinition[]>;
}

export type CommentNotificationDelivery = Pick<NotificationDeliveryContract, 'sendNotification'>;

export type CommentTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export interface CommentHooks {
  filterPublicList?(value: CommentPage, tenant: TenantContext, postId: string, input: PublicCommentListInput): Promise<CommentPage>;
  filterBeforeSubmit?(value: SubmitCommentInput, tenant: TenantContext, actor: CommentActor, postId: string): Promise<SubmitCommentInput>;
  commentSubmitted?(tenant: TenantContext, actor: CommentActor, comment: AdminComment): Promise<void>;
  commentUpdated?(tenant: TenantContext, actor: CommentActor, comment: AdminComment): Promise<void>;
  commentModerated?(tenant: TenantContext, actor: RoleActor, comment: AdminComment): Promise<void>;
  commentDeleted?(tenant: TenantContext, actor: RoleActor, commentId: string): Promise<void>;
}
