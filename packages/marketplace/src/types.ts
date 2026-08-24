export type MarketplaceTransactionContext = {
  networkId?: string;
  siteId?: string;
  userId?: string;
  platformAdmin?: boolean;
  networkAdmin?: boolean;
  authentication?: boolean;
  sessionTokenHash?: string;
};

export type MarketplaceDatabaseClient = {
  query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[]; rowCount?: number | null }>;
};

export type MarketplaceActor = {
  user_id: string;
  network_id: string;
  site_id: string;
  platform_admin: boolean;
  network_admin: boolean;
};

export type MarketplacePackage = {
  id: string;
  package_key: string;
  slug: string;
  package_type: 'module' | 'theme';
  owner_user_id: string;
  owner_name: string;
  name: string;
  summary: string;
  description: string;
  status: 'draft' | 'pending_review' | 'published' | 'rejected' | 'suspended';
  latest_version?: string;
  latest_release_id?: string;
  review_release_id?: string;
  review_release_version?: string;
  updated_at: string;
};

export type MarketplacePage = {
  items: readonly MarketplacePackage[];
  page: { limit: number; offset: number; total: number };
};

export type MarketplaceQuery = {
  type?: 'module' | 'theme';
  search?: string;
  status?: MarketplacePackage['status'];
  owner_user_id?: string;
  limit: number;
  offset: number;
};

export type MarketplaceRelease = {
  id: string;
  package_id: string;
  version: string;
  source_provider: 'upload' | 'github' | 'svn';
  artifact_sha256: string;
  artifact_size: number;
  manifest: MarketplaceManifest;
  status: 'submitted' | 'approved' | 'rejected' | 'quarantined';
  review_note?: string;
  submitted_at: string;
  reviewed_at?: string;
};

export interface MarketplaceRepository {
  public_list(query: MarketplaceQuery): Promise<MarketplacePage>;
  public_get(slug: string): Promise<MarketplacePackage | undefined>;
  public_release(slug: string, releaseId?: string): Promise<MarketplaceInstallCandidate | undefined>;
  admin_list(query: MarketplaceQuery, context: MarketplaceTransactionContext): Promise<MarketplacePage>;
  create_package(actor: MarketplaceActor, input: Pick<MarketplacePackage, 'package_key' | 'slug' | 'package_type' | 'name' | 'summary' | 'description'>, context: MarketplaceTransactionContext): Promise<MarketplacePackage>;
  create_release(actor: MarketplaceActor, slug: string, manifest: MarketplaceManifest, artifact: StoredMarketplaceArtifact, context: MarketplaceTransactionContext): Promise<MarketplaceRelease>;
  review(actor: MarketplaceActor, releaseId: string, decision: 'approved' | 'rejected', note: string, context: MarketplaceTransactionContext): Promise<MarketplaceRelease>;
}

export type MarketplaceAuthorizer = {
  can_submit(actor: MarketplaceActor): Promise<boolean>;
  can_manage(actor: MarketplaceActor, action: 'view' | 'review' | 'install' | 'suspend'): Promise<boolean>;
};

export type MarketplaceSubmitterEligibility = {
  eligible(actor: MarketplaceActor): Promise<boolean>;
};

export type MarketplaceTransactionRunner = <T>(context: MarketplaceTransactionContext, operation: (client: MarketplaceDatabaseClient) => Promise<T>) => Promise<T>;
import type {
  MarketplaceArtifactStore,
  MarketplaceInstallCandidate,
  MarketplaceManifest,
  StoredMarketplaceArtifact,
} from '@alumnicommons/marketplace-client';
