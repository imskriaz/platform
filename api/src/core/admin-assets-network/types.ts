import type {
  AdminAssetPage,
  PlatformNetworkPage,
  PlatformSitePage,
} from '@platform/api-client';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

export type AssetListInput = {
  kind?: 'all' | 'image' | 'video' | 'file';
  status?: 'active' | 'deleted';
  search?: string;
  limit: number;
  offset: number;
};

export type AssetKind = 'image' | 'video' | 'file';
export type AdminAsset = Omit<AdminAssetPage['items'][number], 'kind'> & { kind: AssetKind };
export type AssetPage = Omit<AdminAssetPage, 'items'> & { items: AdminAsset[] };

export type AssetActor = {
  userId: string;
  platformAdmin: boolean;
  networkAdmin: boolean;
  siteAdmin: boolean;
};

export type AssetListRepository = {
  list(client: PoolClient, tenant: TenantContext, input: AssetListInput): Promise<AssetPage>;
  active(client: PoolClient, tenant: TenantContext, assetId: string, includePresentationLogo?: boolean): Promise<AssetMetadata | undefined>;
};

export type AssetUploadInput = {
  file_name: string;
  declared_type: string;
  alt_text: string;
  content: Buffer;
};

export type AssetMetadataInput = {
  file_name: string;
  alt_text: string;
  revision: string;
};

export type AssetStateInput = {
  status: 'active' | 'deleted';
  items: Array<{ id: string; revision: string }>;
};

export type AssetMutationRepository = AssetListRepository & {
  create(client: PoolClient, tenant: TenantContext, actor: AssetActor, input: AssetUploadInput, metadata: StoredAsset): Promise<AssetMetadata>;
  finalizeUpload(client: PoolClient, tenant: TenantContext, assetId: string, objectKey: string): Promise<AssetMetadata>;
  get(client: PoolClient, tenant: TenantContext, assetId: string): Promise<AssetMetadata | undefined>;
  updateMetadata(client: PoolClient, tenant: TenantContext, assetId: string, input: AssetMetadataInput): Promise<AssetMetadata>;
  changeState(client: PoolClient, tenant: TenantContext, input: AssetStateInput, validate: (items: AssetMetadata[]) => Promise<void>): Promise<{ updated: number }>;
  beginPurge(
    client: PoolClient,
    tenant: TenantContext,
    assetId: string,
    revision: string,
  ): Promise<{ object_key: string }>;
  completePurge(client: PoolClient, tenant: TenantContext, assetId: string, objectKey: string): Promise<void>;
};

export type StoredAsset = { object_key: string; size_bytes: number; checksum_sha256: string; mime_type: string };

export type AssetMetadata = AdminAsset & {
  object_key: string;
  checksum_sha256: string;
  purge_started_at: string | null;
};

export type AssetObjectStore = {
  open(objectKey: string): Promise<Buffer>;
  openStream?: (objectKey: string, range?: { start: number; end: number }) => Promise<NodeJS.ReadableStream>;
  stat?: (objectKey: string) => Promise<{ size: number }>;
  verify?: (objectKey: string, size: number, checksum: string, signal?: AbortSignal) => Promise<boolean>;
};

export type AssetMutationObjectStore = AssetObjectStore & {
  put(networkId: string, siteId: string, content: Buffer, objectKey?: string, signal?: AbortSignal): Promise<{ object_key: string; size_bytes: number; checksum_sha256: string }>;
  exists(objectKey: string): Promise<boolean>;
  remove(objectKey: string): Promise<void>;
};

export type NetworkSiteListInput = {
  limit: number;
  offset: number;
  search?: string;
  network_id?: string;
  eligible_parent_for?: string;
};

export type NetworkSiteActor = {
  userId: string;
  platformAdmin: boolean;
  networkAdmin: boolean;
};

export type NetworkSiteRepository = {
  networks(client: PoolClient, input: NetworkSiteListInput): Promise<PlatformNetworkPage>;
  sites(client: PoolClient, input: NetworkSiteListInput): Promise<PlatformSitePage>;
};

export type TransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export type AdminAssetsNetworkTenant = Pick<TenantContext, 'network_id' | 'site_id'>;
