import type { PostEffectAuthorization } from '../admin-content/current-post-authorization.ts';
import type { Block, BlockTree, PublicBlockTree, BlockTypeDefinition, ReplaceBlocks } from '@platform/api-client';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleActor } from '../roles/types.ts';
import type { PoolClient } from 'pg';
import type { BlockConditionPreview } from './conditions.ts';

export type BlockNodeInput = ReplaceBlocks['blocks'][number];
export type BlockNode = BlockTree['blocks'][number];
export type BlockTreeResult = BlockTree;

export type BlockRegistrar = (scope: BlockRegistrationScope) => void;

export type BlockRegistrationScope = Readonly<{
  register_block(block: BlockTypeDefinition): BlockTypeDefinition;
}>;

export interface BlockCatalog {
  types(): readonly BlockTypeDefinition[];
  get(key: string): BlockTypeDefinition | undefined;
}

export interface ScopedBlockCatalog {
  withCatalog<T>(tenant: Pick<TenantContext, 'network_id' | 'site_id'>, operation: (catalog: BlockCatalog, client?: PoolClient) => Promise<T>,
    options?: Readonly<{ client?: PoolClient; siteLock?: 'share' | 'none' }>): Promise<T>;
}

export interface BlockRepository {
  get(tenant: TenantContext, postId: string, client?: PoolClient): Promise<BlockTreeResult>;
  getPublic(tenant: TenantContext, postId: string, client?: PoolClient): Promise<BlockTreeResult | undefined>;
  replace(tenant: TenantContext, postId: string, expectedRevision: string, blocks: readonly BlockNodeInput[], client: PoolClient | undefined, authorizeEffect: PostEffectAuthorization): Promise<BlockTreeResult>;
  postOwner(tenant: TenantContext, postId: string, client?: PoolClient): Promise<{ authorUserId: string; postType: string; status: string } | undefined>;
}

export interface BlockService {
  validateDraft(tenant: TenantContext, input: ReplaceBlocks, client?: PoolClient, postId?: string): Promise<ReplaceBlocks>;
  prepareDraft(tenant: TenantContext, actor: RoleActor, postId: string, input: ReplaceBlocks, client: PoolClient): Promise<ReplaceBlocks>;
  types(tenant: TenantContext): Promise<{ items: readonly BlockTypeDefinition[] }>;
  get(tenant: TenantContext, actor: RoleActor, postId: string): Promise<BlockTreeResult>;
  replace(tenant: TenantContext, actor: RoleActor, postId: string, input: ReplaceBlocks, signal?: AbortSignal): Promise<BlockTreeResult>;
  getPublic(tenant: TenantContext, postId: string, signal?: AbortSignal): Promise<PublicBlockTree>;
  preview(tenant: TenantContext, actor: RoleActor, postId: string, input: ReplaceBlocks, signal?: AbortSignal): Promise<BlockConditionPreview>;
}

export type BlockRenderSources = { expandPatterns?: (tenant: TenantContext, tree: BlockTree, client: PoolClient, signal?: AbortSignal) => Promise<BlockTree> };
