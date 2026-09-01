import { validateLanguageCatalog, type LanguageManifest } from './service.ts';
import { hasLanguageCatalog, parseLanguageManifest } from '@platform/extensions';
import { FileLanguageArtifactStore, type LanguageArtifactStore } from '@platform/marketplace-client';
import englishLanguageManifestJSON from '@platform/language-english' with { type: 'json' };
import banglaLanguageManifestJSON from '@platform/language-bangla' with { type: 'json' };
import { readFile } from 'node:fs/promises';
import { findPackageJSON } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseMO } from '@platform/i18n';
import {
  ExtensionReleaseLoadError,
  reconcileExtensionReleases,
  type ExtensionReconciliationTransactionRunner,
  type InstalledExtensionRelease,
} from '../extension-installation/reconciler.ts';

// Resolve the package manifest (JSON is understood by Next/Turbopack), then derive
// the adjacent server-only binary catalog path for fs loading at runtime.
const banglaLanguagePackageJSON = findPackageJSON('@platform/language-bangla', import.meta.url);
if (!banglaLanguagePackageJSON) throw new Error('The compiled Bangla Language package is unavailable.');
const banglaLanguageCatalogURL = pathToFileURL(join(dirname(banglaLanguagePackageJSON), 'platform-bn.mo'));

export type LanguageMessageCatalog = Readonly<{
  locale: string;
  plural_forms: string;
  messages: Readonly<Record<string, readonly string[]>>;
}>;
export type LoadedLanguageRelease = Readonly<{ manifest: LanguageManifest; catalog: LanguageMessageCatalog }>;

export class LanguageRegistry {
  readonly #manifests: readonly LanguageManifest[];
  readonly #catalogURLs: ReadonlyMap<string, URL>;
  readonly #catalogs = new Map<string, Promise<LanguageMessageCatalog>>();

  constructor(
    manifests: readonly LanguageManifest[],
    catalogURLs: ReadonlyMap<string, URL> = new Map(),
    loadedCatalogs: ReadonlyMap<string, LanguageMessageCatalog> = new Map(),
  ) {
    this.#manifests = validateLanguageCatalog(manifests);
    for (const [key, url] of catalogURLs) {
      const manifest = this.#manifests.find((candidate) => candidate.key === key);
      if (!manifest || !hasLanguageCatalog(manifest) || url.protocol !== 'file:') throw new Error(`Compiled Language catalog ${JSON.stringify(key)} is invalid.`);
    }
    for (const [key, catalog] of loadedCatalogs) {
      const manifest = this.#manifests.find((candidate) => candidate.key === key);
      if (!manifest || manifest.locale !== catalog.locale) throw new Error(`Loaded Language catalog ${JSON.stringify(key)} is invalid.`);
      this.#catalogs.set(key, Promise.resolve(catalog));
    }
    this.#catalogURLs = new Map(catalogURLs);
  }

  manifests(): readonly LanguageManifest[] { return this.#manifests; }

  async catalog(locale: string): Promise<LanguageMessageCatalog | undefined> {
    const manifest = this.#manifests.find((candidate) => candidate.locale === locale);
    if (!manifest || !hasLanguageCatalog(manifest)) return locale === 'en' ? Object.freeze({
      locale,
      plural_forms: 'nplurals=2; plural=(n != 1);',
      messages: Object.freeze({}),
    }) : undefined;
    const url = this.#catalogURLs.get(manifest.key);
    if (!url) return undefined;
    let pending = this.#catalogs.get(manifest.key);
    if (!pending) {
      pending = loadLanguageCatalog(manifest, url);
      this.#catalogs.set(manifest.key, pending);
      pending.catch(() => this.#catalogs.delete(manifest.key));
    }
    return pending;
  }
}

export const builtInLanguageManifests = Object.freeze([
  parseLanguageManifest(englishLanguageManifestJSON),
  parseLanguageManifest(banglaLanguageManifestJSON),
] satisfies readonly LanguageManifest[]);

let builtInRegistry: LanguageRegistry | undefined;
export function builtInLanguageRegistry(): LanguageRegistry {
  builtInRegistry ??= new LanguageRegistry(builtInLanguageManifests, new Map([
    [banglaLanguageManifestJSON.key, banglaLanguageCatalogURL],
  ]));
  return builtInRegistry;
}

export async function reconciledLanguageRegistry(options: Readonly<{
  artifacts?: LanguageArtifactStore;
  runTransaction?: ExtensionReconciliationTransactionRunner;
}> = {}): Promise<LanguageRegistry> {
  const artifacts = options.artifacts ?? new FileLanguageArtifactStore();
  const reconciled = await reconcileExtensionReleases({
    family: 'language',
    baseManifests: builtInLanguageManifests,
    load: (release) => loadInstalledLanguageRelease(release, artifacts),
    validateSnapshot: (loaded) => {
      validateLanguageCatalog([...builtInLanguageManifests, ...loaded.map(({ manifest }) => manifest)]);
    },
    ...(options.runTransaction ? { runTransaction: options.runTransaction } : {}),
  });
  const external = reconciled.map(({ loaded }) => loaded);
  return new LanguageRegistry(
    [...builtInLanguageManifests, ...external.map(({ manifest }) => manifest)],
    new Map([[banglaLanguageManifestJSON.key, banglaLanguageCatalogURL]]),
    new Map(external.map(({ manifest, catalog }) => [manifest.key, catalog])),
  );
}

export async function loadInstalledLanguageRelease(
  release: InstalledExtensionRelease<LanguageManifest>,
  artifacts: LanguageArtifactStore,
): Promise<LoadedLanguageRelease> {
  if (!hasLanguageCatalog(release.manifest)) {
    throw new ExtensionReleaseLoadError('catalog.missing', 'A Marketplace Language must declare a runtime catalog.');
  }
  try {
    const installed = await artifacts.prepareInstallation({
      release_id: release.releaseId,
      language_id: release.releaseId,
      language_key: release.key,
      version: release.version,
      artifact_object_key: release.artifactObjectKey,
      artifact_sha256: release.artifactSha256,
      manifest: release.manifest,
    });
    const catalog = await loadLanguageCatalog(
      release.manifest,
      pathToFileURL(join(installed.release_path, release.manifest.translationEntry)),
    );
    return Object.freeze({ manifest: release.manifest, catalog });
  } catch (error) {
    if (error instanceof ExtensionReleaseLoadError) throw error;
    throw new ExtensionReleaseLoadError('catalog.invalid', 'The installed Language catalog is invalid.', { cause: error });
  }
}

export async function loadLanguageCatalog(manifest: LanguageManifest, url: URL): Promise<LanguageMessageCatalog> {
  const parsed = parseMO(await readFile(url));
  if (parsed.headers.get('language') !== manifest.locale) throw new Error(`Language ${manifest.key} catalog locale does not match its manifest.`);
  const messages: Record<string, readonly string[]> = Object.create(null) as Record<string, readonly string[]>;
  for (const [id, translations] of parsed.messages) {
    messages[id] = Object.freeze([...translations]);
  }
  return Object.freeze({
    locale: manifest.locale,
    plural_forms: parsed.pluralForms,
    messages: Object.freeze(messages),
  });
}
