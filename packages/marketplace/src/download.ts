import { constants as fsConstants, promises as fs } from 'node:fs';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { MAX_MARKETPLACE_ARTIFACT_BYTES } from '@alumnicommons/marketplace-client';
import { MarketplaceArtifactError } from './errors.ts';

const OBJECT_KEY = /^[a-f0-9]{2}\/[a-f0-9]{62}$/u;
const DOWNLOAD_STREAM_BUFFER_BYTES = 64 * 1024;

export const MAX_CONCURRENT_MARKETPLACE_DOWNLOADS = 8;

export type MarketplaceArtifactDownload = {
  content: Readable;
  size: number;
};

export class MarketplaceDownloadGate {
  #active = 0;
  readonly limit: number;

  constructor(limit = MAX_CONCURRENT_MARKETPLACE_DOWNLOADS) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 32) {
      throw new Error('Marketplace download concurrency limit is invalid.');
    }
    this.limit = limit;
  }

  acquire(): (() => void) | undefined {
    if (this.#active >= this.limit) return undefined;
    this.#active += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.#active -= 1;
    };
  }
}

export class FileMarketplaceDownloadStore {
  readonly #configuredRoot: string | undefined;

  constructor(root = process.env.PACKAGE_STORAGE_ROOT) {
    this.#configuredRoot = root;
  }

  async open(objectKey: string): Promise<MarketplaceArtifactDownload> {
    const target = safePath(this.root(), objectKey);
    let file: Awaited<ReturnType<typeof fs.open>> | undefined;
    try {
      file = await fs.open(target, fsConstants.O_RDONLY);
      const details = await file.stat();
      if (!details.isFile()
        || details.size < 4
        || details.size > MAX_MARKETPLACE_ARTIFACT_BYTES) {
        throw new MarketplaceArtifactError('Marketplace artifact size validation failed.');
      }
      const content = file.createReadStream({
        autoClose: true,
        highWaterMark: DOWNLOAD_STREAM_BUFFER_BYTES,
      });
      file = undefined;
      return { content, size: details.size };
    } catch (error) {
      await file?.close().catch(() => undefined);
      if (error instanceof MarketplaceArtifactError) throw error;
      throw new MarketplaceArtifactError('Marketplace package storage is unavailable.', { cause: error });
    }
  }

  private root(): string {
    if (!this.#configuredRoot) {
      throw new MarketplaceArtifactError('Marketplace package storage is unavailable.');
    }
    return path.resolve(this.#configuredRoot);
  }
}

export function pipeMarketplaceDownload(
  download: MarketplaceArtifactDownload,
  destination: Writable,
): Promise<void> {
  return pipeline(download.content, destination);
}

function safePath(root: string, objectKey: string): string {
  if (!OBJECT_KEY.test(objectKey)) {
    throw new MarketplaceArtifactError('Marketplace artifact path is invalid.');
  }
  const result = path.resolve(root, objectKey);
  if (!result.startsWith(`${root}${path.sep}`)) {
    throw new MarketplaceArtifactError('Marketplace artifact path is invalid.');
  }
  return result;
}
