import type { BlockTree, BlockTypePage, ReplaceBlocks } from '@platform/api-client';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleActor, RoleScope } from '../roles/types.ts';
import type { PostTypeCatalog, RoleAuthorization, SitePostTypeProvider } from '../admin-content/types.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';
import type { BlockCatalog, BlockRepository, BlockService } from './types.ts';
import { normalizeBlockTree } from './validation.ts';
import { BlockForbiddenError, BlockNotFoundError } from './errors.ts';

export class DefaultBlockService implements BlockService {
  private readonly repository: BlockRepository;
  private readonly catalog: BlockCatalog;
  private readonly postTypes: PostTypeCatalog;
  private readonly roles: RoleAuthorization;
  private readonly hooks?: CoreHooks;
  private readonly sitePostTypes?: SitePostTypeProvider;
  constructor(
    repository: BlockRepository,
    catalog: BlockCatalog,
    postTypes: PostTypeCatalog,
    roles: RoleAuthorization,
    hooks?: CoreHooks,
    sitePostTypes?: SitePostTypeProvider,
  ) {
    this.repository = repository;
    this.catalog = catalog;
    this.postTypes = postTypes;
    this.roles = roles;
    this.hooks = hooks;
    this.sitePostTypes = sitePostTypes;
  }

  async types(): Promise<BlockTypePage> {
    const result = { items: [...this.catalog.types()] };
    return this.hooks ? this.hooks.applyFilters('core.block.types', result) : result;
  }

  async get(tenant: TenantContext, actor: RoleActor, postId: string): Promise<BlockTree> {
    const owner = await this.authorizePost(tenant, actor, postId, 'read');
    const tree = await this.repository.get(tenant, postId);
    return this.hooks ? this.hooks.applyFilters('core.block.tree', tree, tenant, actor, postId, owner.postType) : tree;
  }

  async replace(tenant: TenantContext, actor: RoleActor, postId: string, input: ReplaceBlocks): Promise<BlockTree> {
    const owner = await this.authorizePost(tenant, actor, postId, 'edit');
    const validated = normalizeBlockTree(input, this.catalog);
    const before = this.hooks ? await this.hooks.applyFilters('core.block.before_validate', validated, tenant, actor, postId, owner.postType) : validated;
    const normalized = normalizeBlockTree(before, this.catalog);
    await this.hooks?.doAction('core.block.validated', tenant, actor, postId, normalized);
    const saving = this.hooks ? await this.hooks.applyFilters('core.block.before_save', normalized, tenant, actor, postId, owner.postType) : normalized;
    const result = await this.repository.replace(tenant, postId, input.revision, saving.blocks);
    await this.hooks?.doAction('core.block.saved', tenant, actor, postId, result);
    return result;
  }

  async getPublic(tenant: TenantContext, postId: string): Promise<BlockTree> {
    const tree = await this.repository.getPublic(tenant, postId);
    if (!tree) throw new BlockNotFoundError();
    return this.hooks ? this.hooks.applyFilters('core.block.render', tree, tenant, postId) : tree;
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
