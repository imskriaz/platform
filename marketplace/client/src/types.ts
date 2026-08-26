import type { ExtensionIdentity } from '@alumnicommons/extensions';
export type MarketplaceScope = 'platform' | 'network' | 'site';

export type PluginManifest = ExtensionIdentity & {
  serverEntry: string;
};

export type ThemeManifest = ExtensionIdentity & {
  styleEntry: string;
  themeConfigEntry: string;
  templatesDirectory: string;
};

export type LanguageManifest = ExtensionIdentity & {
  locale: string;
  textDomain: string;
  templateEntry: string;
  sourceEntry: string;
  translationEntry: string;
};

export type StoredMarketplaceArtifact = {
  object_key: string;
  sha256: string;
  size: number;
  created: boolean;
};

export type PluginInstallCandidate = {
  release_id: string;
  plugin_id: string;
  plugin_key: string;
  version: string;
  artifact_object_key: string;
  artifact_sha256: string;
  manifest: PluginManifest;
};

export type ThemeInstallCandidate = {
  release_id: string;
  theme_id: string;
  theme_key: string;
  version: string;
  artifact_object_key: string;
  artifact_sha256: string;
  manifest: ThemeManifest;
};

export type LanguageInstallCandidate = {
  release_id: string;
  language_id: string;
  language_key: string;
  version: string;
  artifact_object_key: string;
  artifact_sha256: string;
  manifest: LanguageManifest;
};

export interface PluginArtifactStore {
  put(content: Buffer): Promise<StoredMarketplaceArtifact>;
  read(objectKey: string): Promise<Buffer>;
  remove(objectKey: string): Promise<void>;
  prepareInstallation(candidate: PluginInstallCandidate): Promise<{ release_path: string }>;
}

export interface ThemeArtifactStore {
  put(content: Buffer): Promise<StoredMarketplaceArtifact>;
  read(objectKey: string): Promise<Buffer>;
  remove(objectKey: string): Promise<void>;
  prepareInstallation(candidate: ThemeInstallCandidate): Promise<{ release_path: string }>;
}

export interface LanguageArtifactStore {
  put(content: Buffer): Promise<StoredMarketplaceArtifact>;
  read(objectKey: string): Promise<Buffer>;
  remove(objectKey: string): Promise<void>;
  prepareInstallation(candidate: LanguageInstallCandidate): Promise<{ release_path: string }>;
}
