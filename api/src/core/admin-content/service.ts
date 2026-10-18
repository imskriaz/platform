import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import { requireTaxonomyCapability } from './taxonomy-policy.ts';
import type {
  AdminTerm,
  CreateAdminTermInput,
  CreatePostInput,
  Post,
  PostEditorOptions,
  PostTermAssignment,
  PostTypeDefinition,
  PostTypeDefinitionPage,
  ReplacePostTermAssignmentInput,
  UpdateAdminTermInput,
  UpdatePostInput,
} from '@platform/api-client';
import type { TenantContext } from '../tenancy/resolver.ts';
import type {
  ActiveLanguageProvider,
  AdminPostAccess,
  AdminPostListInput,
  AdminPostMutationRepository,
  AdminPostPage,
  AdminPostRepository,
  AdminPostService,
  AdminTermListInput,
  AdminTermMutationRepository,
  AdminTermPage,
  AdminTermRepository,
  EditorOptionsInput,
  PostMutationInput,
  PostTypeCatalog,
  SitePostTypeProvider,
  RoleAuthorization,
  PreparePostBlocks,
} from './types.ts';
import type { RoleActor, RoleScope } from '../roles/types.ts';
import { publishedPostPermalink } from '../posts/permalink.ts';
import type { PublishedPostRecord } from '../posts/types.ts';
import {
  AdminContentConflictError,
  AdminContentForbiddenError,
  AdminContentNotFoundError,
  InvalidAdminContentInputError,
  InvalidPostTypeCatalogError,
} from './errors.ts';
import {
  isPositiveContentId as positiveId,
  normalizeAssignment,
  normalizeCreatePost,
  normalizeCreateTerm,
  normalizeUpdatePost,
  normalizeUpdateTerm,
} from './mutation-validation.ts';
import { authorizeCurrentPostEffect, type PostEffectOwner } from './current-post-authorization.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';
import { runPostCommitAction } from '../extensions/post-commit.ts';
import type { BlockService } from '../blocks/types.ts';

export {
  AdminContentConflictError,
  AdminContentForbiddenError,
  AdminContentNotFoundError,
  InvalidAdminContentInputError,
  InvalidPostTypeCatalogError,
} from './errors.ts';

const SITE_SCOPE = (tenant: TenantContext): RoleScope => ({
  scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id,
});

export class DefaultAdminPostService implements AdminPostService {
  private readonly repository: AdminPostRepository;
  private readonly roles: RoleAuthorization;
  private readonly postTypes: PostTypeCatalog;
  private readonly sitePostTypes?: SitePostTypeProvider;
  private readonly languages: ActiveLanguageProvider;
  private readonly hooks?: CoreHooks;
  private readonly blocks?: BlockService;
  constructor(
    repository: AdminPostRepository,
    roles: RoleAuthorization,
    postTypes: PostTypeCatalog,
    languages: ActiveLanguageProvider,
    hooks?: CoreHooks,
    sitePostTypes?: SitePostTypeProvider,
    blocks?: BlockService,
  ) { this.repository = repository; this.roles = roles; this.postTypes = postTypes; this.languages = languages; this.hooks = hooks; this.sitePostTypes = sitePostTypes; this.blocks = blocks; }

  async list(tenant: TenantContext, actor: RoleActor, input: AdminPostListInput): Promise<AdminPostPage> {
    const definition = await this.definition(tenant, input.post_type);
    const access = await this.access(tenant, actor, definition.capability_key, false);
    if (!access.readOwn && !access.readOthers) throw new AdminContentForbiddenError();
    const page = await this.repository.list(tenant, { ...input, hierarchical: definition.hierarchical }, access);
    const [settings, languages] = await Promise.all([
      this.repository.permalinkSettings(tenant),
      this.languages.list(tenant),
    ]);
    const result = {
      ...page,
      items: page.items.map((post) => ({
        ...post,
        permalink_path: publishedPostPermalink(
          toPermalinkRecord(post, settings.primaryLocale),
          definition,
          settings.structure,
          languages,
        ),
      })),
    };
    return this.hooks ? this.hooks.applyFilters('core.admin.posts.list', result, tenant, actor, input) : result;
  }

  async get(tenant: TenantContext, actor: RoleActor, postId: string): Promise<AdminPostPage['items'][number]> {
    if (!/^[1-9][0-9]*$/u.test(postId)) throw new InvalidAdminContentInputError();
    const type = await this.repository.type(tenant, postId);
    if (!type) throw new AdminContentNotFoundError();
    const definition = await this.definition(tenant, type);
    const access = await this.access(tenant, actor, definition.capability_key, false);
    if (!access.readOwn && !access.readOthers) throw new AdminContentForbiddenError();
    const value = await this.repository.get(tenant, postId, access);
    if (!value) throw new AdminContentForbiddenError();
    const settings = await this.repository.permalinkSettings(tenant);
    const result = { ...value, permalink_path: publishedPostPermalink(toPermalinkRecord(value, settings.primaryLocale), definition, settings.structure, await this.languages.list(tenant)) };
    return this.hooks ? this.hooks.applyFilters('core.admin.posts.get', result, tenant, actor, postId) : result;
  }

  async editorOptions(
    tenant: TenantContext,
    actor: RoleActor,
    input: EditorOptionsInput,
  ): Promise<PostEditorOptions> {
    validateEditorInput(input);
    const definition = await this.definition(tenant, input.post_type);
    const access = await this.access(tenant, actor, definition.capability_key, true);
    if (!access.readOwn && !access.readOthers && !access.readPrivate && !access.canCreate) {
      throw new AdminContentForbiddenError();
    }
    const value = await this.repository.editorOptions(tenant, { ...input, hierarchical: definition.hierarchical }, access);
    const languages = await this.languages.list(tenant);
    const result = { ...value, languages: [...languages] };
    return this.hooks ? this.hooks.applyFilters('core.admin.posts.editor_options', result, tenant, actor, input) : result;
  }

  async listTypes(tenant: TenantContext, actor: RoleActor): Promise<PostTypeDefinitionPage> {
    const definitions = validatedTypes(await this.types(tenant));
    const items = [];
    const accessByCapability = new Map<string, Promise<AdminPostAccess & { canCreate: boolean }>>();
    for (const definition of definitions) {
      let accessPromise = accessByCapability.get(definition.capability_key);
      if (!accessPromise) {
        accessPromise = this.access(tenant, actor, definition.capability_key, true);
        accessByCapability.set(definition.capability_key, accessPromise);
      }
      const access = await accessPromise;
      if (access.readOwn || access.readOthers || access.canCreate) items.push(definition);
    }
    const result = { items };
    const postTypes = this.hooks ? await this.hooks.applyFilters('core.post_type.list', result, tenant, actor) : result;
    return this.hooks ? this.hooks.applyFilters('core.admin.posts.types', postTypes, tenant, actor) : postTypes;
  }

  async revisions(tenant: TenantContext, actor: RoleActor, postId: string, limit: number, offset: number) {
    const access = await this.accessForPost(tenant, actor, postId, false);
    const post = await this.repository.get(tenant, postId, access);
    if (!post) throw new AdminContentNotFoundError();
    if (!this.repository.revisions) throw new AdminContentNotFoundError();
    return this.repository.revisions(tenant, postId, limit, offset);
  }

  async autosave(tenant: TenantContext, actor: RoleActor, postId: string) {
    const access = await this.accessForPost(tenant, actor, postId, false);
    if (!this.repository.autosave) throw new AdminContentNotFoundError();
    return this.repository.autosave(tenant, access.userId, postId);
  }

  async replaceAutosave(tenant: TenantContext, actor: RoleActor, postId: string, input: { base_revision: string; snapshot: UpdatePostInput }, signal?: AbortSignal) {
    if (!input || typeof input !== 'object' || typeof input.base_revision !== 'string') throw new InvalidAdminContentInputError();
    const owner = await this.postMutationRepository().owner(tenant, postId);
    if (!owner) throw new AdminContentNotFoundError();
    await this.requireOwnerAction(tenant, actor, { author_user_id: owner.authorUserId, post_type: owner.postType }, 'edit_own', 'edit_others');
    const normalized = normalizeUpdatePost(input.snapshot);
    if (input.base_revision !== normalized.revision) throw new InvalidAdminContentInputError();
    if (!this.repository.replaceAutosave) throw new AdminContentNotFoundError();
    if (normalized.blocks !== undefined && (owner.postType !== 'page' || !this.blocks)) throw new InvalidAdminContentInputError();
    const prepareBlocks = this.documentBlocks(tenant, actor, postId, normalized, true);
    return this.repository.replaceAutosave(tenant, actor.userId, postId, input.base_revision, normalized as UpdatePostInput, async (client, owner) => {
      await this.authorizeEffect(client, tenant, actor, owner, 'edit', normalized, false);
      await prepareBlocks?.(client);
    }, signal, prepareBlocks);
  }

  async deleteAutosave(tenant: TenantContext, actor: RoleActor, postId: string, signal?: AbortSignal) {
    const owner = await this.postMutationRepository().owner(tenant, postId);
    if (!owner) throw new AdminContentNotFoundError();
    await this.requireOwnerAction(tenant, actor, { author_user_id: owner.authorUserId, post_type: owner.postType }, 'edit_own', 'edit_others');
    if (!this.repository.deleteAutosave) throw new AdminContentNotFoundError();
    return this.repository.deleteAutosave(tenant, actor.userId, postId, async (client, owner) => { await this.authorizeEffect(client, tenant, actor, owner, 'edit'); }, signal);
  }

  async create(tenant: TenantContext, actor: RoleActor, input: CreatePostInput, signal?: AbortSignal): Promise<Post> {
    const normalized = normalizeCreatePost(input);
    const definition = await this.definition(tenant, normalized.post_type);
    if (!definitionSupportsAssignments(definition, normalized.category_term_ids, normalized.tag_term_ids)) {
      throw new InvalidAdminContentInputError();
    }
    requireSupportedContent(definition, normalized);
    if (!definition.hierarchical && normalized.parent_post_id !== null) {
      throw new InvalidAdminContentInputError();
    }
    if (!definition.editor_features.includes('page-attributes') && normalized.menu_order !== 0) {
      throw new InvalidAdminContentInputError();
    }
    await this.requireAllowed(tenant, actor, definition.capability_key, 'create');
    await this.requireActiveLocale(tenant, normalized.locale);
    const repository = this.postMutationRepository();
    const committed = await repository.create(tenant, actor.userId, normalized, async (client, replay) => {
      const effective = await authorizeCurrentPostEffect(client, tenant, actor, { author_user_id: actor.userId, post_type: normalized.post_type }, 'create', this.roles, this.postTypes, this.sitePostTypes);
      requireSupportedContent(effective, normalized);
      if (!definitionSupportsAssignments(effective, normalized.category_term_ids, normalized.tag_term_ids)
        || (!effective.hierarchical && normalized.parent_post_id !== null)
        || (!effective.editor_features.includes('page-attributes') && normalized.menu_order !== 0)) throw new InvalidAdminContentInputError();
      if (replay) {
        await authorizeCurrentPostEffect(client, tenant, actor, replay, 'read', this.roles, this.postTypes, this.sitePostTypes);
        if (replay.visibility === 'private') await authorizeCurrentPostEffect(client, tenant, actor, replay, 'read_private', this.roles, this.postTypes, this.sitePostTypes);
      }
    }, signal);
    const result = await this.withPermalink(tenant, Promise.resolve(committed.post), definition);
    if (committed.created) await runPostCommitAction(() => this.hooks?.doAction('core.posts.created', tenant, actor, result));
    return result;
  }

  async update(
    tenant: TenantContext,
    actor: RoleActor,
    postId: string,
    input: UpdatePostInput,
    signal?: AbortSignal,
  ): Promise<Post> {
    if (!positiveId(postId)) throw new InvalidAdminContentInputError();
    const normalized = normalizeUpdatePost(input);
    const repository = this.postMutationRepository();
    const current = await repository.getForMutation(tenant, postId);
    if (!current) throw new AdminContentNotFoundError();
    const definition = await this.definition(tenant, current.post_type);
    if (normalized.blocks !== undefined && (current.post_type !== 'page' || !this.blocks)) throw new InvalidAdminContentInputError();
    if (!definitionSupportsAssignments(definition, normalized.category_term_ids, normalized.tag_term_ids)
      || !definitionSupportsAssignments(definition, normalized.expected_category_term_ids, normalized.expected_tag_term_ids)) {
      throw new InvalidAdminContentInputError();
    }
    requireSupportedContent(definition, normalized, current);
    if (!definition.hierarchical && normalized.parent_post_id !== null) {
      throw new InvalidAdminContentInputError();
    }
    if (!definition.editor_features.includes('page-attributes') && normalized.menu_order !== 0) {
      throw new InvalidAdminContentInputError();
    }
    await this.requireOwnerAction(tenant, actor, current, 'edit_own', 'edit_others');
    await this.requireActiveLocale(tenant, normalized.locale);
    if (normalized.status === 'published' && current.status !== 'published') {
      await this.requireAllowed(tenant, actor, definition.capability_key, 'publish');
    }
    if (normalized.status === 'archived' && current.status !== 'archived') {
      await this.requireOwnerAction(tenant, actor, current, 'delete_own', 'delete_others');
    }
    const prepareBlocks = this.documentBlocks(tenant, actor, postId, normalized);
    const result = await this.withPermalink(tenant, repository.update(tenant, actor.userId, postId, normalized, async (client, owner) => {
      await this.authorizeEffect(client, tenant, actor, owner, 'edit', normalized);
      await prepareBlocks?.(client);
    }, signal, prepareBlocks), definition);
    if (normalized.blocks !== undefined) await runPostCommitAction(async () => {
      const tree = await this.blocks!.get(tenant, actor, result.id);
      await this.hooks?.doAction('core.block.saved', tenant, actor, result.id, tree);
    });
    await runPostCommitAction(() => this.hooks?.doAction('core.posts.updated', tenant, actor, result));
    return result;
  }

  async delete(
    tenant: TenantContext,
    actor: RoleActor,
    postId: string,
    expectedRevision: string,
    signal?: AbortSignal,
  ): Promise<void> {
    if (!positiveId(postId) || !revision(expectedRevision)) throw new InvalidAdminContentInputError();
    const repository = this.postMutationRepository();
    const current = await repository.getForMutation(tenant, postId);
    if (!current) throw new AdminContentNotFoundError();
    await this.requireOwnerAction(tenant, actor, current, 'delete_own', 'delete_others');
    await repository.delete(tenant, actor.userId, postId, expectedRevision, async (client, owner) => { await this.authorizeEffect(client, tenant, actor, owner, 'delete'); }, signal);
    await runPostCommitAction(() => this.hooks?.doAction('core.posts.deleted', tenant, actor, postId));
  }

  async assignment(
    tenant: TenantContext,
    actor: RoleActor,
    postId: string,
    taxonomy: string,
  ): Promise<PostTermAssignment> {
    if (!positiveId(postId) || !['category', 'tag'].includes(taxonomy)) {
      throw new InvalidAdminContentInputError();
    }
    const repository = this.postMutationRepository();
    const owner = await repository.owner(tenant, postId);
    if (!owner) throw new AdminContentNotFoundError();
    const definition = await this.definition(tenant, owner.postType);
    if (!definition.taxonomies.includes(taxonomy)) throw new InvalidAdminContentInputError();
    await this.requireOwnerAction(tenant, actor, {
      author_user_id: owner.authorUserId,
      post_type: owner.postType,
    }, 'edit_own', 'edit_others');
    return repository.assignment(tenant, postId, taxonomy);
  }

  async replaceAssignment(
    tenant: TenantContext,
    actor: RoleActor,
    postId: string,
    input: ReplacePostTermAssignmentInput,
    signal?: AbortSignal,
  ): Promise<PostTermAssignment> {
    if (!positiveId(postId)) throw new InvalidAdminContentInputError();
    const normalized = normalizeAssignment(input);
    const repository = this.postMutationRepository();
    const owner = await repository.owner(tenant, postId);
    if (!owner) throw new AdminContentNotFoundError();
    const definition = await this.definition(tenant, owner.postType);
    if (!definition.taxonomies.includes(normalized.taxonomy)) throw new InvalidAdminContentInputError();
    await this.requireOwnerAction(tenant, actor, {
      author_user_id: owner.authorUserId,
      post_type: owner.postType,
    }, 'edit_own', 'edit_others');
    return repository.replaceAssignment(tenant, actor.userId, postId, normalized, async (client, owner) => { const current = await this.authorizeEffect(client, tenant, actor, owner, 'edit'); if (!current.taxonomies.includes(normalized.taxonomy)) throw new InvalidAdminContentInputError(); }, signal);
  }

  private async authorizeEffect(client: PoolClient, tenant: TenantContext, actor: RoleActor,
    owner: PostEffectOwner, action: string, input?: UpdatePostInput, publication = true) {
    const definition = await authorizeCurrentPostEffect(client, tenant, actor, owner, action, this.roles, this.postTypes, this.sitePostTypes);
    if (input) {
      requireSupportedContent(definition, input, owner);
      if (input.blocks !== undefined && !definition.editor_features.includes('editor')) throw new InvalidAdminContentInputError();
      if (!definitionSupportsAssignments(definition, input.category_term_ids, input.tag_term_ids)
        || (!definition.hierarchical && input.parent_post_id !== null)
        || (!definition.editor_features.includes('page-attributes') && input.menu_order !== 0)) throw new InvalidAdminContentInputError();
      if (publication && input.status === 'published' && owner.status !== 'published') await authorizeCurrentPostEffect(client, tenant, actor, owner, 'publish', this.roles, this.postTypes, this.sitePostTypes);
      if (publication && input.status === 'archived' && owner.status !== 'archived') await authorizeCurrentPostEffect(client, tenant, actor, owner, 'delete', this.roles, this.postTypes, this.sitePostTypes);
    }
    return definition;
  }

  private documentBlocks(tenant: TenantContext, actor: RoleActor, postId: string, input: UpdatePostInput, autosave = false): PreparePostBlocks | undefined {
    if (input.blocks === undefined) return undefined;
    let prepared: ReturnType<PreparePostBlocks> | undefined;
    let transactionClient: PoolClient | undefined;
    return (client) => {
      if (transactionClient && transactionClient !== client) throw new InvalidAdminContentInputError();
      transactionClient = client;
      // Acquire the compiled catalog's Site lock before the Post row lock.
      return prepared ??= autosave ? this.blocks!.validateDraft(tenant, input.blocks!, client, postId)
        : this.blocks!.prepareDraft(tenant, actor, postId, input.blocks!, client);
    };
  }

  private async definition(tenant: TenantContext, key: string, client?: PoolClient) {
    if (!postTypeKey(key)) throw new InvalidAdminContentInputError();
    const definition = validatedTypes(await this.types(tenant, client)).find((value) => value.key === key);
    if (!definition) throw new InvalidAdminContentInputError();
    return definition;
  }

  private types(tenant: TenantContext, client?: PoolClient): Promise<readonly PostTypeDefinition[]> {
    return this.sitePostTypes ? this.sitePostTypes.effectiveTypes(tenant, client) : Promise.resolve(this.postTypes.types());
  }

  private async access(
    tenant: TenantContext,
    actor: RoleActor,
    capability: string,
    includeCreate: boolean,
  ): Promise<AdminPostAccess & { canCreate: boolean }> {
    const scope = SITE_SCOPE(tenant);
    const [readOwn, readOthers, readPrivate, canCreate] = await Promise.all([
      this.roles.allowed(actor, scope, capability, 'read_own'),
      this.roles.allowed(actor, scope, capability, 'read_others'),
      this.roles.allowed(actor, scope, capability, 'read_private'),
      includeCreate ? this.roles.allowed(actor, scope, capability, 'create') : Promise.resolve(false),
    ]);
    return { userId: actor.userId, readOwn, readOthers, readPrivate, canCreate };
  }

  private async accessForPost(tenant: TenantContext, actor: RoleActor, postId: string, includeCreate: boolean) {
    if (!positiveId(postId)) throw new InvalidAdminContentInputError();
    const postType = await this.repository.type(tenant, postId);
    if (!postType) throw new AdminContentNotFoundError();
    const access = await this.access(tenant, actor, (await this.definition(tenant, postType)).capability_key, includeCreate);
    if (!access.readOwn && !access.readOthers) throw new AdminContentForbiddenError();
    return access;
  }

  private postMutationRepository(): AdminPostMutationRepository {
    const repository = this.repository as unknown as AdminPostMutationRepository;
    if (
      typeof repository.create !== 'function'
      || typeof repository.getForMutation !== 'function'
      || typeof repository.update !== 'function'
      || typeof repository.delete !== 'function'
      || typeof repository.owner !== 'function'
      || typeof repository.assignment !== 'function'
      || typeof repository.replaceAssignment !== 'function'
    ) throw new Error('Admin post mutation repository is not configured.');
    return repository;
  }

  private async requireAllowed(
    tenant: TenantContext,
    actor: RoleActor,
    capability: string,
    action: string,
  ): Promise<void> {
    if (!await this.roles.allowed(actor, SITE_SCOPE(tenant), capability, action)) {
      throw new AdminContentForbiddenError();
    }
  }

  private async requireOwnerAction(
    tenant: TenantContext,
    actor: RoleActor,
    post: Pick<Post, 'author_user_id' | 'post_type'>,
    own: string,
    others: string,
  ): Promise<void> {
    const definition = await this.definition(tenant, post.post_type);
    const action = post.author_user_id === actor.userId ? own : others;
    await this.requireAllowed(tenant, actor, definition.capability_key, action);
  }

  private async requireActiveLocale(tenant: TenantContext, locale: string): Promise<void> {
    const languages = await this.languages.list(tenant);
    if (!languages.some((language) => language.locale === locale)) {
      throw new InvalidAdminContentInputError();
    }
  }

  private async withPermalink(
    tenant: TenantContext,
    postPromise: Promise<Post>,
    definition: PostTypeDefinition,
  ): Promise<Post> {
    const [post, settings, languages] = await Promise.all([
      postPromise,
      this.repository.permalinkSettings(tenant),
      this.languages.list(tenant),
    ]);
    return {
      ...post,
      permalink_path: publishedPostPermalink(
        toPermalinkRecord(post, settings.primaryLocale),
        definition,
        settings.structure,
        languages,
      ),
    };
  }
}

export class DefaultAdminTermService {
  private readonly repository: AdminTermRepository;
  private readonly roles: RoleAuthorization;
  private readonly languages?: ActiveLanguageProvider;
  private readonly hooks?: CoreHooks;
  constructor(
    repository: AdminTermRepository,
    roles: RoleAuthorization,
    languages?: ActiveLanguageProvider,
    hooks?: CoreHooks,
  ) {
    this.repository = repository;
    this.roles = roles;
    this.languages = languages;
    this.hooks = hooks;
  }

  async list(tenant: TenantContext, actor: RoleActor, input: AdminTermListInput, context?: TransactionContext): Promise<AdminTermPage> {
    const scope = this.requesterContext(tenant, actor, context);
    if (!['category', 'tag'].includes(input.taxonomy)) throw new InvalidAdminContentInputError();
    await this.requireActiveLocale(tenant, input.locale);
    await requireTaxonomyCapability(this.roles, tenant, actor, 'view', scope);
    const result = await this.repository.list(tenant, input, scope, (client) => requireTaxonomyCapability(this.roles, tenant, actor, 'view', scope, client));
    return this.hooks ? this.hooks.applyFilters('core.admin.terms.list', result, tenant, actor, input) : result;
  }

  async get(tenant: TenantContext, actor: RoleActor, termId: string, context?: TransactionContext): Promise<AdminTermPage['items'][number]> {
    if (!positiveId(termId)) throw new InvalidAdminContentInputError();
    const scope = this.requesterContext(tenant, actor, context);
    await requireTaxonomyCapability(this.roles, tenant, actor, 'view', scope);
    const value = await this.repository.get(tenant, termId, scope, (client) => requireTaxonomyCapability(this.roles, tenant, actor, 'view', scope, client));
    if (!value) throw new AdminContentNotFoundError();
    return value;
  }

  async create(tenant: TenantContext, actor: RoleActor, input: CreateAdminTermInput, context?: TransactionContext): Promise<AdminTerm> {
    const scope = this.requesterContext(tenant, actor, context);
    const normalized = normalizeCreateTerm(input);
    await this.requireActiveLocale(tenant, normalized.locale);
    await requireTaxonomyCapability(this.roles, tenant, actor, 'manage', scope);
    const result = await this.termMutationRepository().create(tenant, normalized, scope, (client) => requireTaxonomyCapability(this.roles, tenant, actor, 'manage', scope, client));
    await runPostCommitAction(() => this.hooks?.doAction('core.taxonomy.created', tenant, actor, result));
    return result;
  }

  async update(
    tenant: TenantContext,
    actor: RoleActor,
    termId: string,
    input: UpdateAdminTermInput,
    context?: TransactionContext,
  ): Promise<AdminTerm> {
    if (!positiveId(termId)) throw new InvalidAdminContentInputError();
    const scope = this.requesterContext(tenant, actor, context);
    await requireTaxonomyCapability(this.roles, tenant, actor, 'manage', scope);
    const repository = this.termMutationRepository();
    const authorize = (client: PoolClient) => requireTaxonomyCapability(this.roles, tenant, actor, 'manage', scope, client);
    const current = await repository.getForMutation(tenant, termId, scope, authorize);
    if (!current) throw new AdminContentNotFoundError();
    const normalized = normalizeUpdateTerm(input);
    if (current.taxonomy === 'tag' && normalized.parent_term_id !== null) {
      throw new InvalidAdminContentInputError();
    }
    const result = await repository.update(tenant, termId, normalized, scope, authorize);
    await runPostCommitAction(() => this.hooks?.doAction('core.taxonomy.updated', tenant, actor, result));
    return result;
  }

  async delete(
    tenant: TenantContext,
    actor: RoleActor,
    termId: string,
    expectedRevision: string,
    context?: TransactionContext,
  ): Promise<void> {
    if (!positiveId(termId) || !revision(expectedRevision)) throw new InvalidAdminContentInputError();
    const scope = this.requesterContext(tenant, actor, context);
    await requireTaxonomyCapability(this.roles, tenant, actor, 'manage', scope);
    await this.termMutationRepository().delete(tenant, termId, expectedRevision, scope, (client) => requireTaxonomyCapability(this.roles, tenant, actor, 'manage', scope, client));
    await runPostCommitAction(() => this.hooks?.doAction('core.taxonomy.deleted', tenant, actor, termId));
  }

  private requesterContext(tenant: TenantContext, actor: RoleActor, context?: TransactionContext): TransactionContext {
    if (actor.networkId !== undefined && actor.networkId !== tenant.network_id) throw new AdminContentForbiddenError();
    if (context && (context.networkId !== tenant.network_id || context.siteId !== tenant.site_id || context.userId !== actor.userId)) throw new AdminContentForbiddenError();
    context?.assertActive?.(); context?.signal?.throwIfAborted();
    return { networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId,
      platformAdmin: actor.platformAdmin, networkAdmin: actor.networkAdmin, siteAdmin: false,
      ...(context?.signal ? { signal: context.signal } : {}), ...(context?.assertActive ? { assertActive: context.assertActive } : {}) };
  }

  private async requireActiveLocale(tenant: TenantContext, locale: string): Promise<void> {
    if (!/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(locale)) throw new InvalidAdminContentInputError();
    if (this.languages && !(await this.languages.list(tenant)).some((language) => language.locale === locale)) {
      throw new InvalidAdminContentInputError();
    }
  }

  private termMutationRepository(): AdminTermMutationRepository {
    const repository = this.repository as unknown as AdminTermMutationRepository;
    if (
      typeof repository.create !== 'function'
      || typeof repository.getForMutation !== 'function'
      || typeof repository.update !== 'function'
      || typeof repository.delete !== 'function'
    ) throw new Error('Admin term mutation repository is not configured.');
    return repository;
  }
}

function postTypeKey(value: string): boolean {
  return /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/u.test(value) && value.length <= 60;
}

function revision(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/u.test(value);
}

function definitionSupportsAssignments(
  definition: PostTypeDefinition,
  categoryTermIDs: readonly string[],
  tagTermIDs: readonly string[],
): boolean {
  const supported = new Set(definition.taxonomies);
  return (categoryTermIDs.length === 0 || supported.has('category'))
    && (tagTermIDs.length === 0 || supported.has('tag'));
}

function requireSupportedContent(
  definition: PostTypeDefinition,
  input: Pick<UpdatePostInput, 'title' | 'excerpt' | 'body_markdown'> & Partial<Pick<UpdatePostInput, 'revision'>>,
  previous?: Partial<Pick<Post, 'title' | 'excerpt' | 'body_markdown' | 'revision'>>,
): void {
  const features = new Set(definition.editor_features);
  if ((!features.has('title') && input.title !== (previous ? previous.title : ''))
    || (!features.has('editor') && input.body_markdown !== (previous ? previous.body_markdown : ''))
    || (!features.has('excerpt') && (input.excerpt ?? '') !== (previous?.excerpt ?? ''))) {
    if (previous?.revision && input.revision && previous.revision !== input.revision) throw new AdminContentConflictError();
    throw new InvalidAdminContentInputError();
  }
}

function validatedTypes(types: readonly ReturnType<PostTypeCatalog['types']>[number][]) {
  if (types.length > 1000) throw new InvalidPostTypeCatalogError();
  const seen = new Set<string>();
  for (const type of types) {
    if (seen.has(type.key) || !postTypeKey(type.key) || !type.capability_key) {
      throw new InvalidPostTypeCatalogError();
    }
    seen.add(type.key);
  }
  return types;
}

function validateEditorInput(input: EditorOptionsInput): void {
  if (!postTypeKey(input.post_type)) throw new InvalidAdminContentInputError();
  if (input.locale !== undefined && !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(input.locale)) {
    throw new InvalidAdminContentInputError();
  }
  if (input.search !== undefined && [...input.search].length > 100) throw new InvalidAdminContentInputError();
  if (input.exclude_post_id !== undefined && !/^[1-9][0-9]*$/u.test(input.exclude_post_id)) {
    throw new InvalidAdminContentInputError();
  }
  if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 50) {
    throw new InvalidAdminContentInputError();
  }
}

function toPermalinkRecord(post: AdminPostPage['items'][number], primaryLocale: string): PublishedPostRecord {
  const createdAt = new Date(post.created_at);
  const publishedAt = post.published_at ? new Date(post.published_at) : createdAt;
  if (Number.isNaN(createdAt.valueOf()) || Number.isNaN(publishedAt.valueOf())) {
    throw new InvalidAdminContentInputError();
  }
  return {
    id: post.id,
    authorUserId: post.author_user_id,
    authorSlug: '',
    postType: post.post_type,
    templateKey: post.template_key ?? 'default',
    sourceSiteId: post.site_id,
    locale: post.locale,
    primaryLocale,
    title: post.title,
    slug: post.slug,
    excerpt: post.excerpt ?? '',
    bodyMarkdown: post.body_markdown,
    categoryTermIds: post.category_term_ids,
    tagTermIds: post.tag_term_ids,
    primaryCategorySlug: '',
    publishedAt,
    createdAt,
    updatedAt: new Date(post.updated_at),
  };
}
