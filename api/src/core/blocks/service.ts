import type { AdminTransactionRunner } from '../admin-content/types.ts';
import { parseBlockMetadata } from '@platform/extensions';
import { withTransaction } from '../../database/pool.ts';
import { authorizeCurrentPostEffect } from '../admin-content/current-post-authorization.ts';
import type { BlockTree, BlockTypePage, ReplaceBlocks, PublicBlockTree } from '@platform/api-client';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleActor, RoleScope } from '../roles/types.ts';
import type { PostTypeCatalog, RoleAuthorization, SitePostTypeProvider } from '../admin-content/types.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';
import type { BlockCatalog, BlockRepository, BlockService, ScopedBlockCatalog, BlockRenderSources } from './types.ts';
import { normalizeBlockTree, normalizeBlockContentForType, normalizeBlockConditions } from './validation.ts';
import { BlockForbiddenError, BlockNotFoundError, BlockRevisionConflictError } from './errors.ts';
import { resolveBlockConditions, publicConditionBlocks, type BlockConditionPreview } from './conditions.ts';

export class DefaultBlockService implements BlockService {
  private readonly runTransaction: AdminTransactionRunner;
  private readonly repository: BlockRepository;
  private readonly catalog: BlockCatalog;
  private readonly postTypes: PostTypeCatalog;
  private readonly roles: RoleAuthorization;
  private readonly hooks?: CoreHooks;
  private readonly sitePostTypes?: SitePostTypeProvider;
  private readonly scopedCatalog?: ScopedBlockCatalog;
  private readonly renderSources?: BlockRenderSources;
  constructor(
    repository: BlockRepository,
    catalog: BlockCatalog,
    postTypes: PostTypeCatalog,
    roles: RoleAuthorization,
    hooks?: CoreHooks,
    sitePostTypes?: SitePostTypeProvider,
    scopedCatalog?: ScopedBlockCatalog,
    runTransaction: AdminTransactionRunner = withTransaction,
    renderSources?: BlockRenderSources,
  ) {
    this.runTransaction = runTransaction;
    this.repository = repository;
    this.catalog = catalog;
    this.postTypes = postTypes;
    this.roles = roles;
    this.hooks = hooks;
    this.sitePostTypes = sitePostTypes;
    this.scopedCatalog = scopedCatalog;
    this.renderSources = renderSources;
  }

  async types(tenant: TenantContext): Promise<BlockTypePage> {
    return this.withCatalog(tenant, async (catalog) => {
      const result = { items: [...catalog.types()] };
      const filtered = this.hooks ? await this.hooks.applyFilters('core.block.types', result) : result;
      // Trusted filters may change presentation/order, never revive a
      // contribution excluded by activation or installation generation.
      return { items: filtered.items.flatMap((item) => {
        const registered = catalog.get(item.key);
        return registered ? [registered.presentation ? registered : item] : [];
      }) };
    });
  }

  async get(tenant: TenantContext, actor: RoleActor, postId: string): Promise<BlockTree> {
    const owner = await this.authorizePost(tenant, actor, postId, 'read');
    const tree = await this.repository.get(tenant, postId);
    return this.hooks ? this.hooks.applyFilters('core.block.tree', tree, tenant, actor, postId, owner.postType) : tree;
  }

  async replace(tenant: TenantContext, actor: RoleActor, postId: string, input: ReplaceBlocks, signal?: AbortSignal): Promise<BlockTree> {
    const result = await this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, signal }, async (client) => {
      const owner = await this.repository.postOwner(tenant, postId, client);
      if (!owner) throw new BlockNotFoundError();
      const authorize = async (locked: { authorUserId: string; postType: string }) => {
        if (locked.postType !== owner.postType) throw new BlockNotFoundError();
        await authorizeCurrentPostEffect(client, tenant, actor, { author_user_id: locked.authorUserId, post_type: locked.postType }, 'edit', this.roles, this.postTypes, this.sitePostTypes, () => new BlockForbiddenError());
      };
      await authorize(owner);
      const final = await this.prepareDraft(tenant, actor, postId, input, client);
      return this.repository.replace(tenant, postId, input.revision, final.blocks, client, async (_client, locked) => authorize({ authorUserId: locked.author_user_id, postType: locked.post_type }));
    });
    await this.hooks?.doAction('core.block.saved', tenant, actor, postId, result);
    return result;
  }

  async validateDraft(tenant: TenantContext, input: ReplaceBlocks, client?: PoolClient, postId?: string): Promise<ReplaceBlocks> {
    return this.withCatalog(tenant, async (catalog) => normalizeBlockTree(input, catalog, postId ? (await this.repository.get(tenant, postId, client)).blocks : []), client);
  }

  async prepareDraft(tenant: TenantContext, actor: RoleActor, postId: string, input: ReplaceBlocks, client: PoolClient): Promise<ReplaceBlocks> {
    const owner = await this.repository.postOwner(tenant, postId, client);
    if (!owner) throw new BlockNotFoundError();
    return this.withCatalog(tenant, async (catalog) => {
      const stored = (await this.repository.get(tenant, postId, client)).blocks;
      const validated = normalizeBlockTree(input, catalog, stored);
      const before = this.hooks ? await this.hooks.applyFilters('core.block.before_validate', validated, tenant, actor, postId, owner.postType) : validated;
      const normalized = normalizeBlockTree(before, catalog, stored);
      await this.hooks?.doAction('core.block.validated', tenant, actor, postId, normalized);
      const saving = this.hooks ? await this.hooks.applyFilters('core.block.before_save', normalized, tenant, actor, postId, owner.postType) : normalized;
      return normalizeBlockTree(saving, catalog, stored);
    }, client);
  }

  async getPublic(tenant: TenantContext, postId: string, signal?: AbortSignal): Promise<PublicBlockTree> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, signal, isolation: 'repeatable-read' }, async (client) => {
    const tree = await this.repository.getPublic(tenant, postId, client);
    if (!tree) throw new BlockNotFoundError();
    const content_mode = tree.blocks.length ? 'blocks' : 'markdown';
    const expanded = this.renderSources?.expandPatterns ? await this.renderSources.expandPatterns(tenant, tree, client, signal) : tree;
    const rendered = this.hooks ? await this.hooks.applyFilters('core.block.render', expanded, tenant, postId) : expanded;
    return this.withCatalog(tenant, async (catalog) => {
      const unsafe = new Set<string>();
      const blocks = rendered.blocks.flatMap((block) => {
        const definition = catalog.get(block.block_type);
        try {
          const metadata = parseBlockMetadata(block.metadata);
          if (!definition) {
            // Keep structure and Core visibility, never unavailable Plugin values.
            const content: Record<string, unknown> = block.content.conditions === undefined ? {} : { conditions: normalizeBlockConditions(block.content.conditions) };
            return [{ ...block, content, metadata }];
          }
          normalizeBlockContentForType(block.content, definition);
          return [{ ...block, metadata }];
        } catch {
          unsafe.add(block.client_id);
          return [];
        }
      });
      const children = new Map<string, string[]>();
      for (const block of rendered.blocks) if (block.parent_client_id) {
        const siblings = children.get(block.parent_client_id) ?? []; siblings.push(block.client_id); children.set(block.parent_client_id, siblings);
      }
      const pending = [...unsafe];
      for (let index = 0; index < pending.length; index += 1) for (const child of children.get(pending[index]!) ?? []) {
        if (!unsafe.has(child)) { unsafe.add(child); pending.push(child); }
      }
      const safeBlocks = blocks.filter(({ client_id }) => !unsafe.has(client_id));
      const conditions = await resolveBlockConditions(client, postId, safeBlocks);
      return { ...rendered, content_mode, blocks: publicConditionBlocks(safeBlocks, conditions) };
    // Visibility is read from this snapshot; a late row lock conflicts with concurrent Site edits.
    }, client, 'none');
    });
  }

  async preview(tenant: TenantContext, actor: RoleActor, postId: string, input: ReplaceBlocks, signal?: AbortSignal): Promise<BlockConditionPreview> {
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, signal, isolation: 'repeatable-read' }, async (client) => {
      const owner = await this.repository.postOwner(tenant, postId, client);
      if (!owner) throw new BlockNotFoundError();
      await authorizeCurrentPostEffect(client, tenant, actor, { author_user_id: owner.authorUserId, post_type: owner.postType }, 'edit', this.roles, this.postTypes, this.sitePostTypes, () => new BlockForbiddenError());
      const stored = await this.repository.get(tenant, postId, client);
      if (stored.revision !== input.revision) throw new BlockRevisionConflictError();
      return this.withCatalog(tenant, async (catalog) => {
        const draft = normalizeBlockTree(input, catalog, stored.blocks);
        const tree: BlockTree = { ...stored, blocks: draft.blocks };
        const expanded = this.renderSources?.expandPatterns ? await this.renderSources.expandPatterns(tenant, tree, client, signal) : tree;
        signal?.throwIfAborted();
        const conditions = await resolveBlockConditions(client, postId, expanded.blocks);
        signal?.throwIfAborted();
        return { post_id: postId, revision: input.revision, source_revision: conditions.sourceRevision,
          visible_client_ids: [...conditions.visible], unavailable_client_ids: [...conditions.unavailable], rendered_blocks: publicConditionBlocks(expanded.blocks, conditions) };
      }, client);
    });
  }

  private withCatalog<T>(tenant: TenantContext, operation: (catalog: BlockCatalog, client?: PoolClient) => Promise<T>, client?: PoolClient, siteLock: 'share' | 'none' = 'share'): Promise<T> {
    return this.scopedCatalog ? this.scopedCatalog.withCatalog(tenant, operation, { client, siteLock }) : operation(this.catalog, client);
  }

  private async authorizePost(tenant: TenantContext, actor: RoleActor, postId: string, mode: 'read' | 'edit') {
    if (!/^[1-9][0-9]*$/u.test(postId)) throw new BlockNotFoundError();
    const owner = await this.repository.postOwner(tenant, postId);
    if (!owner) throw new BlockNotFoundError();
    const definitions = this.sitePostTypes ? await this.sitePostTypes.effectiveTypes(tenant) : this.postTypes.types();
    const definition = definitions.find((candidate) => candidate.key === owner.postType);
    if (!definition) throw new BlockNotFoundError();
    const scope: RoleScope = { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id };
    const ownAction = mode === 'read' ? 'read_own' : 'edit_own';
    const othersAction = mode === 'read' ? 'read_others' : 'edit_others';
    const [own, others] = await Promise.all([
      this.roles.allowed(actor, scope, definition.capability_key, ownAction),
      this.roles.allowed(actor, scope, definition.capability_key, othersAction),
    ]);
    if (!own && !others) throw new BlockForbiddenError();
    if (own && owner.authorUserId === actor.userId) return owner;
    if (others) return owner;
    throw new BlockForbiddenError();
  }
}
