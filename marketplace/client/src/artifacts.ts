import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import yauzl from 'yauzl';
import { validateExtensionIdentity } from '@alumnicommons/extensions';
import { InvalidMarketplaceInputError, MarketplaceArtifactError } from './errors.ts';
import type {
  LanguageArtifactStore, LanguageInstallCandidate, LanguageManifest,
  PluginArtifactStore, PluginInstallCandidate, PluginManifest,
  StoredMarketplaceArtifact, ThemeArtifactStore, ThemeInstallCandidate, ThemeManifest,
} from './types.ts';

export const MAX_MARKETPLACE_ARTIFACT_BYTES = 50 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
const MAX_FILES = 500;
const MAX_MANIFEST_BYTES = 100_000;
const KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const VERSION = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$/u;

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
  async prepare(candidate: PluginInstallCandidate | ThemeInstallCandidate | LanguageInstallCandidate, keyName: 'plugin_key' | 'theme_key' | 'language_key'): Promise<{ release_path: string }> {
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
    if (JSON.stringify(manifest) !== JSON.stringify(candidate.manifest)) throw new MarketplaceArtifactError('Marketplace artifact manifest validation failed.');
    const releaseKey = 'plugin_key' in candidate
      ? candidate.plugin_key
      : 'theme_key' in candidate
        ? candidate.theme_key
        : candidate.language_key;
    const authorityDirectory = keyName === 'plugin_key' ? 'plugins' : keyName === 'theme_key' ? 'themes' : 'languages';
    const releasesRoot = path.join(root, 'installed', authorityDirectory, releaseKey);
    const releasePath = path.join(releasesRoot, `${candidate.version}-${candidate.artifact_sha256}`);
    const marker = path.join(releasePath, '.alumnicommons-install.json');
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
      await fs.writeFile(path.join(temporary, '.alumnicommons-install.json'), JSON.stringify({ release_id: candidate.release_id, sha256: candidate.artifact_sha256 }), { encoding: 'utf8', mode: 0o640, flag: 'wx' });
      await fs.rename(temporary, releasePath);
    } catch (error) { await fs.rm(temporary, { recursive: true, force: true }); if (await destinationWonInstallRace(error, releasePath)) return this.prepare(candidate, keyName); throw error; }
    return { release_path: releasePath };
  }
  private root(): string { if (!this.#root) throw new MarketplaceArtifactError('Marketplace artifact storage is unavailable.'); return path.resolve(this.#root); }
}

export class FilePluginArtifactStore extends FileArtifactStore implements PluginArtifactStore {
  prepareInstallation(candidate: PluginInstallCandidate) { return this.prepare(candidate, 'plugin_key'); }
}
export class FileThemeArtifactStore extends FileArtifactStore implements ThemeArtifactStore {
  prepareInstallation(candidate: ThemeInstallCandidate) { return this.prepare(candidate, 'theme_key'); }
}
export class FileLanguageArtifactStore extends FileArtifactStore implements LanguageArtifactStore {
  prepareInstallation(candidate: LanguageInstallCandidate) { return this.prepare(candidate, 'language_key'); }
}

export async function inspectPluginArchive(content: Buffer): Promise<PluginManifest> {
  const { manifest, files, root } = await inspectArchive(content, parsePluginManifest);
  const expected = new Set([`${root}alumnicommons.json`, `${root}server.mjs`, `${root}LICENSE`, `${root}THIRD_PARTY_NOTICES.txt`]);
  if (manifest.serverEntry !== 'server.mjs' || files.size !== expected.size || [...files].some((entry) => !expected.has(entry))) invalid('A Plugin archive contains unexpected files.');
  return manifest;
}
export async function inspectThemeArchive(content: Buffer): Promise<ThemeManifest> {
  const inspected = await inspectArchive(content, parseThemeManifest);
  assertArchiveEntry(inspected.fileEntries, inspected.root, inspected.manifest.styleEntry, 'Theme');
  assertArchiveEntry(inspected.fileEntries, inspected.root, inspected.manifest.themeConfigEntry, 'Theme');
  if (![...inspected.fileEntries].some((entry) => entry.startsWith(`${inspected.root}${inspected.manifest.templatesDirectory}/`))) invalid('A Theme archive must contain templates.');
  return inspected.manifest;
}
export async function inspectLanguageArchive(content: Buffer): Promise<LanguageManifest> {
  const inspected = await inspectArchive(content, parseLanguageManifest);
  assertArchiveEntry(inspected.fileEntries, inspected.root, inspected.manifest.templateEntry, 'Language');
  assertArchiveEntry(inspected.fileEntries, inspected.root, inspected.manifest.sourceEntry, 'Language');
  assertArchiveEntry(inspected.fileEntries, inspected.root, inspected.manifest.translationEntry, 'Language');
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
        if (segments.at(-1) !== 'alumnicommons.json' || segments.length > 2) return zip.readEntry();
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
      if (manifest === undefined) return fail(new InvalidMarketplaceInputError('The archive must contain alumnicommons.json.'));
      if ([...files].some((name) => root ? !name.startsWith(root) : name.includes('/'))) return fail(new InvalidMarketplaceInputError('Archive paths must share one root.'));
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

function parseBase(value: unknown, expectedEntry: 'serverEntry' | 'themeAssets' | 'languageAssets') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid('The archive manifest is invalid.');
  const input = value as Record<string, unknown>;
  const familyKeys = expectedEntry === 'serverEntry' ? ['serverEntry'] : expectedEntry === 'themeAssets' ? ['styleEntry', 'themeConfigEntry', 'templatesDirectory'] : ['locale', 'textDomain', 'templateEntry', 'sourceEntry', 'translationEntry'];
  const allowed = ['key', 'name', 'summary', 'version', 'hostApi', 'allowedScopes', 'dependencies', ...familyKeys];
  if (Object.keys(input).some((key) => !allowed.includes(key)) || typeof input.key !== 'string' || !KEY.test(input.key) || typeof input.name !== 'string' || input.name.trim() !== input.name || !input.name || input.name.length > 160 || typeof input.summary !== 'string' || input.summary.trim() !== input.summary || !input.summary || input.summary.length > 500 || typeof input.version !== 'string' || !VERSION.test(input.version) || !Number.isSafeInteger(input.hostApi) || (input.hostApi as number) < 1 || (input.hostApi as number) > 1000 || !Array.isArray(input.allowedScopes) || input.allowedScopes.length < 1 || input.allowedScopes.some((scope) => !['platform', 'network', 'site'].includes(scope as string)) || !Array.isArray(input.dependencies) || input.dependencies.length > 50) invalid('The archive manifest is invalid.');
  const dependencies = input.dependencies.map((raw) => { if (!raw || typeof raw !== 'object' || Array.isArray(raw)) invalid('The archive dependencies are invalid.'); const dependency = raw as Record<string, unknown>; if (Object.keys(dependency).some((key) => !['key', 'version'].includes(key)) || typeof dependency.key !== 'string' || !KEY.test(dependency.key) || typeof dependency.version !== 'string' || !dependency.version.trim()) invalid('The archive dependencies are invalid.'); return { key: dependency.key, version: dependency.version }; });
  if (new Set(dependencies.map(({ key }) => key)).size !== dependencies.length) invalid('The archive dependencies are duplicated.');
  const identity = { key: input.key as string, name: input.name as string, summary: input.summary as string, version: input.version as string, hostApi: input.hostApi as number, allowedScopes: [...new Set(input.allowedScopes)] as ('platform' | 'network' | 'site')[], dependencies };
  validateExtensionIdentity(identity, expectedEntry === 'serverEntry' ? 'Plugin' : expectedEntry === 'themeAssets' ? 'Theme' : 'Language');
  return { ...identity, ...input } as Record<string, unknown>;
}
function parsePluginManifest(value: unknown): PluginManifest { const result = parseBase(value, 'serverEntry'); if (result.serverEntry !== 'server.mjs') invalid('A Plugin must expose server.mjs.'); return result as unknown as PluginManifest; }
function parseThemeManifest(value: unknown): ThemeManifest { const result = parseBase(value, 'themeAssets'); if (result.styleEntry !== 'style.css' || result.themeConfigEntry !== 'theme.json' || result.templatesDirectory !== 'templates') invalid('A Theme must expose style.css, theme.json, and templates.'); return result as unknown as ThemeManifest; }
function parseLanguageManifest(value: unknown): LanguageManifest { const result = parseBase(value, 'languageAssets'); if (typeof result.locale !== 'string' || !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test(result.locale) || typeof result.textDomain !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/u.test(result.textDomain) || result.templateEntry !== 'languages/alumnicommons.pot' || typeof result.sourceEntry !== 'string' || !/^languages\/[a-z][a-z0-9-]*-[a-z]{2,3}(?:-[A-Z]{2})?\.po$/u.test(result.sourceEntry) || typeof result.translationEntry !== 'string' || !/^languages\/[a-z][a-z0-9-]*-[a-z]{2,3}(?:-[A-Z]{2})?\.mo$/u.test(result.translationEntry)) invalid('A Language must expose POT, PO, and MO Gettext catalogs.'); return result as unknown as LanguageManifest; }

async function archiveNames(content: Buffer): Promise<Set<string>> { const zip = await openZip(content); return new Promise((resolve, reject) => { const names = new Set<string>(); zip.on('error', reject); zip.on('entry', (entry) => { names.add(entry.fileName); zip.readEntry(); }); zip.on('end', () => { zip.close(); resolve(names); }); zip.readEntry(); }); }
function archiveRoot(names: Set<string>): string { const manifest = [...names].find((name) => name.endsWith('alumnicommons.json')); return manifest?.includes('/') ? `${manifest.split('/')[0]}/` : ''; }
async function extractArchive(content: Buffer, targetRoot: string): Promise<void> { const prefix = archiveRoot(await archiveNames(content)); const zip = await openZip(content); await new Promise<void>((resolve, reject) => { let done = false; const fail = (error: unknown) => { if (done) return; done = true; zip.close(); reject(error); }; zip.on('error', fail); zip.on('entry', (entry) => { try { validateEntry(entry.fileName, entry.externalFileAttributes); if (prefix && !entry.fileName.startsWith(prefix)) return fail(new InvalidMarketplaceInputError('Archive paths are invalid.')); const relative = prefix ? entry.fileName.slice(prefix.length) : entry.fileName; if (!relative) return zip.readEntry(); const target = path.resolve(targetRoot, relative); if (!target.startsWith(`${path.resolve(targetRoot)}${path.sep}`)) return fail(new InvalidMarketplaceInputError('Archive paths are invalid.')); if (entry.fileName.endsWith('/')) return void fs.mkdir(target, { recursive: true }).then(() => zip.readEntry(), fail); void fs.mkdir(path.dirname(target), { recursive: true }).then(() => zip.openReadStream(entry, (error, stream) => { if (error || !stream) return fail(error ?? new Error('Archive entry unavailable.')); void fs.open(target, 'wx', 0o640).then((file) => { const output = file.createWriteStream(); stream.on('error', fail); output.on('error', fail); output.on('close', () => zip.readEntry()); stream.pipe(output); }, fail); }), fail); } catch (error) { fail(error); } }); zip.on('end', () => { if (!done) { done = true; resolve(); } }); zip.readEntry(); }); }
async function assertInstalledEntries(root: string, manifest: PluginManifest | ThemeManifest | LanguageManifest): Promise<void> { const entries = 'serverEntry' in manifest ? [manifest.serverEntry] : 'styleEntry' in manifest ? [manifest.styleEntry, manifest.themeConfigEntry] : [manifest.templateEntry, manifest.sourceEntry, manifest.translationEntry]; for (const entry of entries) { const target = path.resolve(root, entry); if (!target.startsWith(`${path.resolve(root)}${path.sep}`)) throw new MarketplaceArtifactError('Installed entry is unavailable.'); try { if (!(await fs.stat(target)).isFile()) throw new MarketplaceArtifactError('Installed entry is unavailable.'); } catch (error) { if (error instanceof MarketplaceArtifactError) throw error; throw new MarketplaceArtifactError('Installed entry is unavailable.', { cause: error }); } } }
async function assertStoredArtifact(target: string, sha256: string, size: number): Promise<void> { const content = await fs.readFile(target); if (content.byteLength !== size || createHash('sha256').update(content).digest('hex') !== sha256) throw new MarketplaceArtifactError('Stored artifact integrity validation failed.'); }
export function marketplaceArtifactPath(root: string, objectKey: string): string { if (!/^[a-f0-9]{2}\/[a-f0-9]{62}$/u.test(objectKey)) throw new MarketplaceArtifactError('Marketplace artifact path is invalid.'); const result = path.resolve(root, objectKey); if (!result.startsWith(`${path.resolve(root)}${path.sep}`)) throw new MarketplaceArtifactError('Marketplace artifact path is invalid.'); return result; }
export async function destinationWonInstallRace(error: unknown, releasePath: string): Promise<boolean> { const code = (error as NodeJS.ErrnoException).code; if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(code ?? '')) return false; try { return (await fs.stat(releasePath)).isDirectory(); } catch { return false; } }
function validateEntry(name: string, attributes: number): void { if (!name || name.includes('\0') || name.includes('\\') || name.startsWith('/') || /^[A-Za-z]:/u.test(name) || name.split('/').some((part) => part === '..' || part === '.')) invalid('Archive paths are invalid.'); const fileType = ((attributes >>> 16) & 0xffff) & 0xf000; if (fileType && fileType !== 0x8000 && fileType !== 0x4000) invalid('Archive entries are invalid.'); if (/\.(?:exe|dll|so|dylib|node|cmd|bat|ps1|sh)$/iu.test(name)) invalid('Archive entries are not allowed.'); }
function openZip(content: Buffer): Promise<yauzl.ZipFile> { return new Promise((resolve, reject) => yauzl.fromBuffer(content, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => error || !zip ? reject(error ?? new Error('ZIP is unavailable.')) : resolve(zip))); }
function invalid(message: string): never { throw new InvalidMarketplaceInputError(message); }
