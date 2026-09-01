import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import yauzl from 'yauzl';
import { hasLanguageCatalog, parseLanguageManifest as parseCoreLanguageManifest, parsePluginManifest as parseCorePluginManifest, parseThemeManifest as parseCoreThemeManifest } from '@platform/extensions';
import { validateDeclarativeThemeAssets } from '@platform/extensions/declarative-theme';
import { validateGettextCatalogSet } from '@platform/i18n';
import { InvalidMarketplaceInputError, MarketplaceArtifactError } from './errors.ts';
import type {
  LanguageArtifactInstallCandidate, LanguageArtifactStore, LanguageManifest,
  PluginArtifactInstallCandidate, PluginArtifactStore, PluginManifest,
  StoredMarketplaceArtifact, ThemeArtifactInstallCandidate, ThemeArtifactStore, ThemeManifest,
} from './types.ts';

export const MAX_MARKETPLACE_ARTIFACT_BYTES = 50 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
const MAX_FILES = 500;
const MAX_MANIFEST_BYTES = 100_000;
const REQUIRED_THEME_TEMPLATES = Object.freeze([
  'index', 'single', 'page', 'archive', 'category', 'tag', 'author', 'search', 'singular', 'not-found',
]);
const THEME_TEMPLATE_ENTRY = /^([a-z][a-z0-9.-]{0,63})\.html$/u;

class FileArtifactStore {
  readonly #root: string | undefined;
  constructor(root = process.env.MARKETPLACE_STORAGE_ROOT) { this.#root = root; }
  async put(content: Buffer): Promise<StoredMarketplaceArtifact> {
    if (content.byteLength < 4 || content.byteLength > MAX_MARKETPLACE_ARTIFACT_BYTES) throw new InvalidMarketplaceInputError('Marketplace artifact size is invalid.');
    const sha256 = createHash('sha256').update(content).digest('hex');
    const objectKey = `${sha256.slice(0, 2)}/${sha256.slice(2)}`;
    const target = marketplaceArtifactPath(this.root(), objectKey);
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o750 });
    let created = false;
    try { await assertStoredArtifact(target, sha256, content.byteLength); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      const temporary = `${target}.upload-${randomUUID()}`;
      try {
        const file = await fs.open(temporary, 'wx', 0o640);
        try { await file.writeFile(content); await file.sync(); } finally { await file.close(); }
        try { await fs.link(temporary, target); created = true; }
        catch (linkError) { if ((linkError as NodeJS.ErrnoException).code !== 'EEXIST') throw linkError; await assertStoredArtifact(target, sha256, content.byteLength); }
      } finally { await fs.rm(temporary, { force: true }); }
    }
    return { object_key: objectKey, sha256, size: content.byteLength, created };
  }
  read(objectKey: string) { return fs.readFile(marketplaceArtifactPath(this.root(), objectKey)); }
  remove(objectKey: string) { return fs.rm(marketplaceArtifactPath(this.root(), objectKey), { force: true }); }
  async prepare(candidate: PluginArtifactInstallCandidate | ThemeArtifactInstallCandidate | LanguageArtifactInstallCandidate, keyName: 'plugin_key' | 'theme_key' | 'language_key'): Promise<{ release_path: string }> {
    const root = this.root();
    let content: Buffer;
    try {
      content = await fs.readFile(marketplaceArtifactPath(root, candidate.artifact_object_key));
    } catch (error) {
      if (error instanceof MarketplaceArtifactError) throw error;
      throw new MarketplaceArtifactError('Marketplace artifact could not be read.', { cause: error });
    }
    if (createHash('sha256').update(content).digest('hex') !== candidate.artifact_sha256) throw new MarketplaceArtifactError('Marketplace artifact checksum validation failed.');
    const manifest = keyName === 'plugin_key' ? await inspectPluginArchive(content) : keyName === 'theme_key' ? await inspectThemeArchive(content) : await inspectLanguageArchive(content);
    if (!isDeepStrictEqual(manifest, candidate.manifest)) throw new MarketplaceArtifactError('Marketplace artifact manifest validation failed.');
    const releaseKey = 'plugin_key' in candidate
      ? candidate.plugin_key
      : 'theme_key' in candidate
        ? candidate.theme_key
        : candidate.language_key;
    const authorityDirectory = keyName === 'plugin_key' ? 'plugins' : keyName === 'theme_key' ? 'themes' : 'languages';
    const releasesRoot = path.join(root, 'installed', authorityDirectory, releaseKey);
    const releasePath = path.join(releasesRoot, `${candidate.version}-${candidate.artifact_sha256}`);
    const marker = path.join(releasePath, '.extension-install.json');
    try {
      const installed = JSON.parse(await fs.readFile(marker, 'utf8')) as { sha256?: unknown; release_id?: unknown };
      if (installed.sha256 !== candidate.artifact_sha256 || installed.release_id !== candidate.release_id) throw new MarketplaceArtifactError('Installed release verification failed.');
      await assertInstalledEntries(releasePath, manifest);
      return { release_path: releasePath };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        if (error instanceof MarketplaceArtifactError) throw error;
        throw new MarketplaceArtifactError('Installed release verification failed.', { cause: error });
      }
    }
    await fs.mkdir(releasesRoot, { recursive: true, mode: 0o750 });
    const temporary = path.join(releasesRoot, `.install-${randomUUID()}`);
    await fs.mkdir(temporary, { mode: 0o750 });
    try {
      await extractArchive(content, temporary);
      await assertInstalledEntries(temporary, manifest);
      await fs.writeFile(path.join(temporary, '.extension-install.json'), JSON.stringify({ release_id: candidate.release_id, sha256: candidate.artifact_sha256 }), { encoding: 'utf8', mode: 0o640, flag: 'wx' });
      await fs.rename(temporary, releasePath);
    } catch (error) { await fs.rm(temporary, { recursive: true, force: true }); if (await destinationWonInstallRace(error, releasePath)) return this.prepare(candidate, keyName); throw error; }
    return { release_path: releasePath };
  }
  private root(): string { if (!this.#root) throw new MarketplaceArtifactError('Marketplace artifact storage is unavailable.'); return path.resolve(this.#root); }
}

export class FilePluginArtifactStore extends FileArtifactStore implements PluginArtifactStore {
  prepareInstallation(candidate: PluginArtifactInstallCandidate) { return this.prepare(candidate, 'plugin_key'); }
}
export class FileThemeArtifactStore extends FileArtifactStore implements ThemeArtifactStore {
  prepareInstallation(candidate: ThemeArtifactInstallCandidate) { return this.prepare(candidate, 'theme_key'); }
}
export class FileLanguageArtifactStore extends FileArtifactStore implements LanguageArtifactStore {
  prepareInstallation(candidate: LanguageArtifactInstallCandidate) { return this.prepare(candidate, 'language_key'); }
}

export async function inspectPluginArchive(content: Buffer): Promise<PluginManifest> {
  const { manifest, files, root } = await inspectArchive(content, parsePluginManifest);
  const expected = new Set([`${root}manifest.json`, `${root}server.mjs`, `${root}LICENSE`, `${root}THIRD_PARTY_NOTICES.txt`]);
  if (manifest.serverEntry !== 'server.mjs' || files.size !== expected.size || [...files].some((entry) => !expected.has(entry))) invalid('A Plugin archive contains unexpected files.');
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
      slots: ['content'],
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
  assertArchiveEntry(inspected.fileEntries, inspected.root, inspected.manifest.templateEntry!, 'Language');
  assertArchiveEntry(inspected.fileEntries, inspected.root, inspected.manifest.sourceEntry!, 'Language');
  assertArchiveEntry(inspected.fileEntries, inspected.root, inspected.manifest.translationEntry!, 'Language');
  const expected = new Set([
    `${inspected.root}manifest.json`,
    `${inspected.root}${inspected.manifest.templateEntry}`,
    `${inspected.root}${inspected.manifest.sourceEntry}`,
    `${inspected.root}${inspected.manifest.translationEntry}`,
  ]);
  if (inspected.fileEntries.size !== expected.size || [...inspected.fileEntries].some((entry) => !expected.has(entry))) {
    invalid('A Language archive contains unexpected files.');
  }
  const assets = await readArchiveEntries(content, expected);
  try {
    validateGettextCatalogSet({
      manifest: {
        locale: inspected.manifest.locale,
        textDomain: inspected.manifest.textDomain,
        templateEntry: inspected.manifest.templateEntry!,
        sourceEntry: inspected.manifest.sourceEntry!,
        translationEntry: inspected.manifest.translationEntry!,
      },
      pot: assets.get(`${inspected.root}${inspected.manifest.templateEntry!}`)!.toString('utf8'),
      po: assets.get(`${inspected.root}${inspected.manifest.sourceEntry!}`)!.toString('utf8'),
      mo: assets.get(`${inspected.root}${inspected.manifest.translationEntry!}`)!,
    });
  } catch (error) {
    throw new InvalidMarketplaceInputError('The Language archive catalogs are invalid.', { cause: error });
  }
  return inspected.manifest;
}

async function inspectArchive<T>(content: Buffer, parse: (value: unknown) => T): Promise<{ manifest: T; files: Set<string>; fileEntries: Set<string>; root: string }> {
  if (content.byteLength < 4 || content.byteLength > MAX_MARKETPLACE_ARTIFACT_BYTES || content[0] !== 0x50 || content[1] !== 0x4b) invalid('A valid ZIP archive is required.');
  const zip = await openZip(content);
  return new Promise((resolve, reject) => {
    let manifest: T | undefined;
    let settled = false;
    let fileCount = 0;
    let total = 0;
    let root = '';
    const files = new Set<string>();
    const fileEntries = new Set<string>();
    const fail = (error: unknown) => { if (settled) return; settled = true; zip.close(); reject(error instanceof InvalidMarketplaceInputError ? error : new MarketplaceArtifactError('The archive could not be inspected.', { cause: error })); };
    zip.on('error', fail);
    zip.on('entry', (entry) => {
      try {
        validateEntry(entry.fileName, entry.externalFileAttributes);
        if (files.has(entry.fileName)) invalid('Archive entries are duplicated.');
        files.add(entry.fileName);
        if (!entry.fileName.endsWith('/')) { fileEntries.add(entry.fileName); fileCount += 1; total += entry.uncompressedSize; }
        if (fileCount > MAX_FILES || total > MAX_UNCOMPRESSED_BYTES) invalid('Archive limits were exceeded.');
        const segments = entry.fileName.split('/').filter(Boolean);
        if (segments.at(-1) !== 'manifest.json' || segments.length > 2) return zip.readEntry();
        if (manifest !== undefined || entry.uncompressedSize > MAX_MANIFEST_BYTES) invalid('The archive manifest is invalid.');
        root = segments.length === 2 ? `${segments[0]}/` : '';
        zip.openReadStream(entry, (error, stream) => {
          if (error || !stream) return fail(error ?? new Error('Manifest stream unavailable.'));
          const chunks: Buffer[] = []; stream.on('data', (chunk: Buffer) => chunks.push(chunk)); stream.on('error', fail);
          stream.on('end', () => {
            try {
              manifest = parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
              zip.readEntry();
            } catch (parseError) {
              fail(parseError);
            }
          });
        });
      } catch (error) { fail(error); }
    });
    zip.on('end', () => {
      if (settled) return;
      if (manifest === undefined) return fail(new InvalidMarketplaceInputError('The archive must contain manifest.json.'));
      if (root && [...files].some((name) => !name.startsWith(root))) return fail(new InvalidMarketplaceInputError('Archive paths must share one root.'));
      settled = true;
      zip.close();
      resolve({ manifest, files, fileEntries, root });
    });
    zip.readEntry();
  });
}

function assertArchiveEntry(files: Set<string>, root: string, entry: string, label: 'Theme' | 'Language'): void {
  if (!files.has(`${root}${entry}`)) invalid(`A ${label} archive is missing its declared entry file.`);
}

function parsePluginManifest(value: unknown): PluginManifest { try { return parseCorePluginManifest(value); } catch { invalid('The archive manifest is invalid.'); } }
function parseThemeManifest(value: unknown): ThemeManifest { try { return parseCoreThemeManifest(value); } catch { invalid('The archive manifest is invalid.'); } }
function parseLanguageManifest(value: unknown): LanguageManifest { try { return parseCoreLanguageManifest(value); } catch { invalid('The archive manifest is invalid.'); } }

async function archiveNames(content: Buffer): Promise<Set<string>> { const zip = await openZip(content); return new Promise((resolve, reject) => { const names = new Set<string>(); zip.on('error', reject); zip.on('entry', (entry) => { names.add(entry.fileName); zip.readEntry(); }); zip.on('end', () => { zip.close(); resolve(names); }); zip.readEntry(); }); }
async function readArchiveEntries(content: Buffer, requested: ReadonlySet<string>): Promise<ReadonlyMap<string, Buffer>> {
  const zip = await openZip(content);
  return new Promise((resolve, reject) => {
    const entries = new Map<string, Buffer>();
    let settled = false;
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      zip.close();
      reject(error);
    };
    zip.on('error', fail);
    zip.on('entry', (entry) => {
      if (!requested.has(entry.fileName)) return zip.readEntry();
      zip.openReadStream(entry, (error, stream) => {
        if (error || !stream) return fail(error ?? new Error('Archive entry stream unavailable.'));
        const chunks: Buffer[] = [];
        stream.on('data', (chunk: Buffer) => chunks.push(chunk));
        stream.on('error', fail);
        stream.on('end', () => {
          entries.set(entry.fileName, Buffer.concat(chunks));
          zip.readEntry();
        });
      });
    });
    zip.on('end', () => {
      if (settled) return;
      if ([...requested].some((name) => !entries.has(name))) return fail(new InvalidMarketplaceInputError('The archive is missing a required entry.'));
      settled = true;
      zip.close();
      resolve(entries);
    });
    zip.readEntry();
  });
}
function archiveRoot(names: Set<string>): string { const manifest = [...names].find((name) => name.endsWith('manifest.json')); return manifest?.includes('/') ? `${manifest.split('/')[0]}/` : ''; }
async function extractArchive(content: Buffer, targetRoot: string): Promise<void> { const prefix = archiveRoot(await archiveNames(content)); const zip = await openZip(content); await new Promise<void>((resolve, reject) => { let done = false; const fail = (error: unknown) => { if (done) return; done = true; zip.close(); reject(error); }; zip.on('error', fail); zip.on('entry', (entry) => { try { validateEntry(entry.fileName, entry.externalFileAttributes); if (prefix && !entry.fileName.startsWith(prefix)) return fail(new InvalidMarketplaceInputError('Archive paths are invalid.')); const relative = prefix ? entry.fileName.slice(prefix.length) : entry.fileName; if (!relative) return zip.readEntry(); const target = path.resolve(targetRoot, relative); if (!target.startsWith(`${path.resolve(targetRoot)}${path.sep}`)) return fail(new InvalidMarketplaceInputError('Archive paths are invalid.')); if (entry.fileName.endsWith('/')) return void fs.mkdir(target, { recursive: true }).then(() => zip.readEntry(), fail); void fs.mkdir(path.dirname(target), { recursive: true }).then(() => zip.openReadStream(entry, (error, stream) => { if (error || !stream) return fail(error ?? new Error('Archive entry unavailable.')); void fs.open(target, 'wx', 0o640).then((file) => { const output = file.createWriteStream(); stream.on('error', fail); output.on('error', fail); output.on('close', () => zip.readEntry()); stream.pipe(output); }, fail); }), fail); } catch (error) { fail(error); } }); zip.on('end', () => { if (!done) { done = true; resolve(); } }); zip.readEntry(); }); }
async function assertInstalledEntries(root: string, manifest: PluginManifest | ThemeManifest | LanguageManifest): Promise<void> { const entries = 'serverEntry' in manifest ? [manifest.serverEntry] : 'styleEntry' in manifest ? [manifest.styleEntry, manifest.themeConfigEntry] : [manifest.templateEntry!, manifest.sourceEntry!, manifest.translationEntry!]; for (const entry of entries) { const target = path.resolve(root, entry); if (!target.startsWith(`${path.resolve(root)}${path.sep}`)) throw new MarketplaceArtifactError('Installed entry is unavailable.'); try { if (!(await fs.stat(target)).isFile()) throw new MarketplaceArtifactError('Installed entry is unavailable.'); } catch (error) { if (error instanceof MarketplaceArtifactError) throw error; throw new MarketplaceArtifactError('Installed entry is unavailable.', { cause: error }); } } }
async function assertStoredArtifact(target: string, sha256: string, size: number): Promise<void> { const content = await fs.readFile(target); if (content.byteLength !== size || createHash('sha256').update(content).digest('hex') !== sha256) throw new MarketplaceArtifactError('Stored artifact integrity validation failed.'); }
export function marketplaceArtifactPath(root: string, objectKey: string): string { if (!/^[a-f0-9]{2}\/[a-f0-9]{62}$/u.test(objectKey)) throw new MarketplaceArtifactError('Marketplace artifact path is invalid.'); const result = path.resolve(root, objectKey); if (!result.startsWith(`${path.resolve(root)}${path.sep}`)) throw new MarketplaceArtifactError('Marketplace artifact path is invalid.'); return result; }
export async function destinationWonInstallRace(error: unknown, releasePath: string): Promise<boolean> { const code = (error as NodeJS.ErrnoException).code; if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(code ?? '')) return false; try { return (await fs.stat(releasePath)).isDirectory(); } catch { return false; } }
function validateEntry(name: string, attributes: number): void { if (!name || name.includes('\0') || name.includes('\\') || name.startsWith('/') || /^[A-Za-z]:/u.test(name) || name.split('/').some((part) => part === '..' || part === '.')) invalid('Archive paths are invalid.'); const fileType = ((attributes >>> 16) & 0xffff) & 0xf000; if (fileType && fileType !== 0x8000 && fileType !== 0x4000) invalid('Archive entries are invalid.'); if (/\.(?:exe|dll|so|dylib|node|cmd|bat|ps1|sh)$/iu.test(name)) invalid('Archive entries are not allowed.'); }
function openZip(content: Buffer): Promise<yauzl.ZipFile> { return new Promise((resolve, reject) => yauzl.fromBuffer(content, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => error || !zip ? reject(error ?? new Error('ZIP is unavailable.')) : resolve(zip))); }
function invalid(message: string): never { throw new InvalidMarketplaceInputError(message); }
