import type { Block, BlockTree, BlockTypeDefinition, ReplaceBlocks } from '@alumnicommons/api-client';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleActor } from '../roles/types.ts';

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

export interface BlockRepository {
  get(tenant: TenantContext, postId: string): Promise<BlockTreeResult>;
  getPublic(tenant: TenantContext, postId: string): Promise<BlockTreeResult | undefined>;
  replace(tenant: TenantContext, postId: string, expectedRevision: string, blocks: readonly BlockNodeInput[]): Promise<BlockTreeResult>;
  postOwner(tenant: TenantContext, postId: string): Promise<{ authorUserId: string; postType: string; status: string } | undefined>;
}

export interface BlockService {
  types(): Promise<{ items: readonly BlockTypeDefinition[] }>;
  get(tenant: TenantContext, actor: RoleActor, postId: string): Promise<BlockTreeResult>;
  replace(tenant: TenantContext, actor: RoleActor, postId: string, input: ReplaceBlocks): Promise<BlockTreeResult>;
  getPublic(tenant: TenantContext, postId: string): Promise<BlockTreeResult>;
}
