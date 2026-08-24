import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  FileMarketplaceArtifactStore,
  type MarketplaceArtifactStore,
  type MarketplaceInstallCandidate,
  type StoredMarketplaceArtifact,
} from '@alumnicommons/marketplace-client';

const OBJECT_DIRECTORY = /^[a-f0-9]{2}$/u;
const RECOVERY_GRACE_MS = 24 * 60 * 60_000;

export type MarketplaceArtifactRecovery = {
  recoverTemporaryArtifacts(): Promise<void>;
};

/** Adds installation-directory lifecycle management to the shared content-addressed store. */
export class ManagedMarketplaceArtifactStore implements MarketplaceArtifactStore, MarketplaceArtifactRecovery {
  readonly #delegate: FileMarketplaceArtifactStore;
  readonly #root: string | undefined;

  constructor(root = process.env.PACKAGE_STORAGE_ROOT) {
    const resolvedRoot = root ? path.resolve(root) : undefined;
    if (resolvedRoot === path.parse(resolvedRoot ?? '').root) {
      throw new Error('PACKAGE_STORAGE_ROOT must not be a filesystem root.');
    }
    this.#root = resolvedRoot;
    this.#delegate = new FileMarketplaceArtifactStore(root);
  }

  put(content: Buffer): Promise<StoredMarketplaceArtifact> {
    return this.#delegate.put(content);
  }

  read(objectKey: string): Promise<Buffer> {
    return this.#delegate.read(objectKey);
  }

  remove(objectKey: string): Promise<void> {
    return this.#delegate.remove(objectKey);
  }

  prepareInstallation(candidate: MarketplaceInstallCandidate): Promise<{ release_path: string }> {
    return this.#delegate.prepareInstallation(candidate);
  }

  async recoverTemporaryArtifacts(): Promise<void> {
    const root = this.#requiredRoot();
    const cutoff = Date.now() - RECOVERY_GRACE_MS;
    await recoverUploadFiles(root, cutoff);
  }

  #requiredRoot(): string {
    if (!this.#root) throw new Error('PACKAGE_STORAGE_ROOT is required.');
    return this.#root;
  }
}

export function artifactRecovery(
  store: Pick<MarketplaceArtifactStore, 'prepareInstallation'>,
): MarketplaceArtifactRecovery | undefined {
  const candidate = store as Pick<MarketplaceArtifactStore, 'prepareInstallation'> & Partial<MarketplaceArtifactRecovery>;
  return typeof candidate.recoverTemporaryArtifacts === 'function'
    ? candidate as Pick<MarketplaceArtifactStore, 'prepareInstallation'> & MarketplaceArtifactRecovery
    : undefined;
}

async function recoverUploadFiles(root: string, cutoff: number): Promise<void> {
  const entries = await openDirectory(root);
  if (!entries) return;
  for await (const directoryEntry of entries) {
    if (!directoryEntry.isDirectory() || !OBJECT_DIRECTORY.test(directoryEntry.name)) continue;
    const directoryPath = path.join(root, directoryEntry.name);
    const objects = await openDirectory(directoryPath);
    if (!objects) continue;
    for await (const objectEntry of objects) {
      if (!objectEntry.isFile() || !/^[a-f0-9]{62}\.upload-[0-9a-f-]+$/u.test(objectEntry.name)) continue;
      const target = path.join(directoryPath, objectEntry.name);
      if (await olderThan(target, cutoff)) await fs.rm(target, { force: true });
    }
    await removeEmptyDirectory(directoryPath);
  }
}

async function olderThan(target: string, cutoff: number): Promise<boolean> {
  try {
    return (await fs.lstat(target)).mtimeMs < cutoff;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

async function openDirectory(target: string): Promise<Awaited<ReturnType<typeof fs.opendir>> | undefined> {
  try {
    return await fs.opendir(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

async function removeEmptyDirectory(target: string): Promise<void> {
  try {
    await fs.rmdir(target);
  } catch (error) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
  }
}
