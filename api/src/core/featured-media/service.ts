import type { AdminTransactionRunner } from '../admin-content/types.ts';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import { authorizeCurrentPostEffect } from '../admin-content/current-post-authorization.ts';
import type { RoleActor, RoleScope } from '../roles/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import {
  FeaturedMediaForbiddenError,
  FeaturedMediaNotFoundError,
  FeaturedMediaUnsupportedError,
} from './errors.ts';
import type {
  FeaturedMedia,
  FeaturedMediaAuthorization,
  FeaturedMediaHooks,
  FeaturedMediaPostOwner,
  FeaturedMediaPostTypeCatalog,
  FeaturedMediaRepository,
  FeaturedMediaService,
  ReplaceFeaturedMediaInput,
} from './types.ts';
import {
  normalizeFeaturedMediaInput,
  validateFeaturedMediaAssets,
  validateFeaturedMediaRevision,
} from './validation.ts';

export class DefaultFeaturedMediaService implements FeaturedMediaService {
  private readonly runTransaction: AdminTransactionRunner;
  private readonly repository: FeaturedMediaRepository;
  private readonly postTypes: FeaturedMediaPostTypeCatalog;
  private readonly authorization: FeaturedMediaAuthorization;
  private readonly hooks?: FeaturedMediaHooks;
  private readonly sitePostTypes?: { effectiveTypes(tenant: TenantContext, client?: PoolClient): Promise<ReturnType<FeaturedMediaPostTypeCatalog['types']>> };

  constructor(
    repository: FeaturedMediaRepository,
    postTypes: FeaturedMediaPostTypeCatalog,
    authorization: FeaturedMediaAuthorization,
    hooks?: FeaturedMediaHooks,
    sitePostTypes?: { effectiveTypes(tenant: TenantContext, client?: PoolClient): Promise<ReturnType<FeaturedMediaPostTypeCatalog['types']>> },
    runTransaction: AdminTransactionRunner = withTransaction,
  ) {
    this.runTransaction = runTransaction;
    this.repository = repository;
    this.postTypes = postTypes;
    this.authorization = authorization;
    this.hooks = hooks;
    this.sitePostTypes = sitePostTypes;
  }

  async get(tenant: TenantContext, actor: RoleActor, postId: string): Promise<FeaturedMedia | null> {
    await this.authorize(tenant, actor, postId, 'read');
    const media = await this.repository.get(tenant, postId);
    return this.hooks?.filterGet ? this.hooks.filterGet(media, tenant, actor, postId) : media;
  }

  async replace(
    tenant: TenantContext,
    actor: RoleActor,
    postId: string,
    input: ReplaceFeaturedMediaInput,
    signal?: AbortSignal,
  ): Promise<FeaturedMedia> {
    await this.authorize(tenant, actor, postId, 'edit');
    const normalized = normalizeFeaturedMediaInput(input);
    const filtered = this.hooks?.filterBeforeSave
      ? normalizeFeaturedMediaInput(await this.hooks.filterBeforeSave(normalized, tenant, actor, postId))
      : normalized;
    const saved = await this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, signal }, async (client) => {
      const authorize = this.currentAuthorization(tenant, actor);
      const owner = await this.repository.postOwner(tenant, postId, client);
      if (!owner) throw new FeaturedMediaNotFoundError('Post was not found.');
      await authorize(client, { author_user_id: owner.authorUserId, post_type: owner.postType });
      return this.repository.replace(tenant, postId, filtered, (assets) => validateFeaturedMediaAssets(filtered, assets), client, authorize);
    });
    await this.postCommit('featured media saved hook', () => this.hooks?.saved?.(tenant, actor, saved));
    return saved;
  }

  async delete(tenant: TenantContext, actor: RoleActor, postId: string, revision: string, signal?: AbortSignal): Promise<void> {
    await this.authorize(tenant, actor, postId, 'edit');
    validateFeaturedMediaRevision(revision);
    await this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, signal }, async (client) => {
      const authorize = this.currentAuthorization(tenant, actor);
      const owner = await this.repository.postOwner(tenant, postId, client);
      if (!owner) throw new FeaturedMediaNotFoundError('Post was not found.');
      await authorize(client, { author_user_id: owner.authorUserId, post_type: owner.postType });
      await this.repository.delete(tenant, postId, revision, client, authorize);
    });
    await this.postCommit('featured media deleted hook', () => this.hooks?.deleted?.(tenant, actor, postId));
  }

  private currentAuthorization(tenant: TenantContext, actor: RoleActor) {
    let expectedType: string | undefined;
    return async (client: PoolClient, owner: { author_user_id: string; post_type: string }) => {
      if (expectedType !== undefined && owner.post_type !== expectedType) throw new FeaturedMediaNotFoundError('Post type changed.');
      expectedType = owner.post_type;
      const definition = await authorizeCurrentPostEffect(client, tenant, actor, owner, 'edit', this.authorization, this.postTypes, this.sitePostTypes,
        () => new FeaturedMediaForbiddenError('Featured media access is forbidden.'));
      if (!definition.editor_features.includes('thumbnail')) throw new FeaturedMediaUnsupportedError('This post type does not support featured media.');
    };
  }

  private async authorize(
    tenant: TenantContext,
    actor: RoleActor,
    postId: string,
    mode: 'read' | 'edit',
  ): Promise<FeaturedMediaPostOwner> {
    if (!/^[1-9][0-9]*$/u.test(postId)) throw new FeaturedMediaNotFoundError('Post was not found.');
    const owner = await this.repository.postOwner(tenant, postId);
    if (!owner) throw new FeaturedMediaNotFoundError('Post was not found.');
    const definitions = this.sitePostTypes ? await this.sitePostTypes.effectiveTypes(tenant) : this.postTypes.types();
    const definition = definitions.find((candidate) => candidate.key === owner.postType);
    if (!definition) throw new FeaturedMediaNotFoundError('Post type was not found.');
    if (!definition.editor_features.includes('thumbnail')) {
      throw new FeaturedMediaUnsupportedError('This post type does not support featured media.');
    }
    const scope: RoleScope = { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id };
    const ownAction = mode === 'read' ? 'read_own' : 'edit_own';
    const othersAction = mode === 'read' ? 'read_others' : 'edit_others';
    const [own, others] = await Promise.all([
      this.authorization.allowed(actor, scope, definition.capability_key, ownAction),
      this.authorization.allowed(actor, scope, definition.capability_key, othersAction),
    ]);
    if ((own && owner.authorUserId === actor.userId) || others) return owner;
    throw new FeaturedMediaForbiddenError('Featured media access is forbidden.');
  }

  private async postCommit(label: string, operation: () => Promise<unknown> | undefined): Promise<void> {
    try {
      await operation();
    } catch (error) {
      console.error(`Post-commit ${label} failed.`, error);
    }
  }
}
