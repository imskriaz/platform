// Includes worst-case JSON escaping of the OpenAPI Post content bounds.
export const postMutationBodyLimitBytes = 256 * 1_024;

/** One bounded creation-command policy for the browser and API. */
export const postCreationCommandPolicy = Object.freeze({
  lifetimeMs: 24 * 60 * 60 * 1_000,
  futureSkewMs: 30_000,
  maximumPendingPerUserSite: 256,
  cleanupBatch: 64,
  maximumBrowserCommandBytes: postMutationBodyLimitBytes,
});

const keyPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;

/** UUIDv7 time is immutable: pruning expired metadata never enables replay. */
export function postCommandExpiry(key: unknown, now = Date.now()): number | null {
  if (typeof key !== 'string' || !keyPattern.test(key) || !Number.isSafeInteger(now)) return null;
  const created = Number.parseInt(key.slice(0, 13).replace('-', ''), 16);
  const expires = created + postCreationCommandPolicy.lifetimeMs;
  return created > now + postCreationCommandPolicy.futureSkewMs || expires <= now ? null : expires;
}

export function createPostCommandKey(now = Date.now()): string {
  if (!Number.isSafeInteger(now) || now < 0 || now >= 2 ** 48) throw new Error('Invalid command time.');
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const time = now.toString(16).padStart(12, '0');
  const random = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${time.slice(0, 8)}-${time.slice(8)}-7${random.slice(1, 4)}-${((bytes[2]! & 0x3f) | 0x80).toString(16)}${random.slice(6, 8)}-${random.slice(8, 20)}`;
}
