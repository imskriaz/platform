import { validateLanguageCatalog, type LanguageManifest } from './service.ts';
import { englishLanguageManifest } from '@alumnicommons/language-english';
import { banglaLanguageCatalogURL, banglaLanguageManifest } from '@alumnicommons/language-bangla';
import { readFile } from 'node:fs/promises';
import { parseMO } from '@alumnicommons/i18n';

export type LanguageMessageCatalog = Readonly<{ locale: string; messages: Readonly<Record<string, string>> }>;

export class CompiledLanguageRegistry {
  readonly #manifests: readonly LanguageManifest[];
  readonly #catalogURLs: ReadonlyMap<string, URL>;
  readonly #catalogs = new Map<string, Promise<LanguageMessageCatalog>>();

  constructor(manifests: readonly LanguageManifest[], catalogURLs: ReadonlyMap<string, URL> = new Map()) {
    this.#manifests = validateLanguageCatalog(manifests);
    for (const [key, url] of catalogURLs) {
      const manifest = this.#manifests.find((candidate) => candidate.key === key);
      if (!manifest?.catalog || url.protocol !== 'file:') throw new Error(`Compiled Language catalog ${JSON.stringify(key)} is invalid.`);
    }
    this.#catalogURLs = new Map(catalogURLs);
  }

  manifests(): readonly LanguageManifest[] { return this.#manifests; }

  async catalog(locale: string): Promise<LanguageMessageCatalog | undefined> {
    const manifest = this.#manifests.find((candidate) => candidate.locale === locale);
    if (!manifest?.catalog) return locale === 'en' ? Object.freeze({ locale, messages: Object.freeze({}) }) : undefined;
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
  englishLanguageManifest,
  banglaLanguageManifest,
] satisfies readonly LanguageManifest[]);

let registry: CompiledLanguageRegistry | undefined;
export function compiledLanguageRegistry(): CompiledLanguageRegistry {
  registry ??= new CompiledLanguageRegistry(builtInLanguageManifests, new Map([
    [banglaLanguageManifest.key, banglaLanguageCatalogURL],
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
