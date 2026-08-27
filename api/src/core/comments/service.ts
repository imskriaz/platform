import type { RoleActor } from '../roles/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import {
  CommentForbiddenError,
  CommentNotFoundError,
  InvalidCommentInputError,
} from './errors.ts';
import type {
  AdminComment,
  AdminCommentListInput,
  AdminCommentPage,
  Comment,
  CommentActor,
  CommentHooks,
  CommentMeta,
  CommentNotificationDelivery,
  CommentPage,
  CommentPostTypeCatalog,
  CommentSitePostTypeProvider,
  CommentReaction,
  CommentRepositoryContract,
  CommentRoleAuthorization,
  CommentUpdatesInput,
  EditCommentInput,
  ModerateCommentInput,
  PublicCommentListInput,
  SubmitCommentInput,
  SubscriptionInput,
} from './types.ts';
import { positiveCommentId, submitCommentInput } from './validation.ts';

const COMMENT_CAPABILITY = 'core.comments';
const SITE_SCOPE = (tenant: TenantContext) => ({
  scopeType: 'site' as const,
  networkId: tenant.network_id,
  siteId: tenant.site_id,
});

export class CommentsService {
  readonly #repository: CommentRepositoryContract;
  readonly #roles: CommentRoleAuthorization;
  readonly #postTypes: CommentPostTypeCatalog;
  readonly #notifications: CommentNotificationDelivery;
  readonly #hooks?: CommentHooks;
  readonly #sitePostTypes?: CommentSitePostTypeProvider;

  constructor(
    repository: CommentRepositoryContract,
    roles: CommentRoleAuthorization,
    postTypes: CommentPostTypeCatalog,
    notifications: CommentNotificationDelivery,
    hooks?: CommentHooks,
    sitePostTypes?: CommentSitePostTypeProvider,
  ) {
    this.#repository = repository;
    this.#roles = roles;
    this.#postTypes = postTypes;
    this.#notifications = notifications;
    this.#hooks = hooks;
    this.#sitePostTypes = sitePostTypes;
  }

  async listApproved(
    tenant: TenantContext,
    postId: string,
    viewer: CommentActor | undefined,
    input: PublicCommentListInput,
  ): Promise<CommentPage> {
    requireId(postId);
    await this.#requireCommentPost(tenant, postId, viewer);
    const page = await this.#repository.listApproved(tenant, postId, viewer, input);
    return this.#hooks?.filterPublicList
      ? this.#hooks.filterPublicList(page, tenant, postId, input)
      : page;
  }

  async listApprovedUpdates(
    tenant: TenantContext,
    postId: string,
    viewer: CommentActor | undefined,
    input: CommentUpdatesInput,
  ): Promise<CommentPage> {
    requireId(postId);
    await this.#requireCommentPost(tenant, postId, viewer);
    return this.#repository.listApprovedUpdates(tenant, postId, viewer, input);
  }

  async submit(
    tenant: TenantContext,
    actor: CommentActor,
    roleActor: RoleActor,
    postId: string,
    input: SubmitCommentInput,
  ): Promise<AdminComment> {
    requireId(postId);
    await this.#requireAllowed(tenant, roleActor, 'create', actor);
    await this.#requireCommentPost(tenant, postId, actor);
    const filteredValue = this.#hooks?.filterBeforeSubmit
      ? await this.#hooks.filterBeforeSubmit(input, tenant, actor, postId)
      : input;
    const filtered = submitCommentInput({
      parent_comment_id: filteredValue.parentCommentId,
      attachment_asset_id: filteredValue.attachmentAssetId,
      body_markdown: filteredValue.bodyMarkdown,
      idempotency_key: filteredValue.idempotencyKey,
    });
    const comment = await this.#repository.submit(tenant, actor, postId, filtered);
    await this.#postCommit('comment submitted hook', () => this.#hooks?.commentSubmitted?.(tenant, actor, comment));
    return comment;
  }

  async edit(
    tenant: TenantContext,
    actor: CommentActor,
    roleActor: RoleActor,
    commentId: string,
    input: EditCommentInput,
  ): Promise<AdminComment> {
    requireId(commentId);
    const current = await this.#repository.get(tenant, actor, commentId);
    if (!current) throw new CommentNotFoundError();
    await this.#requireSupportedPostType(tenant, current.post_type);
    const ownerWindow = current.author_user_id === actor.userId
      && ['pending', 'approved'].includes(current.status)
      && Date.now() - Date.parse(current.created_at) <= 15 * 60_000;
    let mode: 'owner' | 'admin' = 'owner';
    let repositoryActor = actor;
    if (ownerWindow) {
      await this.#requireAllowed(tenant, roleActor, 'edit_own', actor);
    } else {
      await this.#requireAllowed(tenant, roleActor, 'edit_others', actor);
      mode = 'admin';
      repositoryActor = adminActor(tenant, actor, roleActor);
    }
    const result = await this.#repository.edit(tenant, repositoryActor, commentId, input, mode);
    await this.#postCommit('comment updated hook', () => this.#hooks?.commentUpdated?.(tenant, repositoryActor, result));
    return result;
  }

  async adminList(
    tenant: TenantContext,
    actor: CommentActor,
    roleActor: RoleActor,
    input: AdminCommentListInput,
  ): Promise<AdminCommentPage> {
    await this.#requireAllowed(tenant, roleActor, 'read', actor);
    const supportedPostTypes = await this.#supportedPostTypes(tenant);
    if (input.postId) await this.#requireCommentPost(tenant, input.postId, actor);
    return this.#repository.adminList(tenant, adminActor(tenant, actor, roleActor), input, supportedPostTypes);
  }

  async adminGet(
    tenant: TenantContext,
    actor: CommentActor,
    roleActor: RoleActor,
    commentId: string,
  ): Promise<AdminComment> {
    requireId(commentId);
    await this.#requireAllowed(tenant, roleActor, 'read', actor);
    const result = await this.#repository.get(tenant, adminActor(tenant, actor, roleActor), commentId);
    if (!result) throw new CommentNotFoundError();
    await this.#requireSupportedPostType(tenant, result.post_type);
    return result;
  }

  async adminModerate(
    tenant: TenantContext,
    actor: CommentActor,
    roleActor: RoleActor,
    commentId: string,
    input: ModerateCommentInput,
  ): Promise<AdminComment> {
    requireId(commentId);
    await this.#requireAllowed(tenant, roleActor, 'moderate', actor);
    const elevated = adminActor(tenant, actor, roleActor);
    const current = await this.#repository.get(tenant, elevated, commentId);
    if (!current) throw new CommentNotFoundError();
    await this.#requireSupportedPostType(tenant, current.post_type);
    const result = await this.#repository.moderate(tenant, elevated, commentId, input);
    if (current.status !== 'approved' && result.status === 'approved') {
      await this.#postCommit('comment subscriber notification', () => this.#notifySubscribers(tenant, elevated, result));
    }
    await this.#postCommit('comment moderated hook', () => this.#hooks?.commentModerated?.(tenant, roleActor, result));
    return result;
  }

  async adminEdit(
    tenant: TenantContext,
    actor: CommentActor,
    roleActor: RoleActor,
    commentId: string,
    input: EditCommentInput,
  ): Promise<AdminComment> {
    requireId(commentId);
    await this.#requireAllowed(tenant, roleActor, 'edit_others', actor);
    const elevated = adminActor(tenant, actor, roleActor);
    const current = await this.#repository.get(tenant, elevated, commentId);
    if (!current) throw new CommentNotFoundError();
    await this.#requireSupportedPostType(tenant, current.post_type);
    const result = await this.#repository.edit(tenant, elevated, commentId, input, 'admin');
    await this.#postCommit('comment updated hook', () => this.#hooks?.commentUpdated?.(tenant, elevated, result));
    return result;
  }

  async adminDelete(
    tenant: TenantContext,
    actor: CommentActor,
    roleActor: RoleActor,
    commentId: string,
    revision: string,
  ): Promise<void> {
    requireId(commentId);
    await this.#requireAllowed(tenant, roleActor, 'delete', actor);
    const elevated = adminActor(tenant, actor, roleActor);
    const current = await this.#repository.get(tenant, elevated, commentId);
    if (!current) throw new CommentNotFoundError();
    await this.#requireSupportedPostType(tenant, current.post_type);
    await this.#repository.delete(tenant, elevated, commentId, revision);
    await this.#postCommit('comment deleted hook', () => this.#hooks?.commentDeleted?.(tenant, roleActor, commentId));
  }

  async setReaction(
    tenant: TenantContext,
    actor: CommentActor,
    roleActor: RoleActor,
    commentId: string,
    reaction: CommentReaction | null,
  ): Promise<Comment> {
    requireId(commentId);
    await this.#requireAllowed(tenant, roleActor, 'react', actor);
    const target = await this.#repository.get(tenant, actor, commentId);
    if (!target) throw new CommentNotFoundError();
    await this.#requireSupportedPostType(tenant, target.post_type);
    return this.#repository.setReaction(tenant, actor, commentId, reaction);
  }

  async setSubscription(
    tenant: TenantContext,
    actor: CommentActor,
    roleActor: RoleActor,
    postId: string,
    input: SubscriptionInput,
  ): Promise<{ subscribed: boolean }> {
    requireId(postId);
    await this.#requireAllowed(tenant, roleActor, 'subscribe', actor);
    await this.#requireCommentPost(tenant, postId, actor);
    return this.#repository.setSubscription(tenant, actor, postId, input);
  }

  async setMeta(
    tenant: TenantContext,
    actor: CommentActor,
    roleActor: RoleActor,
    commentId: string,
    meta: CommentMeta,
  ): Promise<AdminComment> {
    requireId(commentId);
    await this.#requireAllowed(tenant, roleActor, 'manage_meta', actor);
    const elevated = adminActor(tenant, actor, roleActor);
    const current = await this.#repository.get(tenant, elevated, commentId);
    if (!current) throw new CommentNotFoundError();
    await this.#requireSupportedPostType(tenant, current.post_type);
    return this.#repository.setMeta(tenant, elevated, commentId, meta);
  }

  async deleteMeta(
    tenant: TenantContext,
    actor: CommentActor,
    roleActor: RoleActor,
    commentId: string,
    key: string,
  ): Promise<AdminComment> {
    requireId(commentId);
    await this.#requireAllowed(tenant, roleActor, 'manage_meta', actor);
    const elevated = adminActor(tenant, actor, roleActor);
    const current = await this.#repository.get(tenant, elevated, commentId);
    if (!current) throw new CommentNotFoundError();
    await this.#requireSupportedPostType(tenant, current.post_type);
    return this.#repository.deleteMeta(tenant, elevated, commentId, key);
  }

  async #requireAllowed(
    tenant: TenantContext,
    roleActor: RoleActor,
    action: string,
    actor: CommentActor,
  ): Promise<void> {
    const allowed = await this.#roles.allowed(
      roleActor,
      SITE_SCOPE(tenant),
      COMMENT_CAPABILITY,
      action,
      actor.transactionContext,
    );
    if (!allowed) throw new CommentForbiddenError();
  }

  async #requireCommentPost(tenant: TenantContext, postId: string, viewer?: CommentActor): Promise<void> {
    const postType = await this.#repository.postType(tenant, postId, viewer);
    if (!postType) throw new CommentNotFoundError();
    await this.#requireSupportedPostType(tenant, postType);
  }

  async #requireSupportedPostType(tenant: TenantContext, postType: string): Promise<void> {
    if (!(await this.#supportedPostTypes(tenant)).includes(postType)) throw new CommentNotFoundError();
  }

  async #supportedPostTypes(tenant: TenantContext): Promise<string[]> {
    const definitions = this.#sitePostTypes ? await this.#sitePostTypes.effectiveTypes(tenant) : this.#postTypes.types();
    if (definitions.length > 1_000) throw new InvalidCommentInputError('The compiled post type catalog exceeds its bound.');
    const supported: string[] = [];
    const seen = new Set<string>();
    for (const definition of definitions) {
      if (seen.has(definition.key)) throw new InvalidCommentInputError('A post type is registered more than once.');
      seen.add(definition.key);
      if (definition.editor_features.includes('comments')) supported.push(definition.key);
    }
    return supported;
  }

  async #notifySubscribers(tenant: TenantContext, actor: CommentActor, comment: AdminComment): Promise<void> {
    const recipients = await this.#repository.subscriberUserIds(tenant, actor, comment);
    const results = await Promise.allSettled(recipients.map((userId) => this.#notifications.sendNotification(tenant, {
      type: 'in_app',
      recipient: userId,
      recipientUserId: userId,
      notificationType: comment.parent_comment_id === null ? 'core.comment.posted' : 'core.comment.replied',
      body: `${comment.author_display_name} added a comment to a conversation you follow.`,
      visibility: 'inbox',
      deliveryMode: 'queued',
      idempotencyKey: `comment-approved:${comment.id}:${userId}`,
    })));
    const failed = results.filter((result) => result.status === 'rejected');
    if (failed.length > 0) {
      console.error('Comment subscriber notifications could not all be queued.', {
        commentId: comment.id,
        failed: failed.length,
        attempted: results.length,
      });
    }
  }

  async #postCommit(label: string, operation: () => Promise<unknown> | undefined): Promise<void> {
    try {
      await operation();
    } catch (error) {
      console.error(`Post-commit ${label} failed.`, error);
    }
  }
}

function adminActor(tenant: TenantContext, actor: CommentActor, roleActor: RoleActor): CommentActor {
  return {
    userId: actor.userId,
    transactionContext: {
      ...actor.transactionContext,
      networkId: tenant.network_id,
      siteId: tenant.site_id,
      userId: actor.userId,
      platformAdmin: roleActor.platformAdmin ?? false,
      networkAdmin: roleActor.networkAdmin ?? false,
      siteAdmin: true,
    },
  };
}

function requireId(value: string): void {
  if (!positiveCommentId(value)) throw new InvalidCommentInputError();
}
