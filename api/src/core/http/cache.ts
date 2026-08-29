import { createHash } from 'node:crypto';

const MAX_REVISION_LENGTH = 512;

export type CachePolicy = {
  maxAgeSeconds: number;
  shared?: boolean;
  staleWhileRevalidateSeconds?: number;
};

export function revisionEtag(revision: string): string {
  if (typeof revision !== 'string' || revision.length === 0 || revision.length > MAX_REVISION_LENGTH) {
    throw new TypeError('A bounded non-empty revision is required.');
  }
  const digest = createHash('sha256').update(revision, 'utf8').digest('base64url');
  return `"${digest}"`;
}

export function cacheControl(policy: CachePolicy): string {
  const maxAge = boundedSeconds(policy.maxAgeSeconds, 'maxAgeSeconds');
  const scope = policy.shared ? 'public' : 'private';
  const stale = policy.staleWhileRevalidateSeconds === undefined
    ? ''
    : `, stale-while-revalidate=${boundedSeconds(policy.staleWhileRevalidateSeconds, 'staleWhileRevalidateSeconds')}`;
  return `${scope}, max-age=${maxAge}, must-revalidate${stale}`;
}

/** Returns a 304 response when If-None-Match matches the representation revision. */
export function conditionalResponse(request: Request, response: Response, revision: string, policy: CachePolicy): Response {
  const etag = revisionEtag(revision);
  const headers = new Headers(response.headers);
  headers.set('ETag', etag);
  headers.set('Cache-Control', cacheControl(policy));
  headers.set('Vary', 'Accept-Encoding');
  const ifNoneMatch = request.headers.get('if-none-match');
  if (ifNoneMatch && matchesEtag(ifNoneMatch, etag) && (request.method === 'GET' || request.method === 'HEAD')) {
    return new Response(null, { status: 304, headers });
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function matchesEtag(header: string, etag: string): boolean {
  return header.split(',').some((candidate) => {
    const normalized = candidate.trim();
    return normalized === '*' || normalized === etag || normalized === `W/${etag}`;
  });
}

function boundedSeconds(value: number, name: string): number {
  if (!Number.isInteger(value) || value < 0 || value > 31_536_000) throw new RangeError(`${name} is out of bounds.`);
  return value;
}

