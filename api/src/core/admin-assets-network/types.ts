import type {
  AdminAssetPage,
  PlatformNetworkPage,
  PlatformSitePage,
} from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

export type AssetListInput = {
  kind?: 'all' | 'image' | 'file';
  status?: 'active' | 'deleted';
  search?: string;
  limit: number;
  offset: number;
};

export type AssetActor = {
  userId: string;
  platformAdmin: boolean;
  networkAdmin: boolean;
  siteAdmin: boolean;
};

export type AssetListRepository = {
  list(client: PoolClient, tenant: TenantContext, input: AssetListInput): Promise<AdminAssetPage>;
  active(client: PoolClient, tenant: TenantContext, assetId: string): Promise<AssetMetadata | undefined>;
};

export type AssetMetadata = AdminAssetPage['items'][number] & {
  object_key: string;
};

export type AssetObjectStore = {
  open(objectKey: string): Promise<Buffer>;
};

export type NetworkSiteListInput = {
  limit: number;
  offset: number;
  search?: string;
  network_id?: string;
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
