import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import yauzl from 'yauzl';
import { InvalidMarketplaceInputError, MarketplaceArtifactError } from './errors.ts';
import type {
  MarketplaceArtifactStore,
  MarketplaceInstallCandidate,
  MarketplaceManifest,
  StoredMarketplaceArtifact,
} from './types.ts';

export const MAX_MARKETPLACE_ARTIFACT_BYTES = 50 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024;
const MAX_FILES = 500;
const MAX_MANIFEST_BYTES = 100_000;
const KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const VERSION = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$/u;

export class FileMarketplaceArtifactStore implements MarketplaceArtifactStore {
  readonly #configuredRoot: string | undefined;

  constructor(root = process.env.PACKAGE_STORAGE_ROOT) {
    this.#configuredRoot = root;
  }

  async put(content: Buffer): Promise<StoredMarketplaceArtifact> {
    if (content.byteLength < 4 || content.byteLength > MAX_MARKETPLACE_ARTIFACT_BYTES) {
      throw new InvalidMarketplaceInputError('Marketplace artifact size is invalid.');
    }
    const sha256 = createHash('sha256').update(content).digest('hex');
    const objectKey = `${sha256.slice(0, 2)}/${sha256.slice(2)}`;
    const target = marketplaceArtifactPath(this.root(), objectKey);
    await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o750 });
    let created = false;
    try {
      await assertStoredArtifact(target, sha256, content.byteLength);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      const temporary = `${target}.upload-${randomUUID()}`;
      try {
        const file = await fs.open(temporary, 'wx', 0o640);
        try { await file.writeFile(content); await file.sync(); } finally { await file.close(); }
        try {
          await fs.link(temporary, target);
          created = true;
        } catch (linkError) {
          if ((linkError as NodeJS.ErrnoException).code !== 'EEXIST') throw linkError;
          await assertStoredArtifact(target, sha256, content.byteLength);
        }
      } catch (writeError) {
        throw writeError;
      } finally {
        await fs.rm(temporary, { force: true });
      }
    }
    return { object_key: objectKey, sha256, size: content.byteLength, created };
  }

  async read(objectKey: string): Promise<Buffer> {
    const content = await fs.readFile(marketplaceArtifactPath(this.root(), objectKey));
    if (content.byteLength < 4 || content.byteLength > MAX_MARKETPLACE_ARTIFACT_BYTES) {
      throw new MarketplaceArtifactError('Marketplace artifact size validation failed.');
    }
    return content;
  }

  remove(objectKey: string): Promise<void> {
    return fs.rm(marketplaceArtifactPath(this.root(), objectKey), { force: true });
  }

  async prepareInstallation(candidate: MarketplaceInstallCandidate): Promise<{ release_path: string }> {
    const root = this.root();
    const content = await fs.readFile(marketplaceArtifactPath(root, candidate.artifact_object_key));
    const checksum = createHash('sha256').update(content).digest('hex');
    if (checksum !== candidate.artifact_sha256) {
      throw new MarketplaceArtifactError('Marketplace artifact checksum validation failed.');
    }
    const manifest = await inspectMarketplaceArchive(content);
    if (!marketplaceManifestsEqual(manifest, candidate.manifest)) {
      throw new MarketplaceArtifactError('Marketplace artifact manifest validation failed.');
    }
    const releasesRoot = path.join(root, 'installed', candidate.package_key);
    const releasePath = path.join(releasesRoot, `${candidate.version}-${candidate.artifact_sha256}`);
    const marker = path.join(releasePath, '.alumnicommons-install.json');
    try {
      const installed = JSON.parse(await fs.readFile(marker, 'utf8')) as { sha256?: unknown; release_id?: unknown };
      if (installed.sha256 !== candidate.artifact_sha256 || installed.release_id !== candidate.release_id) {
        throw new MarketplaceArtifactError('Installed Marketplace release verification failed.');
      }
      await assertInstalledEntries(releasePath, manifest);
      return { release_path: releasePath };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }

    await fs.mkdir(releasesRoot, { recursive: true, mode: 0o750 });
    const temporary = path.join(releasesRoot, `.install-${randomUUID()}`);
    await fs.mkdir(temporary, { mode: 0o750 });
    try {
      await extractMarketplaceArchive(content, temporary);
      await assertInstalledEntries(temporary, manifest);
      await fs.writeFile(path.join(temporary, '.alumnicommons-install.json'), JSON.stringify({
        release_id: candidate.release_id,
        sha256: candidate.artifact_sha256,
      }), { encoding: 'utf8', mode: 0o640, flag: 'wx' });
      await fs.rename(temporary, releasePath);
    } catch (error) {
      await fs.rm(temporary, { recursive: true, force: true });
      if (await destinationWonInstallRace(error, releasePath)) {
        return this.prepareInstallation(candidate);
      }
      throw error;
    }
    return { release_path: releasePath };
  }

  private root(): string {
    if (!this.#configuredRoot) throw new MarketplaceArtifactError('Marketplace package storage is unavailable.');
    return path.resolve(this.#configuredRoot);
  }
}

export function marketplaceManifestsEqual(
  first: MarketplaceManifest,
  second: MarketplaceManifest,
): boolean {
  return isDeepStrictEqual(first, second);
}

export async function destinationWonInstallRace(
  error: unknown,
  releasePath: string,
): Promise<boolean> {
  const code = (error as NodeJS.ErrnoException).code;
  if (code !== 'EEXIST' && code !== 'ENOTEMPTY' && code !== 'EPERM') return false;
  try {
    return (await fs.stat(releasePath)).isDirectory();
  } catch {
    return false;
  }
}

async function assertStoredArtifact(target: string, sha256: string, size: number): Promise<void> {
  const stored = await fs.readFile(target);
  if (stored.byteLength !== size || createHash('sha256').update(stored).digest('hex') !== sha256) {
    throw new MarketplaceArtifactError('Stored Marketplace artifact integrity validation failed.');
  }
}

export async function inspectMarketplaceArchive(content: Buffer): Promise<MarketplaceManifest> {
  if (content.byteLength < 4 || content.byteLength > MAX_MARKETPLACE_ARTIFACT_BYTES
    || content[0] !== 0x50 || content[1] !== 0x4b) {
    throw new InvalidMarketplaceInputError('A valid ZIP package is required.');
  }
  const zip = await openZip(content);
  return new Promise((resolve, reject) => {
    let files = 0;
    let uncompressed = 0;
    let manifestFound = false;
    let parsedManifest: MarketplaceManifest | undefined;
    let manifestRoot = '';
    const archiveFiles = new Set<string>();
    let settled = false;
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      zip.close();
      reject(error instanceof InvalidMarketplaceInputError ? error : new MarketplaceArtifactError('The package archive could not be inspected.', { cause: error }));
    };
    zip.on('error', fail);
    zip.on('entry', (entry) => {
      try {
        validateEntry(entry.fileName, entry.externalFileAttributes);
        if (!entry.fileName.endsWith('/')) {
          files += 1;
          uncompressed += entry.uncompressedSize;
          archiveFiles.add(entry.fileName);
        }
        if (files > MAX_FILES || uncompressed > MAX_UNCOMPRESSED_BYTES) invalid();
        const segments = entry.fileName.split('/').filter(Boolean);
        const isManifest = segments.at(-1) === 'alumnicommons.json' && segments.length <= 2;
        if (!isManifest) return zip.readEntry();
        if (manifestFound || entry.uncompressedSize > MAX_MANIFEST_BYTES) invalid();
        manifestFound = true;
        manifestRoot = segments.length === 2 ? `${segments[0]}/` : '';
        zip.openReadStream(entry, (error, stream) => {
          if (error || !stream) return fail(error ?? new Error('Manifest stream is unavailable.'));
          const chunks: Buffer[] = [];
          let size = 0;
          stream.on('data', (chunk: Buffer) => { size += chunk.byteLength; if (size > MAX_MANIFEST_BYTES) stream.destroy(new Error('Manifest is too large.')); else chunks.push(chunk); });
          stream.on('error', fail);
          stream.on('end', () => {
            try {
              parsedManifest = marketplaceManifest(JSON.parse(Buffer.concat(chunks).toString('utf8')));
              zip.readEntry();
            } catch (manifestError) { fail(manifestError); }
          });
        });
      } catch (error) { fail(error); }
    });
    zip.on('end', () => {
      if (!manifestFound || !parsedManifest) return fail(new InvalidMarketplaceInputError('The package must contain alumnicommons.json.'));
      if (parsedManifest.type === 'module') {
        const expected = new Set([
          `${manifestRoot}alumnicommons.json`,
          `${manifestRoot}server.mjs`,
          `${manifestRoot}LICENSE`,
          `${manifestRoot}THIRD_PARTY_NOTICES.txt`,
        ]);
        if (parsedManifest.serverEntry !== 'server.mjs'
          || archiveFiles.size !== expected.size
          || [...archiveFiles].some((entry) => !expected.has(entry))) {
          return fail(new InvalidMarketplaceInputError('A Module package must contain only its manifest, server bundle, license, and third-party notices.'));
        }
      }
      if (parsedManifest.serverEntry && !archiveFiles.has(`${manifestRoot}${parsedManifest.serverEntry}`)) return fail(new InvalidMarketplaceInputError('The package server entry is missing.'));
      if (parsedManifest.webEntry && !archiveFiles.has(`${manifestRoot}${parsedManifest.webEntry}`)) return fail(new InvalidMarketplaceInputError('The package web entry is missing.'));
      if (!settled) { settled = true; zip.close(); resolve(parsedManifest); }
    });
    zip.readEntry();
  });
}

export function marketplaceManifest(value: unknown): MarketplaceManifest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const input = value as Record<string, unknown>;
  const allowed = ['key', 'type', 'name', 'summary', 'version', 'hostApi', 'allowedScopes', 'dependencies', 'serverEntry', 'webEntry'];
  if (Object.keys(input).some((key) => !allowed.includes(key))) invalid();
  if (typeof input.key !== 'string' || !KEY.test(input.key)) invalid();
  if (input.type !== 'module' && input.type !== 'theme') invalid();
  if (typeof input.name !== 'string' || input.name.trim() !== input.name || input.name.length < 1 || input.name.length > 160) invalid();
  if (typeof input.summary !== 'string' || input.summary.trim() !== input.summary || input.summary.length < 1 || input.summary.length > 500) invalid();
  if (typeof input.version !== 'string' || !VERSION.test(input.version)) invalid();
  if (!Number.isSafeInteger(input.hostApi) || (input.hostApi as number) < 1 || (input.hostApi as number) > 1000) invalid();
  if (!Array.isArray(input.allowedScopes) || input.allowedScopes.length < 1 || input.allowedScopes.some((scope) => !['platform', 'network', 'site'].includes(scope as string))) invalid();
  if (!Array.isArray(input.dependencies) || input.dependencies.length > 50) invalid();
  const dependencies = input.dependencies.map((raw) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) invalid();
    const dependency = raw as Record<string, unknown>;
    if (Object.keys(dependency).some((key) => !['key', 'version'].includes(key)) || typeof dependency.key !== 'string' || !KEY.test(dependency.key) || typeof dependency.version !== 'string' || dependency.version.length < 1 || dependency.version.length > 100) invalid();
    return { key: dependency.key, version: dependency.version };
  });
  if (new Set(dependencies.map(({ key }) => key)).size !== dependencies.length) invalid();
  const serverEntry = optionalEntry(input.serverEntry);
  const webEntry = optionalEntry(input.webEntry);
  if (input.type === 'module' && (serverEntry !== 'server.mjs' || webEntry !== undefined)) invalid();
  if (input.type === 'theme' && (!webEntry || !/\.(?:m?js)$/u.test(webEntry))) invalid();
  return {
    key: input.key, type: input.type, name: input.name, summary: input.summary,
    version: input.version, hostApi: input.hostApi as number,
    allowedScopes: [...new Set(input.allowedScopes)] as MarketplaceManifest['allowedScopes'],
    dependencies, ...(serverEntry ? { serverEntry } : {}), ...(webEntry ? { webEntry } : {}),
  };
}

function optionalEntry(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length < 1 || value.length > 255 || value.includes('\\') || value.startsWith('/') || value.split('/').some((part) => !part || part === '.' || part === '..')) invalid();
  return value;
}

function validateEntry(fileName: string, attributes: number): void {
  if (!fileName || fileName.includes('\\') || fileName.startsWith('/') || /^[A-Za-z]:/u.test(fileName)
    || fileName.split('/').some((part) => part === '..' || part === '.')) invalid();
  const unixMode = (attributes >>> 16) & 0xffff;
  const fileType = unixMode & 0xf000;
  if (fileType && fileType !== 0x8000 && fileType !== 0x4000) invalid();
  if (/\.(?:exe|dll|so|dylib|node|cmd|bat|ps1|sh)$/iu.test(fileName)) invalid();
}

async function assertInstalledEntries(releasePath: string, manifest: MarketplaceManifest): Promise<void> {
  for (const entry of [manifest.serverEntry, manifest.webEntry]) {
    if (!entry) continue;
    const target = path.resolve(releasePath, entry);
    if (!target.startsWith(`${path.resolve(releasePath)}${path.sep}`)) throw new MarketplaceArtifactError('Installed package entry path is invalid.');
    const stat = await fs.stat(target);
    if (!stat.isFile()) throw new MarketplaceArtifactError('Installed package entry is unavailable.');
  }
}

async function extractMarketplaceArchive(content: Buffer, targetRoot: string): Promise<void> {
  const prefix = await marketplaceArchivePrefix(content);
  const zip = await openZip(content);
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      zip.close();
      reject(error);
    };
    zip.on('error', fail);
    zip.on('entry', (entry) => {
      try {
        validateEntry(entry.fileName, entry.externalFileAttributes);
        if (prefix && !entry.fileName.startsWith(prefix)) invalid();
        const relative = prefix ? entry.fileName.slice(prefix.length) : entry.fileName;
        if (!relative) return zip.readEntry();
        const target = path.resolve(targetRoot, relative);
        if (!target.startsWith(`${path.resolve(targetRoot)}${path.sep}`)) invalid();
        if (entry.fileName.endsWith('/')) {
          fs.mkdir(target, { recursive: true, mode: 0o750 }).then(() => zip.readEntry(), fail);
          return;
        }
        fs.mkdir(path.dirname(target), { recursive: true, mode: 0o750 }).then(() => {
          zip.openReadStream(entry, (error, stream) => {
            if (error || !stream) return fail(error ?? new Error('Archive entry is unavailable.'));
            fs.open(target, 'wx', 0o640).then((file) => {
              const write = file.createWriteStream();
              stream.on('error', fail);
              write.on('error', fail);
              write.on('close', () => zip.readEntry());
              stream.pipe(write);
            }, fail);
          });
        }, fail);
      } catch (error) { fail(error); }
    });
    zip.on('end', () => { if (!settled) { settled = true; resolve(); } });
    zip.readEntry();
  });
}

async function marketplaceArchivePrefix(content: Buffer): Promise<string> {
  const zip = await openZip(content);
  return new Promise((resolve, reject) => {
    let prefix: string | undefined;
    zip.on('error', reject);
    zip.on('entry', (entry) => {
      const segments = entry.fileName.split('/').filter(Boolean);
      if (segments.at(-1) === 'alumnicommons.json' && segments.length <= 2) {
        prefix = segments.length === 2 ? `${segments[0]}/` : '';
      }
      zip.readEntry();
    });
    zip.on('end', () => prefix === undefined
      ? reject(new InvalidMarketplaceInputError('The package must contain alumnicommons.json.'))
      : resolve(prefix));
    zip.readEntry();
  });
}

function openZip(content: Buffer): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) => yauzl.fromBuffer(content, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => error || !zip ? reject(error ?? new Error('ZIP is unavailable.')) : resolve(zip)));
}

/** Resolve a validated content-addressed artifact key below the configured root. */
export function marketplaceArtifactPath(root: string, objectKey: string): string {
  if (!/^[a-f0-9]{2}\/[a-f0-9]{62}$/u.test(objectKey)) throw new MarketplaceArtifactError('Marketplace artifact path is invalid.');
  const result = path.resolve(root, objectKey);
  if (!result.startsWith(`${root}${path.sep}`)) throw new MarketplaceArtifactError('Marketplace artifact path is invalid.');
  return result;
}

function invalid(): never {
  throw new InvalidMarketplaceInputError('Marketplace package is invalid.');
}
