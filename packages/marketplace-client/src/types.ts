export type MarketplaceManifest = {
  key: string;
  type: 'module' | 'theme';
  name: string;
  summary: string;
  version: string;
  hostApi: number;
  allowedScopes: readonly ('platform' | 'network' | 'site')[];
  dependencies: readonly { key: string; version: string }[];
  serverEntry?: string;
  webEntry?: string;
};

export type StoredMarketplaceArtifact = {
  object_key: string;
  sha256: string;
  size: number;
  created: boolean;
};

export type MarketplaceInstallCandidate = {
  release_id: string;
  package_id: string;
  package_key: string;
  package_type: 'module' | 'theme';
  version: string;
  artifact_object_key: string;
  artifact_sha256: string;
  manifest: MarketplaceManifest;
};

export interface MarketplaceArtifactStore {
  put(content: Buffer): Promise<StoredMarketplaceArtifact>;
  read(objectKey: string): Promise<Buffer>;
  remove(objectKey: string): Promise<void>;
  prepareInstallation(candidate: MarketplaceInstallCandidate): Promise<{ release_path: string }>;
}
