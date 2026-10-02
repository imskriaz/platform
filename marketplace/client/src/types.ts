import type { LanguageManifest, PluginManifest, ThemeManifest } from '@platform/extensions';
export type MarketplaceScope = 'platform' | 'network' | 'site';

export type { LanguageManifest, PluginManifest, ThemeManifest } from '@platform/extensions';

export type StoredMarketplaceArtifact = {
  object_key: string;
  sha256: string;
  size: number;
  created: boolean;
};

export type MarketplaceReleaseAuthority = 'plugin' | 'theme' | 'language';

export type MarketplaceReleaseAttestation = {
  attestation_key_id: string;
  attestation_signature: string;
};

export type MarketplaceReleaseAttestationInput = {
  authority: MarketplaceReleaseAuthority;
  extension_key: string;
  version: string;
  artifact_sha256: string;
  artifact_size: number;
  manifest: PluginManifest | ThemeManifest | LanguageManifest;
};

export type MarketplaceReleaseSigner = {
  sign(input: MarketplaceReleaseAttestationInput): MarketplaceReleaseAttestation;
};

export type MarketplaceReleaseVerifier = {
  verify(input: MarketplaceReleaseAttestationInput, attestation: MarketplaceReleaseAttestation): boolean;
};

export type PluginArtifactInstallCandidate = {
  release_id: string;
  plugin_id: string;
  plugin_key: string;
  version: string;
  artifact_object_key: string;
  artifact_sha256: string;
  manifest: PluginManifest;
};

export type PluginInstallCandidate = PluginArtifactInstallCandidate & MarketplaceVerifiedRelease;

export type ThemeArtifactInstallCandidate = {
  release_id: string;
  theme_id: string;
  theme_key: string;
  version: string;
  artifact_object_key: string;
  artifact_sha256: string;
  manifest: ThemeManifest;
};

export type ThemeInstallCandidate = ThemeArtifactInstallCandidate & MarketplaceVerifiedRelease;

export type LanguageArtifactInstallCandidate = {
  release_id: string;
  language_id: string;
  language_key: string;
  version: string;
  artifact_object_key: string;
  artifact_sha256: string;
  manifest: LanguageManifest;
};

export type LanguageInstallCandidate = LanguageArtifactInstallCandidate & MarketplaceVerifiedRelease;

type MarketplaceVerifiedRelease = MarketplaceReleaseAttestation & {
  artifact_size: number;
};

export interface ArchiveExtractionBudget {
  reserveExpandedBytes(identity: string, bytes: number): void;
}

/** Host infrastructure only; downloaded packages never receive this control. */
export interface ArtifactStorageControl {
  retainRuntimeRelease?(releasePath: string): Promise<void>;
  withReservation<T>(bytes: number, entries: number, operation: (assertActive: () => void) => Promise<T>): Promise<T>;
  withPin<T>(operation: () => Promise<T>): Promise<T>;
}

export interface PluginArtifactStore {
  retainRuntimeRelease?(releasePath: string): Promise<void>;
  withPin?<T>(operation: () => Promise<T>): Promise<T>;
  put(content: Buffer): Promise<StoredMarketplaceArtifact>;
  read(objectKey: string): Promise<Buffer>;
  remove(objectKey: string): Promise<void>;
  prepareInstallation(candidate: PluginArtifactInstallCandidate, budget?: ArchiveExtractionBudget): Promise<{ release_path: string }>;
}

export interface ThemeArtifactStore {
  retainRuntimeRelease?(releasePath: string): Promise<void>;
  withPin?<T>(operation: () => Promise<T>): Promise<T>;
  put(content: Buffer): Promise<StoredMarketplaceArtifact>;
  read(objectKey: string): Promise<Buffer>;
  remove(objectKey: string): Promise<void>;
  prepareInstallation(candidate: ThemeArtifactInstallCandidate, budget?: ArchiveExtractionBudget): Promise<{ release_path: string }>;
}

export interface LanguageArtifactStore {
  retainRuntimeRelease?(releasePath: string): Promise<void>;
  withPin?<T>(operation: () => Promise<T>): Promise<T>;
  put(content: Buffer): Promise<StoredMarketplaceArtifact>;
  read(objectKey: string): Promise<Buffer>;
  remove(objectKey: string): Promise<void>;
  prepareInstallation(candidate: LanguageArtifactInstallCandidate, budget?: ArchiveExtractionBudget): Promise<{ release_path: string }>;
}
