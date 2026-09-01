import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import communityThemeManifestJSON from '@platform/theme-community/manifest' with { type: 'json' };
import defaultThemeManifestJSON from '@platform/theme-twentytwentyfive/manifest' with { type: 'json' };
import {
  parseThemeManifest,
  validateExtensionDependencyGraph,
  type ThemeManifest,
} from '@platform/extensions';
import {
  validateDeclarativeThemeAssets,
  type DeclarativeThemeAssetSnapshot,
} from '@platform/extensions/declarative-theme';
import { FileThemeArtifactStore, type ThemeArtifactStore } from '@platform/marketplace-client';
import {
  ExtensionReleaseLoadError,
  reconcileExtensionReleases,
  type ExtensionReconciliationTransactionRunner,
  type InstalledExtensionRelease,
} from '../extension-installation/reconciler.ts';

const DEFAULT_THEME_KEY = 'twentytwentyfive';
const MAX_THEME_TEMPLATE_FILES = 128;
const THEME_TEMPLATE_FILE = /^([a-z][a-z0-9.-]{0,63})\.html$/u;
const REQUIRED_THEME_TEMPLATES = Object.freeze([
  'index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found',
]);

export type LoadedThemeRelease = DeclarativeThemeAssetSnapshot;

export class ThemeRegistry {
  readonly #manifests: readonly ThemeManifest[];
  readonly #assets: ReadonlyMap<string, LoadedThemeRelease>;

  constructor(
    manifests: readonly ThemeManifest[],
    assets: ReadonlyMap<string, LoadedThemeRelease> = new Map(),
  ) {
    const keys = new Set<string>();
    for (const manifest of manifests) {
      if (keys.has(manifest.key)) throw new Error(`Theme key ${JSON.stringify(manifest.key)} is duplicated.`);
      keys.add(manifest.key);
      parseThemeManifest(manifest);
    }
    validateExtensionDependencyGraph(manifests, 'Theme');
    for (const [key, asset] of assets) {
      const manifest = manifests.find((candidate) => candidate.key === key);
      if (!manifest || asset.manifest.key !== key || asset.manifest.version !== manifest.version) {
        throw new Error(`Loaded Theme assets for ${JSON.stringify(key)} do not match the registry.`);
      }
    }
    this.#manifests = Object.freeze([...manifests]);
    this.#assets = new Map(assets);
  }

  manifests(): readonly ThemeManifest[] { return this.#manifests; }
  assets(key: string): LoadedThemeRelease | undefined { return this.#assets.get(key); }
  defaultTheme(): ThemeManifest {
    const manifest = this.#manifests.find((candidate) => candidate.key === DEFAULT_THEME_KEY);
    if (!manifest) throw new Error(`The default Theme ${JSON.stringify(DEFAULT_THEME_KEY)} is unavailable.`);
    return manifest;
  }
}

export const builtInThemeManifests = Object.freeze([
  parseThemeManifest(defaultThemeManifestJSON),
  parseThemeManifest(communityThemeManifestJSON),
] satisfies readonly ThemeManifest[]);

let builtInRegistry: ThemeRegistry | undefined;
export function builtInThemeRegistry(): ThemeRegistry {
  builtInRegistry ??= new ThemeRegistry(builtInThemeManifests);
  return builtInRegistry;
}

export async function reconciledThemeRegistry(options: Readonly<{
  artifacts?: ThemeArtifactStore;
  runTransaction?: ExtensionReconciliationTransactionRunner;
}> = {}): Promise<ThemeRegistry> {
  const artifacts = options.artifacts ?? new FileThemeArtifactStore();
  const reconciled = await reconcileExtensionReleases({
    family: 'theme',
    baseManifests: builtInThemeManifests,
    load: (release) => loadInstalledThemeRelease(release, artifacts),
    validateSnapshot: (loaded) => {
      new ThemeRegistry(
        [...builtInThemeManifests, ...loaded.map(({ manifest }) => manifest)],
        new Map(loaded.map((asset) => [asset.manifest.key, asset])),
      );
    },
    ...(options.runTransaction ? { runTransaction: options.runTransaction } : {}),
  });
  const external = reconciled.map(({ loaded }) => loaded);
  return new ThemeRegistry(
    [...builtInThemeManifests, ...external.map(({ manifest }) => manifest)],
    new Map(external.map((asset) => [asset.manifest.key, asset])),
  );
}

export async function loadInstalledThemeRelease(
  release: InstalledExtensionRelease<ThemeManifest>,
  artifacts: ThemeArtifactStore,
): Promise<LoadedThemeRelease> {
  try {
    const installed = await artifacts.prepareInstallation({
      release_id: release.releaseId,
      theme_id: release.releaseId,
      theme_key: release.key,
      version: release.version,
      artifact_object_key: release.artifactObjectKey,
      artifact_sha256: release.artifactSha256,
      manifest: release.manifest,
    });
    const templatesPath = join(installed.release_path, release.manifest.templatesDirectory);
    const entries = await readdir(templatesPath, { withFileTypes: true });
    if (entries.length === 0 || entries.length > MAX_THEME_TEMPLATE_FILES) {
      throw new Error('The installed Theme template count is invalid.');
    }
    const templates: Record<string, string> = Object.create(null) as Record<string, string>;
    for (const entry of entries) {
      const match = entry.isFile() ? THEME_TEMPLATE_FILE.exec(entry.name) : undefined;
      if (!match) throw new Error('The installed Theme template directory contains an invalid entry.');
      templates[match[1]!] = await readFile(join(templatesPath, entry.name), 'utf8');
    }
    for (const name of REQUIRED_THEME_TEMPLATES) {
      if (!Object.hasOwn(templates, name)) throw new Error(`The installed Theme is missing template ${name}.`);
    }
    return validateDeclarativeThemeAssets({
      manifest: release.manifest,
      themeConfig: await readFile(join(installed.release_path, release.manifest.themeConfigEntry), 'utf8'),
      stylesheet: await readFile(join(installed.release_path, release.manifest.styleEntry), 'utf8'),
      templates,
      slots: ['content'],
    });
  } catch (error) {
    if (error instanceof ExtensionReleaseLoadError) throw error;
    throw new ExtensionReleaseLoadError('theme.assets_invalid', 'The installed Theme assets are invalid.', { cause: error });
  }
}
