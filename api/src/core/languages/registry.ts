import { validateLanguageCatalog, type LanguageManifest } from './service.ts';
import { hasLanguageCatalog, parseLanguageManifest } from '@platform/extensions';
import englishLanguageManifestJSON from '@platform/language-english' with { type: 'json' };
import banglaLanguageManifestJSON from '@platform/language-bangla' with { type: 'json' };
import { readFile } from 'node:fs/promises';
import { findPackageJSON } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseMO } from '@platform/i18n';

// Resolve the package manifest (JSON is understood by Next/Turbopack), then derive
// the adjacent server-only binary catalog path for fs loading at runtime.
const banglaLanguagePackageJSON = findPackageJSON('@platform/language-bangla', import.meta.url);
if (!banglaLanguagePackageJSON) throw new Error('The compiled Bangla Language package is unavailable.');
const banglaLanguageCatalogURL = pathToFileURL(join(dirname(banglaLanguagePackageJSON), 'platform-bn.mo'));

export type LanguageMessageCatalog = Readonly<{ locale: string; messages: Readonly<Record<string, string>> }>;

export class CompiledLanguageRegistry {
  readonly #manifests: readonly LanguageManifest[];
  readonly #catalogURLs: ReadonlyMap<string, URL>;
  readonly #catalogs = new Map<string, Promise<LanguageMessageCatalog>>();

  constructor(manifests: readonly LanguageManifest[], catalogURLs: ReadonlyMap<string, URL> = new Map()) {
    this.#manifests = validateLanguageCatalog(manifests);
    for (const [key, url] of catalogURLs) {
      const manifest = this.#manifests.find((candidate) => candidate.key === key);
      if (!manifest || !hasLanguageCatalog(manifest) || url.protocol !== 'file:') throw new Error(`Compiled Language catalog ${JSON.stringify(key)} is invalid.`);
    }
    this.#catalogURLs = new Map(catalogURLs);
  }

  manifests(): readonly LanguageManifest[] { return this.#manifests; }

  async catalog(locale: string): Promise<LanguageMessageCatalog | undefined> {
    const manifest = this.#manifests.find((candidate) => candidate.locale === locale);
    if (!manifest || !hasLanguageCatalog(manifest)) return locale === 'en' ? Object.freeze({ locale, messages: Object.freeze({}) }) : undefined;
    const url = this.#catalogURLs.get(manifest.key);
    if (!url) return undefined;
    let pending = this.#catalogs.get(manifest.key);
    if (!pending) {
      pending = loadCatalog(manifest, url);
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

let registry: CompiledLanguageRegistry | undefined;
export function compiledLanguageRegistry(): CompiledLanguageRegistry {
  registry ??= new CompiledLanguageRegistry(builtInLanguageManifests, new Map([
    [banglaLanguageManifestJSON.key, banglaLanguageCatalogURL],
  ]));
  return registry;
}

async function loadCatalog(manifest: LanguageManifest, url: URL): Promise<LanguageMessageCatalog> {
  const parsed = parseMO(await readFile(url));
  if (parsed.headers.get('language') !== manifest.locale) throw new Error(`Language ${manifest.key} catalog locale does not match its manifest.`);
  const messages: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [id, translations] of parsed.messages) {
    if (id.includes('\0') || id.includes('\u0004') || !translations[0]) continue;
    messages[id] = translations[0];
  }
  return Object.freeze({ locale: manifest.locale, messages: Object.freeze(messages) });
}
