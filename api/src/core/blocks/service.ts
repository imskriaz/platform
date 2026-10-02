import type { AdminTransactionRunner } from '../admin-content/types.ts';
import { withTransaction } from '../../database/pool.ts';
import { authorizeCurrentPostEffect } from '../admin-content/current-post-authorization.ts';
import type { BlockTree, BlockTypePage, ReplaceBlocks, PublicBlockTree } from '@platform/api-client';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleActor, RoleScope } from '../roles/types.ts';
import type { PostTypeCatalog, RoleAuthorization, SitePostTypeProvider } from '../admin-content/types.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';
import type { BlockCatalog, BlockRepository, BlockService, ScopedBlockCatalog } from './types.ts';
import { normalizeBlockTree, normalizeBlockContentForType } from './validation.ts';
import { BlockForbiddenError, BlockNotFoundError } from './errors.ts';

export class DefaultBlockService implements BlockService {
  private readonly runTransaction: AdminTransactionRunner;
  private readonly repository: BlockRepository;
  private readonly catalog: BlockCatalog;
  private readonly postTypes: PostTypeCatalog;
  private readonly roles: RoleAuthorization;
  private readonly hooks?: CoreHooks;
  private readonly sitePostTypes?: SitePostTypeProvider;
  private readonly scopedCatalog?: ScopedBlockCatalog;
  constructor(
    repository: BlockRepository,
    catalog: BlockCatalog,
    postTypes: PostTypeCatalog,
    roles: RoleAuthorization,
    hooks?: CoreHooks,
    sitePostTypes?: SitePostTypeProvider,
    scopedCatalog?: ScopedBlockCatalog,
    runTransaction: AdminTransactionRunner = withTransaction,
  ) {
    this.runTransaction = runTransaction;
    this.repository = repository;
    this.catalog = catalog;
    this.postTypes = postTypes;
    this.roles = roles;
    this.hooks = hooks;
    this.sitePostTypes = sitePostTypes;
    this.scopedCatalog = scopedCatalog;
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
      return this.withCatalog(tenant, async (catalog) => {
      const validated = normalizeBlockTree(input, catalog);
      const before = this.hooks ? await this.hooks.applyFilters('core.block.before_validate', validated, tenant, actor, postId, owner.postType) : validated;
      const normalized = normalizeBlockTree(before, catalog);
      await this.hooks?.doAction('core.block.validated', tenant, actor, postId, normalized);
      const saving = this.hooks ? await this.hooks.applyFilters('core.block.before_save', normalized, tenant, actor, postId, owner.postType) : normalized;
      const final = normalizeBlockTree(saving, catalog);
      return this.repository.replace(tenant, postId, input.revision, final.blocks, client, async (_client, locked) => authorize({ authorUserId: locked.author_user_id, postType: locked.post_type }));
      }, client);
    });
    await this.hooks?.doAction('core.block.saved', tenant, actor, postId, result);
    return result;
  }

  async getPublic(tenant: TenantContext, postId: string): Promise<PublicBlockTree> {
    const tree = await this.repository.getPublic(tenant, postId);
    if (!tree) throw new BlockNotFoundError();
    const content_mode = tree.blocks.length ? 'blocks' : 'markdown';
    const rendered = this.hooks ? await this.hooks.applyFilters('core.block.render', tree, tenant, postId) : tree;
    return this.withCatalog(tenant, async (catalog) => {
      const unavailable = new Set(rendered.blocks.filter((block) => {
        const definition = catalog.get(block.block_type);
        if (!definition) return true;
        if (definition.presentation) {
          try { normalizeBlockContentForType(block.content, definition); }
          catch { return true; }
        }
        return false;
      }).map(({ client_id }) => client_id));
      const children = new Map<string, string[]>();
      for (const block of rendered.blocks) if (block.parent_client_id) {
        const siblings = children.get(block.parent_client_id) ?? []; siblings.push(block.client_id); children.set(block.parent_client_id, siblings);
      }
      const pending = [...unavailable];
      for (let index = 0; index < pending.length; index += 1) for (const child of children.get(pending[index]!) ?? []) {
        if (!unavailable.has(child)) { unavailable.add(child); pending.push(child); }
      }
      return { ...rendered, content_mode, blocks: rendered.blocks.filter(({ client_id }) => !unavailable.has(client_id)) };
    });
  }

  private withCatalog<T>(tenant: TenantContext, operation: (catalog: BlockCatalog, client?: PoolClient) => Promise<T>, client?: PoolClient): Promise<T> {
    return this.scopedCatalog ? this.scopedCatalog.withCatalog(tenant, operation, client ? { client } : undefined) : operation(this.catalog, client);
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
