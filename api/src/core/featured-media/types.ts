import type { PoolClient } from 'pg';
import type { PostEffectAuthorization } from '../admin-content/current-post-authorization.ts';
import type { PostTypeDefinition } from '@platform/api-client';
import type { TransactionContext } from '../../database/pool.ts';
import type { RoleAction, RoleActor, RoleScope } from '../roles/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

export type FeaturedMediaPresentationMode = 'single' | 'gallery' | 'slideshow';

export type FeaturedMediaAsset = {
  id: string;
  mime_type: string;
  kind: 'image' | 'video';
  alt_text: string;
  content_url: string;
};

export type FeaturedMediaItem = {
  asset: FeaturedMediaAsset;
  poster: FeaturedMediaAsset | null;
  sort_order: number;
  caption: string;
  focal_point: { x: number; y: number } | null;
};

export type FeaturedMedia = {
  post_id: string;
  presentation_mode: FeaturedMediaPresentationMode;
  items: FeaturedMediaItem[];
  revision: string;
  created_at: string;
  updated_at: string;
};

export type FeaturedMediaItemInput = {
  asset_id: string;
  poster_asset_id: string | null;
  caption: string;
  focal_point: { x: number; y: number } | null;
};

export type ReplaceFeaturedMediaInput = {
  revision: string | null;
  presentation_mode: FeaturedMediaPresentationMode;
  items: FeaturedMediaItemInput[];
};

export type NormalizedFeaturedMediaItem = FeaturedMediaItemInput & { sort_order: number };
export type NormalizedFeaturedMediaInput = Omit<ReplaceFeaturedMediaInput, 'items'> & {
  items: NormalizedFeaturedMediaItem[];
};

export type FeaturedMediaPostOwner = {
  authorUserId: string;
  postType: string;
};

export type FeaturedMediaAssetRecord = Omit<FeaturedMediaAsset, 'kind' | 'content_url'>;

export interface FeaturedMediaRepository {
  get(tenant: TenantContext, postId: string): Promise<FeaturedMedia | null>;
  postOwner(tenant: TenantContext, postId: string, client?: PoolClient): Promise<FeaturedMediaPostOwner | undefined>;
  replace(
    tenant: TenantContext,
    postId: string,
    input: NormalizedFeaturedMediaInput,
    validateAssets: (assets: ReadonlyMap<string, FeaturedMediaAssetRecord>) => void,
    client: PoolClient,
    authorizeEffect: PostEffectAuthorization,
  ): Promise<FeaturedMedia>;
  delete(tenant: TenantContext, postId: string, revision: string, client: PoolClient, authorizeEffect: PostEffectAuthorization): Promise<void>;
}

export type FeaturedMediaPostTypeCatalog = {
  types(): readonly PostTypeDefinition[];
};

export type FeaturedMediaAuthorization = {
  allowed(
    actor: RoleActor,
    scope: RoleScope,
    capability: string,
    action: RoleAction,
    transactionContext?: TransactionContext,
    client?: PoolClient,
  ): Promise<boolean>;
};

export type FeaturedMediaHooks = {
  filterGet?(value: FeaturedMedia | null, tenant: TenantContext, actor: RoleActor, postId: string): Promise<FeaturedMedia | null>;
  filterBeforeSave?(value: NormalizedFeaturedMediaInput, tenant: TenantContext, actor: RoleActor, postId: string): Promise<NormalizedFeaturedMediaInput>;
  saved?(tenant: TenantContext, actor: RoleActor, media: FeaturedMedia): Promise<void>;
  deleted?(tenant: TenantContext, actor: RoleActor, postId: string): Promise<void>;
};

export type FeaturedMediaService = {
  get(tenant: TenantContext, actor: RoleActor, postId: string): Promise<FeaturedMedia | null>;
  replace(
    tenant: TenantContext,
    actor: RoleActor,
    postId: string,
    input: ReplaceFeaturedMediaInput,
    signal?: AbortSignal,
  ): Promise<FeaturedMedia>;
  delete(tenant: TenantContext, actor: RoleActor, postId: string, revision: string, signal?: AbortSignal): Promise<void>;
};
