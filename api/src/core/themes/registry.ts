import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import communityThemeManifestJSON from '@platform/theme-community/manifest' with { type: 'json' };
import defaultThemeManifestJSON from '@platform/theme-twentytwentyfive/manifest' with { type: 'json' };
import {
  parseThemeManifest,
  validateExtensionDependencyGraph,
  type ThemeManifest,
} from '@platform/extensions';
import {
  DECLARATIVE_THEME_SLOTS,
  MAX_THEME_CONFIG_BYTES,
  MAX_THEME_STYLESHEET_BYTES,
  MAX_THEME_TEMPLATES,
  validateDeclarativeThemeAssets,
  type DeclarativeThemeAssetSnapshot,
} from '@platform/extensions/declarative-theme';
import { readArtifactFile, type ThemeArtifactStore } from '@platform/marketplace-client';
import { TEMPLATE_SOURCE_LIMIT } from '@platform/extensions/theme-template-parser';
import { managedThemeArtifacts } from '../extension-installation/storage.ts';
import {
  ExtensionReleaseLoadError,
  reconcileExtensionReleases,
  type ExtensionReconciliationTransactionRunner,
  type InstalledExtensionRelease,
} from '../extension-installation/reconciler.ts';

const DEFAULT_THEME_KEY = 'twentytwentyfive';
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
  const artifacts = options.artifacts ?? managedThemeArtifacts();
  const reconciled = await reconcileExtensionReleases({
    family: 'theme',
    baseManifests: builtInThemeManifests,
    load: (release) => loadInstalledThemeRelease(release, artifacts, { requireComplete: false }),
    validateSnapshot: (loaded) => {
      const composed = composeThemeAssets(loaded);
      new ThemeRegistry(
        [...builtInThemeManifests, ...composed.map(({ manifest }) => manifest)],
        new Map(composed.map((asset) => [asset.manifest.key, asset])),
      );
    },
    ...(options.runTransaction ? { runTransaction: options.runTransaction } : {}),
  });
  const external = composeThemeAssets(reconciled.map(({ loaded }) => loaded));
  return new ThemeRegistry(
    [...builtInThemeManifests, ...external.map(({ manifest }) => manifest)],
    new Map(external.map((asset) => [asset.manifest.key, asset])),
  );
}

export async function loadInstalledThemeRelease(
  release: InstalledExtensionRelease<ThemeManifest>,
  artifacts: ThemeArtifactStore,
  options: Readonly<{ requireComplete?: boolean }> = {},
): Promise<LoadedThemeRelease> {
  const load = async (): Promise<LoadedThemeRelease> => {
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
    if (entries.length === 0 || entries.length > MAX_THEME_TEMPLATES) {
      throw new Error('The installed Theme template count is invalid.');
    }
    const templates: Record<string, string> = Object.create(null) as Record<string, string>;
    for (const entry of entries) {
      const match = entry.isFile() ? THEME_TEMPLATE_FILE.exec(entry.name) : undefined;
      if (!match) throw new Error('The installed Theme template directory contains an invalid entry.');
      templates[match[1]!] = (await readArtifactFile(join(templatesPath, entry.name), TEMPLATE_SOURCE_LIMIT * 4, installed.release_path, true)).toString('utf8');
    }
    if (options.requireComplete !== false) {
      for (const name of REQUIRED_THEME_TEMPLATES) {
        if (!Object.hasOwn(templates, name)) throw new Error(`The installed Theme is missing template ${name}.`);
      }
    }
    return validateDeclarativeThemeAssets({
      manifest: release.manifest,
      themeConfig: (await readArtifactFile(join(installed.release_path, release.manifest.themeConfigEntry), MAX_THEME_CONFIG_BYTES, installed.release_path)).toString('utf8'),
      stylesheet: (await readArtifactFile(join(installed.release_path, release.manifest.styleEntry), MAX_THEME_STYLESHEET_BYTES, installed.release_path, true)).toString('utf8'),
      templates,
      slots: DECLARATIVE_THEME_SLOTS,
    });
  } catch (error) {
    if (error instanceof ExtensionReleaseLoadError) throw error;
    throw new ExtensionReleaseLoadError('theme.assets_invalid', 'The installed Theme assets are invalid.', { cause: error });
  }
  };
  return artifacts.withPin ? artifacts.withPin(load) : load();
}

/**
 * Merge Theme dependencies from the nearest parent to the child.  Dependencies
 * are already validated as an acyclic, exact-version graph by reconciliation;
 * sorting by key keeps output stable for equivalent installation snapshots.
 */
export function composeThemeAssets(assets: readonly LoadedThemeRelease[]): readonly LoadedThemeRelease[] {
  const byKey = new Map(assets.map((asset) => [asset.manifest.key, asset]));
  const composed = new Map<string, LoadedThemeRelease>();
  const visiting = new Set<string>();
  const visit = (key: string): LoadedThemeRelease => {
    const cached = composed.get(key);
    if (cached) return cached;
    if (visiting.has(key)) throw new Error(`Theme dependency cycle includes ${key}.`);
    const asset = byKey.get(key);
    if (!asset) throw new Error(`Theme dependency ${key} is unavailable.`);
    visiting.add(key);
    // Core/built-in Themes do not have Marketplace asset snapshots. A child
    // that depends on one must therefore ship a complete declarative template
    // set; external parents are composed here.
    const parents = asset.manifest.dependencies.flatMap(({ key: dependencyKey }) => {
      const parent = byKey.get(dependencyKey);
      return parent ? [visit(dependencyKey)] : [];
    });
    const templates: Record<string, string> = Object.create(null) as Record<string, string>;
    const customProperties: Record<string, string> = Object.create(null) as Record<string, string>;
    const configuration: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const parent of parents) {
      Object.assign(configuration, parent.config);
      Object.assign(customProperties, parent.customProperties);
      Object.assign(templates, parent.templates);
    }
    Object.assign(configuration, asset.config);
    Object.assign(customProperties, asset.customProperties);
    Object.assign(templates, asset.templates);
    for (const name of REQUIRED_THEME_TEMPLATES) {
      if (!Object.hasOwn(templates, name)) throw new Error(`Theme ${asset.manifest.key} is missing template ${name} after inheritance.`);
    }
    const result = Object.freeze({
      ...asset,
      config: Object.freeze(configuration),
      customProperties: Object.freeze(customProperties),
      templates: Object.freeze(templates),
    });
    visiting.delete(key);
    composed.set(key, result);
    return result;
  };
  return Object.freeze([...byKey.keys()].sort().map(visit));
}
