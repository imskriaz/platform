import type {
  LanguageInstallCandidate, LanguageManifest, PluginInstallCandidate, PluginManifest,
  MarketplaceReleaseAttestation, StoredMarketplaceArtifact, ThemeInstallCandidate, ThemeManifest,
} from '@platform/marketplace-client';

export type MarketplaceTransactionContext = { networkId?: string; siteId?: string; userId?: string; platformAdmin?: boolean; networkAdmin?: boolean; authentication?: boolean; sessionTokenHash?: string };
export type MarketplaceDatabaseClient = { query<Row = Record<string, unknown>>(sql: string, values?: readonly unknown[]): Promise<{ rows: Row[]; rowCount?: number | null }> };
export type MarketplaceActor = { user_id: string; network_id: string; site_id: string; platform_admin: boolean; network_admin: boolean };
export type MarketplaceStatus = 'draft' | 'pending_review' | 'published' | 'rejected' | 'suspended';
export type MarketplaceReleaseStatus = 'submitted' | 'approved' | 'rejected' | 'quarantined';

type MarketplaceReleaseChannels = { stable_version?: string | null; stable_release_id?: string | null; beta_version?: string | null; beta_release_id?: string | null; review_release_id?: string | null; review_release_version?: string | null };
export type PluginMarketplaceEntry = { id: string; plugin_key: string; slug: string; owner_user_id: string; owner_name: string; name: string; summary: string; description: string; status: MarketplaceStatus; updated_at: string } & MarketplaceReleaseChannels;
export type ThemeMarketplaceEntry = { id: string; theme_key: string; slug: string; owner_user_id: string; owner_name: string; name: string; summary: string; description: string; status: MarketplaceStatus; updated_at: string } & MarketplaceReleaseChannels;
export type LanguageMarketplaceEntry = { id: string; language_key: string; slug: string; owner_user_id: string; owner_name: string; name: string; summary: string; description: string; locale: string; flag_emoji: string; status: MarketplaceStatus; updated_at: string } & MarketplaceReleaseChannels;
export type PluginMarketplacePage = { items: readonly PluginMarketplaceEntry[]; page: { limit: number; offset: number; total: number } };
export type ThemeMarketplacePage = { items: readonly ThemeMarketplaceEntry[]; page: { limit: number; offset: number; total: number } };
export type LanguageMarketplacePage = { items: readonly LanguageMarketplaceEntry[]; page: { limit: number; offset: number; total: number } };
export type PluginMarketplaceQuery = { search?: string; status?: MarketplaceStatus; owner_user_id?: string; limit: number; offset: number };
export type ThemeMarketplaceQuery = { search?: string; status?: MarketplaceStatus; owner_user_id?: string; limit: number; offset: number };
export type LanguageMarketplaceQuery = { search?: string; status?: MarketplaceStatus; owner_user_id?: string; limit: number; offset: number };
export type PluginMarketplaceRelease = { id: string; plugin_id: string; version: string; source_provider: 'upload' | 'github' | 'svn'; artifact_sha256: string; artifact_size: number; attestation_key_id?: string; attestation_signature?: string; manifest: PluginManifest; status: MarketplaceReleaseStatus; review_note?: string; submitted_at: string; reviewed_at?: string };
export type ThemeMarketplaceRelease = { id: string; theme_id: string; version: string; source_provider: 'upload' | 'github' | 'svn'; artifact_sha256: string; artifact_size: number; attestation_key_id?: string; attestation_signature?: string; manifest: ThemeManifest; status: MarketplaceReleaseStatus; review_note?: string; submitted_at: string; reviewed_at?: string };
export type LanguageMarketplaceRelease = { id: string; language_id: string; version: string; source_provider: 'upload' | 'github' | 'svn'; artifact_sha256: string; artifact_size: number; attestation_key_id?: string; attestation_signature?: string; manifest: LanguageManifest; status: MarketplaceReleaseStatus; review_note?: string; submitted_at: string; reviewed_at?: string };
export type MarketplaceInstallArtifact = { artifact_object_key: string; artifact_sha256: string };
export type MarketplaceTransactionRunner = <T>(context: MarketplaceTransactionContext, operation: (client: MarketplaceDatabaseClient) => Promise<T>) => Promise<T>;
export type MarketplaceAuthorizer = { can_submit(actor: MarketplaceActor): Promise<boolean>; can_manage(actor: MarketplaceActor, action: 'view' | 'review' | 'install' | 'suspend'): Promise<boolean> };
export type MarketplaceSubmitterEligibility = { eligible(actor: MarketplaceActor): Promise<boolean> };
export type MarketplaceReleaseTarget = { id: string; key: string; owner_user_id: string; locale?: string; flag_emoji?: string };

export interface PluginMarketplaceRepository {
  public_list(query: PluginMarketplaceQuery): Promise<PluginMarketplacePage>;
  public_get(slug: string): Promise<PluginMarketplaceEntry | undefined>;
  public_release(slug: string, releaseId?: string): Promise<PluginInstallCandidate | undefined>;
  public_dependency(key: string, version: string): Promise<(PluginInstallCandidate & { marketplace_slug: string }) | undefined>;
  admin_list(query: PluginMarketplaceQuery, context: MarketplaceTransactionContext): Promise<PluginMarketplacePage>;
  create(actor: MarketplaceActor, input: Pick<PluginMarketplaceEntry, 'plugin_key' | 'slug' | 'name' | 'summary' | 'description'>, context: MarketplaceTransactionContext): Promise<PluginMarketplaceEntry>;
  release_target(actor: MarketplaceActor, slug: string, context: MarketplaceTransactionContext): Promise<MarketplaceReleaseTarget>;
  create_release(actor: MarketplaceActor, slug: string, manifest: PluginManifest, artifact: StoredMarketplaceArtifact, attestation: MarketplaceReleaseAttestation, context: MarketplaceTransactionContext): Promise<PluginMarketplaceRelease>;
  review(actor: MarketplaceActor, releaseId: string, decision: 'approved' | 'rejected', note: string, context: MarketplaceTransactionContext): Promise<PluginMarketplaceRelease>;
}
export interface ThemeMarketplaceRepository {
  public_list(query: ThemeMarketplaceQuery): Promise<ThemeMarketplacePage>;
  public_get(slug: string): Promise<ThemeMarketplaceEntry | undefined>;
  public_release(slug: string, releaseId?: string): Promise<ThemeInstallCandidate | undefined>;
  public_dependency(key: string, version: string): Promise<(ThemeInstallCandidate & { marketplace_slug: string }) | undefined>;
  admin_list(query: ThemeMarketplaceQuery, context: MarketplaceTransactionContext): Promise<ThemeMarketplacePage>;
  create(actor: MarketplaceActor, input: Pick<ThemeMarketplaceEntry, 'theme_key' | 'slug' | 'name' | 'summary' | 'description'>, context: MarketplaceTransactionContext): Promise<ThemeMarketplaceEntry>;
  release_target(actor: MarketplaceActor, slug: string, context: MarketplaceTransactionContext): Promise<MarketplaceReleaseTarget>;
  create_release(actor: MarketplaceActor, slug: string, manifest: ThemeManifest, artifact: StoredMarketplaceArtifact, attestation: MarketplaceReleaseAttestation, context: MarketplaceTransactionContext): Promise<ThemeMarketplaceRelease>;
  review(actor: MarketplaceActor, releaseId: string, decision: 'approved' | 'rejected', note: string, context: MarketplaceTransactionContext): Promise<ThemeMarketplaceRelease>;
}
export interface LanguageMarketplaceRepository {
  public_list(query: LanguageMarketplaceQuery): Promise<LanguageMarketplacePage>;
  public_get(slug: string): Promise<LanguageMarketplaceEntry | undefined>;
  public_release(slug: string, releaseId?: string): Promise<LanguageInstallCandidate | undefined>;
  public_dependency(key: string, version: string): Promise<(LanguageInstallCandidate & { marketplace_slug: string }) | undefined>;
  admin_list(query: LanguageMarketplaceQuery, context: MarketplaceTransactionContext): Promise<LanguageMarketplacePage>;
  create(actor: MarketplaceActor, input: Pick<LanguageMarketplaceEntry, 'language_key' | 'slug' | 'name' | 'summary' | 'description' | 'locale' | 'flag_emoji'>, context: MarketplaceTransactionContext): Promise<LanguageMarketplaceEntry>;
  release_target(actor: MarketplaceActor, slug: string, context: MarketplaceTransactionContext): Promise<MarketplaceReleaseTarget>;
  create_release(actor: MarketplaceActor, slug: string, manifest: LanguageManifest, artifact: StoredMarketplaceArtifact, attestation: MarketplaceReleaseAttestation, context: MarketplaceTransactionContext): Promise<LanguageMarketplaceRelease>;
  review(actor: MarketplaceActor, releaseId: string, decision: 'approved' | 'rejected', note: string, context: MarketplaceTransactionContext): Promise<LanguageMarketplaceRelease>;
}
