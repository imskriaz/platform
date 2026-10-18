import type { PoolClient } from 'pg';
import type { AdminRequestContext } from '../admin-control/types.ts';
import type { AdminTransactionRunner, PostTypeCatalog, RoleAuthorization, SitePostTypeProvider } from '../admin-content/types.ts';
import { authorizeCurrentPostEffect } from '../admin-content/current-post-authorization.ts';
import { withTransaction } from '../../database/pool.ts';
import type { BlockCatalog, BlockRepository, ScopedBlockCatalog } from './types.ts';
import { BlockForbiddenError, BlockNotFoundError } from './errors.ts';
import { normalizeBlockTree } from './validation.ts';
import { blockPatternId, blockPatternLocale, blockPatternRevision, validateBlockPatternInput } from './patterns-validation.ts';
import { InvalidBlockPatternError, BlockPatternNotFoundError, type BlockPatternRepository, type CreateBlockPatternInput, type UpdateBlockPatternInput } from './patterns-types.ts';

export type BlockAuthoringDependencies = {
  blocks: BlockRepository; roles: RoleAuthorization; postTypes: PostTypeCatalog; sitePostTypes?: SitePostTypeProvider; runTransaction?: AdminTransactionRunner;
};
export async function authorizedBlockAuthoring<T>(dependencies: BlockAuthoringDependencies, context: AdminRequestContext, postId: string, action: 'read' | 'edit' | 'publish', operation: (client: PoolClient) => Promise<T>): Promise<T> {
  if (!/^[1-9][0-9]{0,18}$/u.test(postId) || BigInt(postId) > 9_223_372_036_854_775_807n) throw new BlockNotFoundError();
  const tx = context.transactionContext;
  if (!tx || tx.networkId !== context.tenant.network_id || tx.siteId !== context.tenant.site_id || tx.userId !== context.actor.userId) throw new BlockForbiddenError();
  return (dependencies.runTransaction ?? withTransaction)({ ...tx, signal: context.signal ?? tx.signal }, async client => {
    const owner = await dependencies.blocks.postOwner(context.tenant, postId, client);
    if (!owner || owner.postType !== 'page') throw new BlockNotFoundError();
    await authorizeCurrentPostEffect(client, context.tenant, context.actor,
      { author_user_id: owner.authorUserId, post_type: owner.postType, status: owner.status }, action,
      dependencies.roles, dependencies.postTypes, dependencies.sitePostTypes, () => new BlockForbiddenError());
    const locked = (await client.query<{ author_user_id: string | null; post_type: string; status: string }>('SELECT author_user_id::TEXT,post_type,status FROM post WHERE id=$1::BIGINT FOR SHARE', [postId])).rows[0];
    if (!locked || locked.post_type !== 'page') throw new BlockNotFoundError();
    const definition = await authorizeCurrentPostEffect(client, context.tenant, context.actor,
      { author_user_id: locked.author_user_id ?? '', post_type: locked.post_type, status: locked.status }, action,
      dependencies.roles, dependencies.postTypes, dependencies.sitePostTypes, () => new BlockForbiddenError());
    if (!definition.editor_features.includes('editor')) throw new BlockForbiddenError();
    return operation(client);
  });
}
export class DefaultBlockPatternService {
  private readonly dependencies: BlockAuthoringDependencies & { repository: BlockPatternRepository; catalog: BlockCatalog; scopedCatalog?: ScopedBlockCatalog };
  constructor(dependencies: BlockAuthoringDependencies & { repository: BlockPatternRepository; catalog: BlockCatalog; scopedCatalog?: ScopedBlockCatalog }) { this.dependencies = dependencies; }
  list(context: AdminRequestContext, postId: string, locale: string, limit = 20, offset = 0) {
    blockPatternLocale(locale); pageBounds(limit, offset);
    return authorizedBlockAuthoring(this.dependencies, context, postId, 'read', client => this.dependencies.repository.list(client, context.tenant, locale, limit, offset));
  }
  get(context: AdminRequestContext, postId: string, id: string) {
    blockPatternId(id);
    return authorizedBlockAuthoring(this.dependencies, context, postId, 'read', async client => {
      const pattern = await this.dependencies.repository.get(client, context.tenant, id); if (!pattern) throw new BlockPatternNotFoundError(); return pattern;
    });
  }
  create(context: AdminRequestContext, postId: string, raw: CreateBlockPatternInput) {
    const input = validateBlockPatternInput(raw, true);
    return authorizedBlockAuthoring(this.dependencies, context, postId, 'edit', async client => {
      return this.dependencies.repository.create(client, context.tenant, context.actor.userId, input, async () => { input.blocks = await this.validate(client, context, input.blocks); });
    });
  }
  update(context: AdminRequestContext, postId: string, id: string, raw: UpdateBlockPatternInput) {
    blockPatternId(id); const input = validateBlockPatternInput(raw, false);
    return authorizedBlockAuthoring(this.dependencies, context, postId, 'edit', async client => {
      const current = await this.dependencies.repository.get(client, context.tenant, id, true); if (!current) throw new BlockPatternNotFoundError();
      input.blocks = await this.validate(client, context, input.blocks, current.blocks);
      return this.dependencies.repository.update(client, context.tenant, context.actor.userId, id, input);
    });
  }
  publish(context: AdminRequestContext, postId: string, id: string, revision: string) {
    blockPatternId(id); blockPatternRevision(revision);
    return authorizedBlockAuthoring(this.dependencies, context, postId, 'publish', async client => {
      const current = await this.dependencies.repository.get(client, context.tenant, id, true); if (!current) throw new BlockPatternNotFoundError();
      await this.validate(client, context, current.blocks);
      return this.dependencies.repository.publish(client, context.tenant, context.actor.userId, id, revision);
    });
  }
  remove(context: AdminRequestContext, postId: string, id: string, revision: string) {
    blockPatternId(id); blockPatternRevision(revision);
    return authorizedBlockAuthoring(this.dependencies, context, postId, 'edit', client => this.dependencies.repository.remove(client, context.tenant, id, revision));
  }
  private async validate(client: PoolClient, context: AdminRequestContext, blocks: CreateBlockPatternInput['blocks'], stored: CreateBlockPatternInput['blocks'] = []) {
    const operation = async (catalog: BlockCatalog) => normalizeBlockTree({ revision: 'A'.repeat(43), blocks }, catalog, stored).blocks;
    return this.dependencies.scopedCatalog ? this.dependencies.scopedCatalog.withCatalog(context.tenant, operation, { client }) : operation(this.dependencies.catalog);
  }
}
export function pageBounds(limit: number, offset: number): void {
  if (!Number.isInteger(limit) || limit < 1 || limit > 50 || !Number.isInteger(offset) || offset < 0 || offset > 100) throw new InvalidBlockPatternError('The authoring page is invalid.');
}
