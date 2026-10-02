import { validateLanguageCatalog, type LanguageManifest } from './service.ts';
import { DEFAULT_LANGUAGE_TEXT_DOMAIN, MAX_LANGUAGE_CATALOG_CACHE_BYTES, MAX_LANGUAGE_CATALOG_CACHE_ENTRIES, hasLanguageCatalog, parseLanguageManifest, type LanguageCatalogEntries } from '@platform/extensions';
import { type LanguageArtifactStore } from '@platform/marketplace-client';
import { managedLanguageArtifacts } from '../extension-installation/storage.ts';
import englishLanguageManifestJSON from '@platform/language-english' with { type: 'json' };
import banglaLanguageManifestJSON from '@platform/language-bangla' with { type: 'json' };
import { open, lstat } from 'node:fs/promises';
import { findPackageJSON } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GETTEXT_CATALOG_MAX_BYTES, parseMO } from '@platform/i18n';
import {
  ExtensionReleaseLoadError,
  reconcileExtensionReleases,
  type ExtensionReconciliationTransactionRunner,
  type InstalledExtensionRelease,
} from '../extension-installation/reconciler.ts';

// Catalog files are resolved from their signed Language declaration.
const banglaLanguagePackageJSON = findPackageJSON('@platform/language-bangla', import.meta.url);
if (!banglaLanguagePackageJSON) throw new Error('The compiled Bangla Language package is unavailable.');

export type LanguageMessageCatalog = Readonly<{
  locale: string;
  text_domain: string;
  plural_forms: string;
  messages: Readonly<Record<string, readonly string[]>>;
}>;
export class LanguageCatalogUnavailableError extends Error {}
export type LoadedLanguageRelease = Readonly<{ manifest: LanguageManifest; catalogURLs: readonly Readonly<{ textDomain: string; url: URL }>[] }>;

export function languageCatalogIdentity(languageKey: string, textDomain: string): string { return JSON.stringify([languageKey, textDomain]); }

export class LanguageRegistry {
  readonly #manifests: readonly LanguageManifest[];
  readonly #catalogURLs: ReadonlyMap<string, URL>;
  readonly #catalogs = new Map<string, Promise<LanguageMessageCatalog>>();
  readonly #pending = new Set<string>();
  readonly #sizes = new Map<string, number>();
  #cachedBytes = 0;

  constructor(
    manifests: readonly LanguageManifest[],
    catalogURLs: ReadonlyMap<string, URL> = new Map(),
  ) {
    this.#manifests = validateLanguageCatalog(manifests);
    for (const [key, url] of catalogURLs) {
      const manifest = this.#manifests.find((candidate) => candidate.catalogs.some((catalog) => languageCatalogIdentity(candidate.key, catalog.textDomain) === key));
      const declaration = manifest?.catalogs.find((catalog) => languageCatalogIdentity(manifest.key, catalog.textDomain) === key);
      if (!declaration || url.protocol !== 'file:' || basename(fileURLToPath(url)) !== declaration.translationEntry) throw new Error('Compiled Language catalog identity is invalid.');
    }
    this.#catalogURLs = new Map([...catalogURLs].map(([key, url]) => [key, new URL(url.href)]));
  }

  manifests(): readonly LanguageManifest[] { return this.#manifests; }

  async catalog(locale: string, textDomain = DEFAULT_LANGUAGE_TEXT_DOMAIN): Promise<LanguageMessageCatalog | undefined> {
    const manifest = this.#manifests.find((candidate) => candidate.locale === locale);
    const declaration = manifest?.catalogs.find((catalog) => catalog.textDomain === textDomain);
    if (!manifest || !declaration) return manifest?.locale === 'en' && textDomain === DEFAULT_LANGUAGE_TEXT_DOMAIN ? Object.freeze({
      locale,
      text_domain: textDomain,
      plural_forms: 'nplurals=2; plural=(n != 1);',
      messages: Object.freeze({}),
    }) : undefined;
    const identity = languageCatalogIdentity(manifest.key, textDomain);
    let pending = this.#catalogs.get(identity);
    if (pending) { this.#catalogs.delete(identity); this.#catalogs.set(identity, pending); }
    if (!pending) {
      const url = this.#catalogURLs.get(identity);
      if (!url) throw new LanguageCatalogUnavailableError();
      while (this.#catalogs.size >= MAX_LANGUAGE_CATALOG_CACHE_ENTRIES || this.#cachedBytes + GETTEXT_CATALOG_MAX_BYTES > MAX_LANGUAGE_CATALOG_CACHE_BYTES) {
        const evict = [...this.#catalogs.keys()].find((key) => !this.#pending.has(key));
        if (!evict) throw new LanguageCatalogUnavailableError();
        this.#remove(evict);
      }
      this.#pending.add(identity);
      this.#sizes.set(identity, GETTEXT_CATALOG_MAX_BYTES); this.#cachedBytes += GETTEXT_CATALOG_MAX_BYTES;
      pending = loadLanguageCatalog(manifest, declaration, url).then((catalog) => {
        const bytes = Object.entries(catalog.messages).reduce((total, [key, translations]) => total + Buffer.byteLength(key) + translations.reduce((sum, value) => sum + Buffer.byteLength(value), 0), 0);
        this.#cachedBytes += bytes - GETTEXT_CATALOG_MAX_BYTES; this.#sizes.set(identity, bytes);
        return catalog;
      });
      pending = pending.finally(() => this.#pending.delete(identity));
      this.#catalogs.set(identity, pending);
      pending.catch(() => this.#remove(identity));
    }
    return pending;
  }

  #remove(identity: string) { this.#catalogs.delete(identity); this.#cachedBytes -= this.#sizes.get(identity) ?? 0; this.#sizes.delete(identity); }
}

export const builtInLanguageManifests = Object.freeze([
  parseLanguageManifest(englishLanguageManifestJSON),
  parseLanguageManifest(banglaLanguageManifestJSON),
] satisfies readonly LanguageManifest[]);
const builtInCatalogURLs = new Map(builtInLanguageManifests.find((manifest) => manifest.key === banglaLanguageManifestJSON.key)!.catalogs.map((catalog) => [
  languageCatalogIdentity(banglaLanguageManifestJSON.key, catalog.textDomain), pathToFileURL(join(dirname(banglaLanguagePackageJSON), catalog.translationEntry)),
]));

let builtInRegistry: LanguageRegistry | undefined;
export function builtInLanguageRegistry(): LanguageRegistry {
  builtInRegistry ??= new LanguageRegistry(builtInLanguageManifests, builtInCatalogURLs);
  return builtInRegistry;
}

export async function reconciledLanguageRegistry(options: Readonly<{
  artifacts?: LanguageArtifactStore;
  runTransaction?: ExtensionReconciliationTransactionRunner;
}> = {}): Promise<LanguageRegistry> {
  const artifacts = options.artifacts ?? managedLanguageArtifacts();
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
    new Map([...builtInCatalogURLs, ...external.flatMap(({ manifest, catalogURLs }) => catalogURLs.map(({ textDomain, url }) => [languageCatalogIdentity(manifest.key, textDomain), url] as const))]),
  );
}

export async function loadInstalledLanguageRelease(
  release: InstalledExtensionRelease<LanguageManifest>,
  artifacts: LanguageArtifactStore,
): Promise<LoadedLanguageRelease> {
  const load = async (): Promise<LoadedLanguageRelease> => {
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
    const catalogURLs = [];
    await artifacts.retainRuntimeRelease?.(installed.release_path);
    let catalogBytes = 0;
    for (const catalog of release.manifest.catalogs) {
      const url = pathToFileURL(join(installed.release_path, catalog.translationEntry));
      catalogBytes += (await lstat(url)).size;
      if (catalogBytes > MAX_LANGUAGE_CATALOG_CACHE_BYTES) throw new LanguageCatalogUnavailableError();
      await loadLanguageCatalog(release.manifest, catalog, url);
      catalogURLs.push(Object.freeze({ textDomain: catalog.textDomain, url }));
    }
    return Object.freeze({ manifest: release.manifest, catalogURLs: Object.freeze(catalogURLs) });
  } catch (error) {
    if (error instanceof ExtensionReleaseLoadError) throw error;
    throw new ExtensionReleaseLoadError('catalog.invalid', 'The installed Language catalog is invalid.', { cause: error });
  }
  };
  return artifacts.withPin ? artifacts.withPin(load) : load();
}

export async function loadLanguageCatalog(manifest: LanguageManifest, declaration: LanguageCatalogEntries, url: URL): Promise<LanguageMessageCatalog> {
  if (!manifest.catalogs.some((catalog) => catalog.textDomain === declaration.textDomain && catalog.translationEntry === declaration.translationEntry)) throw new Error('The Language catalog declaration is invalid.');
  const link = await lstat(url);
  if (!link.isFile() || link.isSymbolicLink()) throw new Error('The Language catalog is unavailable.');
  const file = await open(url, 'r');
  let content: Buffer;
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size !== link.size || stat.dev !== link.dev || stat.ino !== link.ino || stat.size < 28 || stat.size > GETTEXT_CATALOG_MAX_BYTES) throw new Error('The Language catalog size is invalid.');
    content = Buffer.alloc(stat.size); let offset = 0;
    while (offset < content.byteLength) {
      const read = await file.read(content, offset, Math.min(64 * 1024, content.byteLength - offset), offset);
      if (!read.bytesRead) throw new Error('The Language catalog is incomplete.');
      offset += read.bytesRead;
    }
  } finally { await file.close(); }
  const parsed = parseMO(content);
  if (parsed.headers.get('language') !== manifest.locale) throw new Error(`Language ${manifest.key} catalog locale does not match its manifest.`);
  const messages: Record<string, readonly string[]> = Object.create(null) as Record<string, readonly string[]>;
  for (const [id, translations] of parsed.messages) {
    messages[id] = Object.freeze([...translations]);
  }
  return Object.freeze({
    locale: manifest.locale,
    text_domain: declaration.textDomain,
    plural_forms: parsed.pluralForms,
    messages: Object.freeze(messages),
  });
}
