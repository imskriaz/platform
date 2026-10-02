import { MAX_EXTENSION_ARCHIVE_UNCOMPRESSED_BYTES, MAX_EXTENSION_RUNTIME_RELEASES } from '@platform/extensions';
import { MarketplaceArtifactError } from './errors.ts';
import type { ArchiveExtractionBudget } from './types.ts';

export class ArchiveExtractionLimitError extends MarketplaceArtifactError {
  constructor() { super('The installation plan exceeds its expanded archive limit.'); }
}

/** Reservation is per immutable release, not per filesystem attempt. */
export function createArchiveExtractionBudget(maximumBytes: number): ArchiveExtractionBudget {
  if (!Number.isSafeInteger(maximumBytes) || maximumBytes < 1 || maximumBytes > MAX_EXTENSION_ARCHIVE_UNCOMPRESSED_BYTES * MAX_EXTENSION_RUNTIME_RELEASES) {
    throw new TypeError('The expanded archive budget is invalid.');
  }
  const reservations = new Map<string, number>();
  let used = 0;
  return Object.freeze({ reserveExpandedBytes(identity: string, bytes: number): void {
    if (typeof identity !== 'string' || identity.length < 1 || identity.length > 512 ||
      !Number.isSafeInteger(bytes) || bytes < 1 || bytes > MAX_EXTENSION_ARCHIVE_UNCOMPRESSED_BYTES) throw new MarketplaceArtifactError('Expanded archive metadata is invalid.');
    const reserved = reservations.get(identity);
    if (reserved !== undefined) {
      if (reserved !== bytes) throw new MarketplaceArtifactError('Expanded archive metadata is inconsistent.');
      return;
    }
    if (reservations.size >= MAX_EXTENSION_RUNTIME_RELEASES || used + bytes > maximumBytes) throw new ArchiveExtractionLimitError();
    reservations.set(identity, bytes); used += bytes;
  } });
}
