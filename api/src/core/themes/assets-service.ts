import { createHash } from 'node:crypto';
import { parseThemeManifest, validExtensionKey, type ThemeManifest } from '@platform/extensions';
import type { ThemeAssetSnapshot } from '@platform/api-client';
import { FileThemeArtifactStore, type ThemeArtifactStore } from '@platform/marketplace-client';
import type { PoolClient } from 'pg';
import { withReadOnlyTransaction, type TransactionContext } from '../../database/pool.ts';
import type { InstalledExtensionRelease } from '../extension-installation/reconciler.ts';
import { composeThemeAssets, loadInstalledThemeRelease } from './registry.ts';

const MAX_CACHED_THEME_RELEASES = 64;
const MAX_THEME_DEPENDENCY_RELEASES = 100;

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
    const rows = await this.#readTransaction({ platformAdmin: true }, async (client) => (
      await client.query<ActiveThemeReleaseRow>(`
        WITH RECURSIVE required(theme_key, version) AS (
          SELECT theme_key, version
          FROM theme_installation_releases
          WHERE theme_key = $1 AND state = 'active'
          UNION
          SELECT dependency->>'key', dependency->>'version'
          FROM required
          JOIN theme_installation_releases current_release
            ON current_release.theme_key = required.theme_key
           AND current_release.version = required.version
           AND current_release.state = 'active'
          CROSS JOIN LATERAL jsonb_array_elements(current_release.manifest->'dependencies') dependency
        )
        SELECT release.id::TEXT, release.theme_key, release.marketplace_release_id, release.version,
               release.artifact_object_key, release.artifact_sha256, release.manifest,
               release.installed_by_user_id::TEXT
        FROM required
        JOIN theme_installation_releases release
          ON release.theme_key = required.theme_key
         AND release.version = required.version
         AND release.state = 'active'
        ORDER BY release.theme_key ASC
        LIMIT $2
      `, [themeKey, MAX_THEME_DEPENDENCY_RELEASES + 1])
    ).rows);
    if (rows.length > MAX_THEME_DEPENDENCY_RELEASES) throw new Error('The active Theme dependency graph exceeds its limit.');
    const row = rows.find((candidate) => candidate.theme_key === themeKey);
    if (!row) return undefined;
    const closure = dependencyClosure(row, rows);
    const fingerprint = closure.map((candidate) => `${candidate.id}:${candidate.artifact_sha256}`).join('|');
    let loaded = this.#loaded.get(fingerprint);
    if (!loaded) {
      loaded = this.#load(row, closure);
      this.#loaded.set(fingerprint, loaded);
      while (this.#loaded.size > MAX_CACHED_THEME_RELEASES) {
        this.#loaded.delete(this.#loaded.keys().next().value!);
      }
      loaded.catch(() => this.#loaded.delete(fingerprint));
    }
    return loaded;
  }

  async #load(row: ActiveThemeReleaseRow, closure: readonly ActiveThemeReleaseRow[]): Promise<ActiveThemeAssets> {
    const loaded = await Promise.all(closure.map((candidate) => loadInstalledThemeRelease(
      releaseFromRow(candidate),
      this.#artifacts,
      { requireComplete: false },
    )));
    const assets = composeThemeAssets(loaded).find(({ manifest }) => manifest.key === row.theme_key);
    if (!assets) throw new Error('The active Theme release could not be composed.');
    return Object.freeze({
      etag: `"${createHash('sha256').update(closure.map(({ artifact_sha256 }) => artifact_sha256).join(':')).digest('hex')}"`,
      snapshot: Object.freeze({
        theme_key: assets.manifest.key,
        version: assets.manifest.version,
        slot_api_version: assets.manifest.slotApiVersion,
        configuration: assets.config,
        custom_properties: assets.customProperties,
        templates: assets.templates,
      }),
    });
  }
}

function releaseFromRow(row: ActiveThemeReleaseRow): InstalledExtensionRelease<ThemeManifest> {
  const manifest = parseThemeManifest(row.manifest);
  if (manifest.key !== row.theme_key || manifest.version !== row.version) {
    throw new Error('The active Theme release identity is inconsistent.');
  }
  return Object.freeze({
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
}

function dependencyClosure(selected: ActiveThemeReleaseRow, rows: readonly ActiveThemeReleaseRow[]): readonly ActiveThemeReleaseRow[] {
  const byKey = new Map(rows.map((row) => [row.theme_key, row]));
  const output = new Map<string, ActiveThemeReleaseRow>();
  const visiting = new Set<string>();
  const visit = (row: ActiveThemeReleaseRow): void => {
    if (visiting.has(row.theme_key)) throw new Error(`Theme dependency cycle includes ${row.theme_key}.`);
    if (output.has(row.theme_key)) return;
    visiting.add(row.theme_key);
    const manifest = parseThemeManifest(row.manifest);
    if (manifest.key !== row.theme_key || manifest.version !== row.version) throw new Error('The active Theme release identity is inconsistent.');
    for (const dependency of manifest.dependencies) {
      const parent = byKey.get(dependency.key);
      if (!parent || parent.version !== dependency.version) throw new Error(`Theme dependency ${dependency.key}@${dependency.version} is unavailable.`);
      visit(parent);
    }
    visiting.delete(row.theme_key);
    output.set(row.theme_key, row);
  };
  visit(selected);
  return Object.freeze([...output.values()]);
}
