import { parseThemeManifest, validExtensionKey, type ThemeManifest } from '@platform/extensions';
import type { ThemeAssetSnapshot } from '@platform/api-client';
import { FileThemeArtifactStore, type ThemeArtifactStore } from '@platform/marketplace-client';
import type { PoolClient } from 'pg';
import { withReadOnlyTransaction, type TransactionContext } from '../../database/pool.ts';
import type { InstalledExtensionRelease } from '../extension-installation/reconciler.ts';
import { loadInstalledThemeRelease } from './registry.ts';

const MAX_CACHED_THEME_RELEASES = 64;

type ActiveThemeReleaseRow = Readonly<{
  id: string;
  theme_key: string;
  marketplace_release_id: string;
  version: string;
  artifact_object_key: string;
  artifact_sha256: string;
  manifest: unknown;
  installed_by_user_id: string;
}>;

type ReadTransaction = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export type ActiveThemeAssets = Readonly<{
  etag: string;
  snapshot: ThemeAssetSnapshot;
}>;

export class ThemeAssetService {
  readonly #artifacts: ThemeArtifactStore;
  readonly #readTransaction: ReadTransaction;
  readonly #loaded = new Map<string, Promise<ActiveThemeAssets>>();

  constructor(
    artifacts: ThemeArtifactStore = new FileThemeArtifactStore(),
    readTransaction: ReadTransaction = withReadOnlyTransaction,
  ) {
    this.#artifacts = artifacts;
    this.#readTransaction = readTransaction;
  }

  async get(themeKey: string): Promise<ActiveThemeAssets | undefined> {
    if (!validExtensionKey(themeKey)) throw new Error('The active Theme key is invalid.');
    const row = await this.#readTransaction({ platformAdmin: true }, async (client) => (
      await client.query<ActiveThemeReleaseRow>(`
        SELECT id::TEXT, theme_key, marketplace_release_id, version,
               artifact_object_key, artifact_sha256, manifest,
               installed_by_user_id::TEXT
        FROM theme_installation_releases
        WHERE theme_key = $1 AND state = 'active'
        LIMIT 1
      `, [themeKey])
    ).rows[0]);
    if (!row) return undefined;
    const fingerprint = `${row.id}:${row.artifact_sha256}`;
    let loaded = this.#loaded.get(fingerprint);
    if (!loaded) {
      loaded = this.#load(row);
      this.#loaded.set(fingerprint, loaded);
      while (this.#loaded.size > MAX_CACHED_THEME_RELEASES) {
        this.#loaded.delete(this.#loaded.keys().next().value!);
      }
      loaded.catch(() => this.#loaded.delete(fingerprint));
    }
    return loaded;
  }

  async #load(row: ActiveThemeReleaseRow): Promise<ActiveThemeAssets> {
    const manifest = parseThemeManifest(row.manifest);
    const release: InstalledExtensionRelease<ThemeManifest> = Object.freeze({
      id: row.id,
      family: 'theme',
      key: row.theme_key,
      releaseId: row.marketplace_release_id,
      version: row.version,
      artifactObjectKey: row.artifact_object_key,
      artifactSha256: row.artifact_sha256,
      manifest,
      state: 'active',
      installedByUserId: row.installed_by_user_id,
    });
    if (manifest.key !== release.key || manifest.version !== release.version) {
      throw new Error('The active Theme release identity is inconsistent.');
    }
    const assets = await loadInstalledThemeRelease(release, this.#artifacts);
    return Object.freeze({
      etag: `"${row.artifact_sha256}"`,
      snapshot: Object.freeze({
        theme_key: manifest.key,
        version: manifest.version,
        slot_api_version: manifest.slotApiVersion,
        configuration: assets.config,
        custom_properties: assets.customProperties,
        templates: assets.templates,
      }),
    });
  }
}
