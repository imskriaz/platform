import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { finished } from 'node:stream/promises';
import { isDeepStrictEqual } from 'node:util';
import yauzl from 'yauzl';
import { hasLanguageCatalog, MAX_EXTENSION_ARCHIVE_UNCOMPRESSED_BYTES, MAX_LANGUAGE_CATALOG_CACHE_BYTES, PLUGIN_UI_MAX_BYTES, parseLanguageManifest as parseCoreLanguageManifest, parsePluginManifest as parseCorePluginManifest, parseThemeManifest as parseCoreThemeManifest } from '@platform/extensions';
import { DECLARATIVE_THEME_SLOTS, validateDeclarativeThemeAssets } from '@platform/extensions/declarative-theme';
import { validateGettextCatalogSet } from '@platform/i18n';
import { InvalidMarketplaceInputError, MarketplaceArtifactError } from './errors.ts';
import { validatedStorageRoot } from './storage.ts';
import type {
  ArtifactStorageControl, ArchiveExtractionBudget, LanguageArtifactInstallCandidate, LanguageArtifactStore, LanguageManifest,
  PluginArtifactInstallCandidate, PluginArtifactStore, PluginManifest,
  StoredMarketplaceArtifact, ThemeArtifactInstallCandidate, ThemeArtifactStore, ThemeManifest,
} from './types.ts';

export const MAX_MARKETPLACE_ARTIFACT_BYTES = 50 * 1024 * 1024;
const MAX_FILES = 500;
const ARCHIVE_FILE_IO_BYTES = 64 * 1024;
const MAX_MANIFEST_BYTES = 100_000;
const REQUIRED_THEME_TEMPLATES = Object.freeze([
  'index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found',
]);
const THEME_TEMPLATE_ENTRY = /^([a-z][a-z0-9.-]{0,63})\.html$/u;

class FileArtifactStore {
  readonly #root: string | undefined;
  readonly #control: ArtifactStorageControl | undefined;
  constructor(root = process.env.EXTENSION_STORAGE_ROOT, control?: ArtifactStorageControl) { this.#root = root; this.#control = control; }
  withPin<T>(operation: () => Promise<T>): Promise<T> { return this.#control ? this.#control.withPin(operation) : operation(); }
  async retainRuntimeRelease(releasePath: string): Promise<void> { await this.#control?.retainRuntimeRelease?.(releasePath); }
  async put(content: Buffer): Promise<StoredMarketplaceArtifact> {
    if (content.byteLength < 4 || content.byteLength > MAX_MARKETPLACE_ARTIFACT_BYTES) throw new InvalidMarketplaceInputError('Marketplace artifact size is invalid.');
    if (!this.#control) return this.putReserved(content, () => {});
    return this.withPin(async () => {
      const hash = createHash('sha256').update(content).digest('hex');
      const key = `${hash.slice(0, 2)}/${hash.slice(2)}`;
      try {
        await assertStoredArtifact(marketplaceArtifactPath(this.root(), key), hash, content.byteLength, this.root());
        return { object_key: key, sha256: hash, size: content.byteLength, created: false };
      } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      // Directory + upload + published hard-link may coexist before unlink.
      return this.#control!.withReservation(content.byteLength * 2, 3, (assertActive) => this.putReserved(content, assertActive));
    });
  }
  private async putReserved(content: Buffer, assertActive: () => void): Promise<StoredMarketplaceArtifact> {
    assertActive();
    const sha256 = createHash('sha256').update(content).digest('hex');
    const objectKey = `${sha256.slice(0, 2)}/${sha256.slice(2)}`;
    const target = marketplaceArtifactPath(this.root(), objectKey);
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o750 });
    await assertArtifactParent(this.root(), target);
    let created = false;
    try { await assertStoredArtifact(target, sha256, content.byteLength, this.root()); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      const temporary = `${target}.upload-${randomUUID()}`;
      try {
        const file = await fs.open(temporary, 'wx', 0o640);
        try { assertActive(); await file.writeFile(content); assertActive(); await file.sync(); } finally { await file.close(); }
        assertActive();
        try { await fs.link(temporary, target); created = true; }
        catch (linkError) { if ((linkError as NodeJS.ErrnoException).code !== 'EEXIST') throw linkError; await assertStoredArtifact(target, sha256, content.byteLength, this.root()); }
      } finally { await fs.rm(temporary, { force: true }); }
    }
    assertActive(); return { object_key: objectKey, sha256, size: content.byteLength, created };
  }
  read(objectKey: string) { return this.withPin(() => readArtifactFile(marketplaceArtifactPath(this.root(), objectKey), MAX_MARKETPLACE_ARTIFACT_BYTES, this.root())); }
  remove(objectKey: string) {
    if (this.#control) throw new MarketplaceArtifactError('Managed artifacts require reference-safe storage recovery.');
    return fs.rm(marketplaceArtifactPath(this.root(), objectKey), { force: true });
  }
  async prepare(candidate: PluginArtifactInstallCandidate | ThemeArtifactInstallCandidate | LanguageArtifactInstallCandidate, keyName: 'plugin_key' | 'theme_key' | 'language_key', budget?: ArchiveExtractionBudget): Promise<{ release_path: string }> {
    return this.withPin(() => this.preparePinned(candidate, keyName, budget));
  }
  private async preparePinned(candidate: PluginArtifactInstallCandidate | ThemeArtifactInstallCandidate | LanguageArtifactInstallCandidate, keyName: 'plugin_key' | 'theme_key' | 'language_key', budget?: ArchiveExtractionBudget): Promise<{ release_path: string }> {
    const root = this.root();
    let content: Buffer;
    try {
      content = await readArtifactFile(marketplaceArtifactPath(root, candidate.artifact_object_key), MAX_MARKETPLACE_ARTIFACT_BYTES, root);
    } catch (error) {
      if (error instanceof MarketplaceArtifactError) throw error;
      throw new MarketplaceArtifactError('Marketplace artifact could not be read.', { cause: error });
    }
    if (createHash('sha256').update(content).digest('hex') !== candidate.artifact_sha256) throw new MarketplaceArtifactError('Marketplace artifact checksum validation failed.');
    const manifest = keyName === 'plugin_key' ? await inspectPluginArchive(content) : keyName === 'theme_key' ? await inspectThemeArchive(content) : await inspectLanguageArchive(content);
    let expectedManifest: PluginManifest | ThemeManifest | LanguageManifest;
    try { expectedManifest = keyName === 'plugin_key' ? parsePluginManifest(candidate.manifest) : keyName === 'theme_key' ? parseThemeManifest(candidate.manifest) : parseLanguageManifest(candidate.manifest); }
    catch (error) { throw new MarketplaceArtifactError('Marketplace artifact manifest validation failed.', { cause: error }); }
    if (!isDeepStrictEqual(manifest, expectedManifest)) throw new MarketplaceArtifactError('Marketplace artifact manifest validation failed.');
    const releaseKey = 'plugin_key' in candidate
      ? candidate.plugin_key
      : 'theme_key' in candidate
        ? candidate.theme_key
        : candidate.language_key;
    const authorityDirectory = keyName === 'plugin_key' ? 'plugins' : keyName === 'theme_key' ? 'themes' : 'languages';
    if (releaseKey !== manifest.key || candidate.version !== manifest.version) throw new MarketplaceArtifactError('Marketplace artifact identity validation failed.');
    const expandedBytes = await archiveExpandedBytes(content);
    budget?.reserveExpandedBytes(`${authorityDirectory}:${releaseKey}@${candidate.version}:${candidate.artifact_sha256}`, expandedBytes);
    const releasesRoot = path.join(root, 'installed', authorityDirectory, releaseKey);
    const releasePath = path.join(releasesRoot, `${candidate.version}-${candidate.artifact_sha256}`);
    try {
      await assertArtifactParent(root, path.join(releasePath, '.extension-install.json'));
      await verifyPreparedRelease(content, releasePath, manifest, candidate);
      return { release_path: releasePath };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        if (error instanceof MarketplaceArtifactError) throw error;
        throw new MarketplaceArtifactError('Installed release verification failed.', { cause: error });
      }
    }
    const extract = async (assertActive: () => void) => {
    assertActive(); await fs.mkdir(releasesRoot, { recursive: true, mode: 0o750 });
    await assertArtifactParent(root, path.join(releasesRoot, '.owning-parent'));
    const temporary = path.join(releasesRoot, `.install-${randomUUID()}`);
    await fs.mkdir(temporary, { mode: 0o750 });
    try {
      await extractArchive(content, temporary, assertActive);
      await assertInstalledEntries(temporary, manifest);
      await assertInstalledArchiveIntegrity(content, temporary);
      assertActive(); await fs.writeFile(path.join(temporary, '.extension-install.json'), JSON.stringify({ release_id: candidate.release_id, sha256: candidate.artifact_sha256 }), { encoding: 'utf8', mode: 0o640, flag: 'wx' });
      assertActive();
      await fs.rename(temporary, releasePath);
    } catch (error) {
      await fs.rm(temporary, { recursive: true, force: true });
      if (!(await destinationWonInstallRace(error, releasePath))) throw error;
      // Verify a concurrent winner once. A missing marker or partial directory
      // is a failed installation, never another extraction attempt.
      try { await verifyPreparedRelease(content, releasePath, manifest, candidate); }
      catch (verificationError) { throw new MarketplaceArtifactError('Installed release verification failed.', { cause: verificationError }); }
    }
    assertActive(); return { release_path: releasePath };
    };
    const paths = new Set<string>();
    for (const name of await archiveNames(content)) {
      const segments = name.replace(/\/$/u, '').split('/');
      if (segments.length > 32) invalid('Archive path depth exceeds its limit.');
      for (let index = 1; index <= segments.length; index += 1) paths.add(segments.slice(0, index).join('/'));
    }
    return this.#control ? this.#control.withReservation(expandedBytes + 1024, paths.size + 8, extract) : extract(() => {});
  }
  private root(): string {
    try { return validatedStorageRoot('Artifact storage', this.#root); }
    catch { throw new MarketplaceArtifactError('Artifact storage is unavailable.'); }
  }
}

export class FilePluginArtifactStore extends FileArtifactStore implements PluginArtifactStore {
  prepareInstallation(candidate: PluginArtifactInstallCandidate, budget?: ArchiveExtractionBudget) { return this.prepare(candidate, 'plugin_key', budget); }
}
export class FileThemeArtifactStore extends FileArtifactStore implements ThemeArtifactStore {
  prepareInstallation(candidate: ThemeArtifactInstallCandidate, budget?: ArchiveExtractionBudget) { return this.prepare(candidate, 'theme_key', budget); }
}
export class FileLanguageArtifactStore extends FileArtifactStore implements LanguageArtifactStore {
  prepareInstallation(candidate: LanguageArtifactInstallCandidate, budget?: ArchiveExtractionBudget) { return this.prepare(candidate, 'language_key', budget); }
}

async function verifyPreparedRelease(content: Buffer, releasePath: string,
  manifest: PluginManifest | ThemeManifest | LanguageManifest,
  candidate: PluginArtifactInstallCandidate | ThemeArtifactInstallCandidate | LanguageArtifactInstallCandidate): Promise<void> {
  const installed = JSON.parse((await readArtifactFile(path.join(releasePath, '.extension-install.json'), 1024)).toString('utf8')) as { sha256?: unknown; release_id?: unknown };
  if (installed.sha256 !== candidate.artifact_sha256 || installed.release_id !== candidate.release_id) throw new MarketplaceArtifactError('Installed release verification failed.');
  await assertInstalledEntries(releasePath, manifest);
  await assertInstalledArchiveIntegrity(content, releasePath);
}

export async function inspectPluginArchive(content: Buffer): Promise<PluginManifest> {
  const { manifest, files, root } = await inspectArchive(content, parsePluginManifest);
  const expected = new Set([`${root}manifest.json`, `${root}server.mjs`, `${root}LICENSE`, `${root}THIRD_PARTY_NOTICES.txt`]);
  if (manifest.ui) expected.add(`${root}${manifest.ui.entry}`);
  if (manifest.serverEntry !== 'server.mjs' || files.size !== expected.size || [...files].some((entry) => !expected.has(entry))) invalid('A Plugin archive contains unexpected files.');
  if (manifest.ui) {
    const entry = (await readArchiveEntries(content, new Set([`${root}${manifest.ui.entry}`]))).get(`${root}${manifest.ui.entry}`)!;
    if (entry.byteLength < 1 || entry.byteLength > PLUGIN_UI_MAX_BYTES) invalid('The Plugin UI entry exceeds its limit.');
  }
  return manifest;
}
export async function inspectThemeArchive(content: Buffer): Promise<ThemeManifest> {
  const inspected = await inspectArchive(content, parseThemeManifest);
  assertArchiveEntry(inspected.fileEntries, inspected.root, inspected.manifest.styleEntry, 'Theme');
  assertArchiveEntry(inspected.fileEntries, inspected.root, inspected.manifest.themeConfigEntry, 'Theme');
  const templatePrefix = `${inspected.root}${inspected.manifest.templatesDirectory}/`;
  const templateEntries = [...inspected.fileEntries].filter((entry) => entry.startsWith(templatePrefix));
  if (templateEntries.length === 0) invalid('A Theme archive must contain templates.');
  const allowedPrefixes = ['parts/', 'patterns/', 'styles/', inspected.manifest.templatesDirectory].map((directory) => `${inspected.root}${directory}/`);
  const fixedEntries = new Set([
    `${inspected.root}manifest.json`,
    `${inspected.root}${inspected.manifest.styleEntry}`,
    `${inspected.root}${inspected.manifest.themeConfigEntry}`,
  ]);
  if ([...inspected.fileEntries].some((entry) => !fixedEntries.has(entry) && !allowedPrefixes.some((prefix) => entry.startsWith(prefix)))) {
    invalid('A Theme archive contains an unsupported file.');
  }
  const names = new Set([
    `${inspected.root}${inspected.manifest.styleEntry}`,
    `${inspected.root}${inspected.manifest.themeConfigEntry}`,
    ...templateEntries,
  ]);
  const assets = await readArchiveEntries(content, names);
  const templates: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const entry of templateEntries) {
    const relative = entry.slice(templatePrefix.length);
    const match = THEME_TEMPLATE_ENTRY.exec(relative);
    if (!match) invalid('A Theme archive contains an invalid template entry.');
    templates[match[1]!] = assets.get(entry)!.toString('utf8');
  }
  if (inspected.manifest.dependencies.length === 0) {
    for (const name of REQUIRED_THEME_TEMPLATES) {
      if (!Object.hasOwn(templates, name)) invalid(`A root Theme archive is missing ${name}.html.`);
    }
  }
  try {
    validateDeclarativeThemeAssets({
      manifest: inspected.manifest,
      themeConfig: assets.get(`${inspected.root}${inspected.manifest.themeConfigEntry}`)!.toString('utf8'),
      stylesheet: assets.get(`${inspected.root}${inspected.manifest.styleEntry}`)!.toString('utf8'),
      templates,
      slots: DECLARATIVE_THEME_SLOTS,
    });
  } catch (error) {
    throw new InvalidMarketplaceInputError('The Theme archive assets are invalid.', { cause: error });
  }
  return inspected.manifest;
}
export async function inspectLanguageArchive(content: Buffer): Promise<LanguageManifest> {
  const inspected = await inspectArchive(content, parseLanguageManifest);
  if (!hasLanguageCatalog(inspected.manifest)) {
    if (inspected.fileEntries.size !== 1 || !inspected.fileEntries.has(`${inspected.root}manifest.json`)) {
      invalid('A catalog-free Language archive contains unexpected files.');
    }
    return inspected.manifest;
  }
  const expected = new Set([
    `${inspected.root}manifest.json`,
    ...inspected.manifest.catalogs.flatMap((catalog) => [catalog.templateEntry, catalog.sourceEntry, catalog.translationEntry].map((entry) => `${inspected.root}${entry}`)),
  ]);
  for (const catalog of inspected.manifest.catalogs) for (const entry of [catalog.templateEntry, catalog.sourceEntry, catalog.translationEntry]) assertArchiveEntry(inspected.fileEntries, inspected.root, entry, 'Language');
  if (inspected.fileEntries.size !== expected.size || [...inspected.fileEntries].some((entry) => !expected.has(entry))) {
    invalid('A Language archive contains unexpected files.');
  }
  const assets = await readArchiveEntries(content, expected);
  if (inspected.manifest.catalogs.reduce((sum, catalog) => sum + assets.get(`${inspected.root}${catalog.translationEntry}`)!.byteLength, 0) > MAX_LANGUAGE_CATALOG_CACHE_BYTES) invalid('The Language catalogs exceed their aggregate size limit.');
  try {
    for (const catalog of inspected.manifest.catalogs) validateGettextCatalogSet({
      manifest: {
        locale: inspected.manifest.locale,
        ...catalog,
      },
      pot: assets.get(`${inspected.root}${catalog.templateEntry}`)!.toString('utf8'),
      po: assets.get(`${inspected.root}${catalog.sourceEntry}`)!.toString('utf8'),
      mo: assets.get(`${inspected.root}${catalog.translationEntry}`)!,
    });
  } catch (error) {
    throw new InvalidMarketplaceInputError('The Language archive catalogs are invalid.', { cause: error });
  }
  return inspected.manifest;
}

async function inspectArchive<T>(content: Buffer, parse: (value: unknown) => T): Promise<{ manifest: T; files: Set<string>; fileEntries: Set<string>; root: string }> {
  if (content.byteLength < 4 || content.byteLength > MAX_MARKETPLACE_ARTIFACT_BYTES || content[0] !== 0x50 || content[1] !== 0x4b) invalid('A valid ZIP archive is required.');
  let manifest: T | undefined;
  let total = 0;
  let root = '';
  const files = new Set<string>();
  const fileEntries = new Set<string>();
  try {
    await walkArchive(content, async (entry, openStream) => {
      validateEntry(entry.fileName, entry.externalFileAttributes);
      if (files.has(entry.fileName)) invalid('Archive entries are duplicated.');
      files.add(entry.fileName);
      if (files.size > MAX_FILES) invalid('Archive limits were exceeded.');
      if (!entry.fileName.endsWith('/')) {
        if (!Number.isSafeInteger(entry.uncompressedSize) || entry.uncompressedSize < 0) invalid('Archive limits were exceeded.');
        fileEntries.add(entry.fileName); total += entry.uncompressedSize;
      }
      if (total > MAX_EXTENSION_ARCHIVE_UNCOMPRESSED_BYTES) invalid('Archive limits were exceeded.');
      const segments = entry.fileName.split('/').filter(Boolean);
      if (segments.at(-1) !== 'manifest.json' || segments.length > 2) return;
      if (manifest !== undefined || entry.uncompressedSize > MAX_MANIFEST_BYTES) invalid('The archive manifest is invalid.');
      root = segments.length === 2 ? `${segments[0]}/` : '';
      const chunks: Buffer[] = [];
      for await (const chunk of await openStream(entry)) chunks.push(chunk);
      manifest = parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    });
    if (manifest === undefined) invalid('The archive must contain manifest.json.');
    if (root && [...files].some((name) => !name.startsWith(root))) invalid('Archive paths must share one root.');
    return { manifest, files, fileEntries, root };
  } catch (error) {
    if (error instanceof InvalidMarketplaceInputError) throw error;
    throw new MarketplaceArtifactError('The archive could not be inspected.', { cause: error });
  }
}

function assertArchiveEntry(files: Set<string>, root: string, entry: string, label: 'Theme' | 'Language'): void {
  if (!files.has(`${root}${entry}`)) invalid(`A ${label} archive is missing its declared entry file.`);
}

function parsePluginManifest(value: unknown): PluginManifest { try { return parseCorePluginManifest(value); } catch { invalid('The archive manifest is invalid.'); } }
function parseThemeManifest(value: unknown): ThemeManifest { try { return parseCoreThemeManifest(value); } catch { invalid('The archive manifest is invalid.'); } }
function parseLanguageManifest(value: unknown): LanguageManifest { try { return parseCoreLanguageManifest(value); } catch { invalid('The archive manifest is invalid.'); } }

async function archiveNames(content: Buffer): Promise<Set<string>> {
  const names = new Set<string>();
  await walkArchive(content, async (entry) => { names.add(entry.fileName); });
  return names;
}
async function readArchiveEntries(content: Buffer, requested: ReadonlySet<string>): Promise<ReadonlyMap<string, Buffer>> {
  const entries = new Map<string, Buffer>();
  await walkArchive(content, async (entry, openStream) => {
    if (!requested.has(entry.fileName)) return;
    const chunks: Buffer[] = [];
    for await (const chunk of await openStream(entry)) chunks.push(chunk);
    entries.set(entry.fileName, Buffer.concat(chunks));
  });
  if ([...requested].some((name) => !entries.has(name))) invalid('The archive is missing a required entry.');
  return entries;
}

/** Derive expected hashes from the verified archive, never from a writable
 * extraction marker. A modified installed bundle fails before worker startup. */
async function assertInstalledArchiveIntegrity(content: Buffer, releasePath: string): Promise<void> {
  const rootMetadata = await fs.lstat(releasePath);
  if (!rootMetadata.isDirectory() || rootMetadata.isSymbolicLink()) throw new MarketplaceArtifactError('Installed release verification failed.');
  const names = await archiveNames(content);
  const prefix = archiveRoot(names);
  const expected = new Set([...names].filter((name) => !name.endsWith('/')).map((name) => prefix ? name.slice(prefix.length) : name));
  const directories = new Set<string>();
  for (const name of names) {
    const relative = prefix ? name.slice(prefix.length) : name;
    if (relative.endsWith('/') && relative.length > 1) directories.add(relative.slice(0, -1));
  }
  for (const name of expected) {
    const parts = name.split('/');
    for (let index = 1; index < parts.length; index += 1) directories.add(parts.slice(0, index).join('/'));
  }
  const visit = async (directory: string, relative = '') => {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink() || (!entry.isDirectory() && !entry.isFile())) throw new MarketplaceArtifactError('Installed release verification failed.');
      if (entry.isDirectory()) {
        if (!directories.has(name)) throw new MarketplaceArtifactError('Installed release verification failed.');
        await visit(path.join(directory, entry.name), name);
      }
      else if (name !== '.extension-install.json' && !expected.has(name)) throw new MarketplaceArtifactError('Installed release verification failed.');
    }
  };
  await visit(releasePath);
  try {
    await walkArchive(content, async (entry, openStream) => {
      if (entry.fileName.endsWith('/')) return;
      const relative = prefix ? entry.fileName.slice(prefix.length) : entry.fileName;
      const installed = path.join(releasePath, ...relative.split('/'));
      const metadata = await fs.lstat(installed);
      if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size !== entry.uncompressedSize) throw new Error('Installed entry is invalid.');
      const expectedHash = createHash('sha256');
      for await (const chunk of await openStream(entry)) expectedHash.update(chunk);
      const actualHash = createHash('sha256');
      const file = await fs.open(installed, 'r');
      try {
        const buffer = Buffer.allocUnsafe(ARCHIVE_FILE_IO_BYTES);
        let position = 0;
        while (position < entry.uncompressedSize) {
          const maximum = Math.min(buffer.length, entry.uncompressedSize - position);
          const { bytesRead } = await file.read(buffer, 0, maximum, position);
          if (!Number.isSafeInteger(bytesRead) || bytesRead <= 0 || bytesRead > maximum) throw new Error('Installed entry read is invalid.');
          actualHash.update(buffer.subarray(0, bytesRead));
          position += bytesRead;
        }
        if ((await file.read(buffer, 0, 1, position)).bytesRead !== 0) throw new Error('Installed entry size changed.');
      }
      finally { await file.close(); }
      if (expectedHash.digest('hex') !== actualHash.digest('hex')) throw new Error('Installed entry checksum mismatch.');
    });
  } catch (error) { throw new MarketplaceArtifactError('Installed release verification failed.', { cause: error }); }
}
function archiveRoot(names: Set<string>): string { const manifest = [...names].find((name) => name.endsWith('manifest.json')); return manifest?.includes('/') ? `${manifest.split('/')[0]}/` : ''; }
async function extractArchive(content: Buffer, targetRoot: string, assertActive: () => void = () => {}): Promise<void> {
  const prefix = archiveRoot(await archiveNames(content));
  await walkArchive(content, async (entry, openStream) => {
    validateEntry(entry.fileName, entry.externalFileAttributes);
    if (prefix && !entry.fileName.startsWith(prefix)) invalid('Archive paths are invalid.');
    const relative = prefix ? entry.fileName.slice(prefix.length) : entry.fileName;
    if (!relative) return;
    assertActive(); const target = path.resolve(targetRoot, relative);
    if (!target.startsWith(`${path.resolve(targetRoot)}${path.sep}`)) invalid('Archive paths are invalid.');
    if (entry.fileName.endsWith('/')) { await fs.mkdir(target, { recursive: true }); return; }
    await fs.mkdir(path.dirname(target), { recursive: true });
    const stream = await openStream(entry);
    const file = await fs.open(target, 'wx', 0o640);
    try {
      // FileHandle streams with autoClose:false retain a reference until stream
      // disposal; awaiting handle.close() first can deadlock. Direct awaited
      // writes leave one explicit handle owner and handle short writes safely.
      let written = 0;
      for await (const chunk of stream) {
        const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        if (bytes.length > entry.uncompressedSize - written) throw new MarketplaceArtifactError('Archive entry size is invalid.');
        let offset = 0;
        while (offset < bytes.length) {
          assertActive();
          const { bytesWritten } = await file.write(bytes, offset, Math.min(ARCHIVE_FILE_IO_BYTES, bytes.length - offset), null);
          if (!Number.isSafeInteger(bytesWritten) || bytesWritten <= 0 || bytesWritten > Math.min(ARCHIVE_FILE_IO_BYTES, bytes.length - offset)) throw new MarketplaceArtifactError('Archive file write did not make progress.');
          offset += bytesWritten;
          written += bytesWritten;
        }
      }
      if (written !== entry.uncompressedSize) throw new MarketplaceArtifactError('Archive entry size is invalid.');
    }
    finally { await file.close(); }
  });
}

/** Entry processing is sequential; no detached file work may outlive the ZIP
 * failure or release the installation's admission before stream cleanup. */
async function walkArchive(content: Buffer, consume: (entry: yauzl.Entry, openStream: (entry: yauzl.Entry) => Promise<Readable>) => Promise<void>): Promise<void> {
  const zip = await openZip(content);
  const streams = new Set<Readable>();
  let failure: Error | undefined;
  let rejectEntry: ((error: Error) => void) | undefined;
  const fail = (error: unknown) => {
    failure ??= error instanceof Error ? error : new MarketplaceArtifactError('Archive decoding failed.');
    for (const stream of streams) if (!stream.destroyed) stream.destroy(failure);
    rejectEntry?.(failure);
  };
  zip.on('error', fail);
  const openStream = async (entry: yauzl.Entry): Promise<Readable> => {
    if (failure) throw failure;
    const stream = await new Promise<Readable>((resolve, reject) => zip.openReadStream(entry, (error, value) => error || !value ? reject(error ?? new Error('Archive entry unavailable.')) : resolve(value)));
    streams.add(stream);
    stream.on('error', fail);
    stream.once('close', () => { streams.delete(stream); stream.removeListener('error', fail); });
    if (failure) { stream.destroy(failure); throw failure; }
    return stream;
  };
  try {
    while (true) {
      if (failure) throw failure;
      const entry = await new Promise<yauzl.Entry | null>((resolve, reject) => {
        const cleanup = () => { zip.removeListener('entry', onEntry); zip.removeListener('end', onEnd); rejectEntry = undefined; };
        const onEntry = (value: yauzl.Entry) => { cleanup(); resolve(value); };
        const onEnd = () => { cleanup(); resolve(null); };
        rejectEntry = (error) => { cleanup(); reject(error); };
        zip.once('entry', onEntry); zip.once('end', onEnd);
        try { zip.readEntry(); } catch (error) { cleanup(); reject(error); }
      });
      if (!entry) break;
      await consume(entry, openStream);
      if (failure) throw failure;
    }
  } finally {
    const pending = [...streams];
    for (const stream of pending) if (!stream.destroyed) stream.destroy();
    await Promise.allSettled(pending.map((stream) => finished(stream, { cleanup: true })));
    // fromBuffer owns no file descriptor and does not emit a close event.
    // Entry streams above are the physical resources that must settle.
    zip.close();
    zip.removeListener('error', fail);
  }
}

async function archiveExpandedBytes(content: Buffer): Promise<number> {
  const names = new Set<string>(); let total = 0;
  await walkArchive(content, async (entry) => {
    validateEntry(entry.fileName, entry.externalFileAttributes);
    if (names.has(entry.fileName) || names.size >= MAX_FILES) invalid('Archive limits were exceeded.');
    names.add(entry.fileName);
    if (!entry.fileName.endsWith('/')) {
      if (!Number.isSafeInteger(entry.uncompressedSize) || entry.uncompressedSize < 0) invalid('Archive limits were exceeded.');
      total += entry.uncompressedSize;
      if (total > MAX_EXTENSION_ARCHIVE_UNCOMPRESSED_BYTES) invalid('Archive limits were exceeded.');
    }
  });
  return total;
}
async function assertInstalledEntries(root: string, manifest: PluginManifest | ThemeManifest | LanguageManifest): Promise<void> { const entries = 'serverEntry' in manifest ? [manifest.serverEntry] : 'styleEntry' in manifest ? [manifest.styleEntry, manifest.themeConfigEntry] : manifest.catalogs.flatMap((catalog) => [catalog.templateEntry, catalog.sourceEntry, catalog.translationEntry]); for (const entry of entries) { const target = path.resolve(root, entry); if (!target.startsWith(`${path.resolve(root)}${path.sep}`)) throw new MarketplaceArtifactError('Installed entry is unavailable.'); try { if (!(await fs.stat(target)).isFile()) throw new MarketplaceArtifactError('Installed entry is unavailable.'); } catch (error) { if (error instanceof MarketplaceArtifactError) throw error; throw new MarketplaceArtifactError('Installed entry is unavailable.', { cause: error }); } } }
/** Validate the owning descriptor before allocating, bound partial reads and
 * detect truncation/growth. Symlinks never become artifact identities. */
async function assertArtifactParent(root: string, target: string): Promise<void> {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  if (!relative || relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative)) throw new MarketplaceArtifactError('Stored artifact escaped its root.');
  const segments = relative.split(path.sep);
  if (segments.length > 32) throw new MarketplaceArtifactError('Stored artifact depth is invalid.');
  let parent = path.resolve(root);
  for (const segment of segments.slice(0, -1)) {
    parent = path.join(parent, segment); const details = await fs.lstat(parent);
    if (!details.isDirectory() || details.isSymbolicLink()) throw new MarketplaceArtifactError('Stored artifact parent is invalid.');
  }
}
export async function readArtifactFile(target: string, maximum: number, root = path.dirname(target), allowEmpty = false): Promise<Buffer> {
  if (!Number.isSafeInteger(maximum) || maximum < 1) throw new MarketplaceArtifactError('Artifact read bound is invalid.');
  await assertArtifactParent(root, target);
  const link = await fs.lstat(target);
  if (!link.isFile() || link.isSymbolicLink()) throw new MarketplaceArtifactError('Stored artifact is unavailable.');
  const file = await fs.open(target, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.dev !== link.dev || stat.ino !== link.ino || stat.size !== link.size
      || !Number.isSafeInteger(stat.size) || stat.size < (allowEmpty ? 0 : 1) || stat.size > maximum) throw new MarketplaceArtifactError('Stored artifact size is invalid.');
    const content = Buffer.alloc(stat.size); let offset = 0;
    while (offset < content.byteLength) {
      const { bytesRead } = await file.read(content, offset, Math.min(ARCHIVE_FILE_IO_BYTES, content.byteLength - offset), offset);
      if (!Number.isSafeInteger(bytesRead) || bytesRead < 1 || bytesRead > content.byteLength - offset) throw new MarketplaceArtifactError('Stored artifact read did not make progress.');
      offset += bytesRead;
    }
    const extra = Buffer.alloc(1);
    if ((await file.read(extra, 0, 1, offset)).bytesRead !== 0 || (await file.stat()).size !== stat.size) throw new MarketplaceArtifactError('Stored artifact changed during its read.');
    return content;
  } finally { await file.close(); }
}
async function assertStoredArtifact(target: string, sha256: string, size: number, root: string): Promise<void> { const content = await readArtifactFile(target, MAX_MARKETPLACE_ARTIFACT_BYTES, root); if (content.byteLength !== size || createHash('sha256').update(content).digest('hex') !== sha256) throw new MarketplaceArtifactError('Stored artifact integrity validation failed.'); }
export function marketplaceArtifactPath(root: string, objectKey: string): string { if (!/^[a-f0-9]{2}\/[a-f0-9]{62}$/u.test(objectKey)) throw new MarketplaceArtifactError('Marketplace artifact path is invalid.'); const result = path.resolve(root, objectKey); if (!result.startsWith(`${path.resolve(root)}${path.sep}`)) throw new MarketplaceArtifactError('Marketplace artifact path is invalid.'); return result; }
export async function destinationWonInstallRace(error: unknown, releasePath: string): Promise<boolean> { const code = (error as NodeJS.ErrnoException).code; if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(code ?? '')) return false; try { return (await fs.stat(releasePath)).isDirectory(); } catch { return false; } }
function validateEntry(name: string, attributes: number): void { if (!name || name.includes('\0') || name.includes('\\') || name.startsWith('/') || /^[A-Za-z]:/u.test(name) || name.split('/').some((part) => part === '..' || part === '.')) invalid('Archive paths are invalid.'); const fileType = ((attributes >>> 16) & 0xffff) & 0xf000; if (fileType && fileType !== 0x8000 && fileType !== 0x4000) invalid('Archive entries are invalid.'); if (/\.(?:exe|dll|so|dylib|node|cmd|bat|ps1|sh)$/iu.test(name)) invalid('Archive entries are not allowed.'); }
function openZip(content: Buffer): Promise<yauzl.ZipFile> { return new Promise((resolve, reject) => yauzl.fromBuffer(content, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => error || !zip ? reject(error ?? new Error('ZIP is unavailable.')) : resolve(zip))); }
function invalid(message: string): never { throw new InvalidMarketplaceInputError(message); }
