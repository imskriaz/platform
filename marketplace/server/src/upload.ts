import { MAX_MARKETPLACE_ARTIFACT_BYTES } from '@alumnicommons/marketplace-client';
import { InvalidMarketplaceInputError } from './errors.ts';

const MAX_MULTIPART_OVERHEAD_BYTES = 64 * 1024;
const BOUNDARY = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,70}$/u;

export const MAX_MARKETPLACE_UPLOAD_BYTES = MAX_MARKETPLACE_ARTIFACT_BYTES
  + MAX_MULTIPART_OVERHEAD_BYTES;

export class MarketplaceUploadGate {
  #active = 0;
  readonly limit: number;

  constructor(limit = 2) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 8) {
      throw new Error('Marketplace upload concurrency limit is invalid.');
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

export function extractMarketplaceUpload(contentType: string | undefined, body: Buffer): Buffer {
  const boundary = multipartBoundary(contentType);
  if (body.byteLength > MAX_MARKETPLACE_UPLOAD_BYTES) invalid();
  const opening = Buffer.from(`--${boundary}\r\n`, 'ascii');
  if (!body.subarray(0, opening.length).equals(opening)) invalid();
  const headerEnd = body.indexOf('\r\n\r\n', opening.length, 'ascii');
  if (headerEnd < 0 || headerEnd - opening.length > 16 * 1024) invalid();
  const headers = body.subarray(opening.length, headerEnd).toString('latin1');
  if (!/^content-disposition:\s*form-data;[^\r\n]*\bname="file"(?:;[^\r\n]*)?$/imu.test(headers)
    || /\r\ncontent-disposition:/iu.test(headers)) invalid();

  const closing = Buffer.from(`\r\n--${boundary}--`, 'ascii');
  const closingAt = body.lastIndexOf(closing);
  if (closingAt < headerEnd + 4) invalid();
  const anotherPart = Buffer.from(`\r\n--${boundary}\r\n`, 'ascii');
  if (body.indexOf(anotherPart, headerEnd + 4) >= 0) invalid();
  const trailer = body.subarray(closingAt + closing.length).toString('ascii');
  if (trailer !== '' && trailer !== '\r\n') invalid();
  const content = body.subarray(headerEnd + 4, closingAt);
  if (content.byteLength < 4 || content.byteLength > MAX_MARKETPLACE_ARTIFACT_BYTES) invalid();
  return content;
}

function multipartBoundary(contentType: string | undefined): string {
  if (!contentType) invalid();
  const match = /^multipart\/form-data\s*;\s*boundary=(?:"([^"]+)"|([^;\s]+))\s*$/iu.exec(contentType);
  const boundary = match?.[1] ?? match?.[2];
  if (!boundary || !BOUNDARY.test(boundary)) invalid();
  return boundary;
}

function invalid(): never {
  throw new InvalidMarketplaceInputError('Marketplace archive upload is invalid.');
}
