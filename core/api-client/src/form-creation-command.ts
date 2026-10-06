/** Shared admission and immutable replay bounds for Form creation and duplication. */
export const formCreationCommandPolicy = Object.freeze({
  lifetimeMs: 24 * 60 * 60 * 1_000,
  futureSkewMs: 30_000,
  maximumPendingPerUserSite: 256,
  cleanupBatch: 64,
  requestTimeoutMs: 30_000,
});

const keyPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;

/** UUIDv7 time survives pruning, so expired commands cannot create another Form. */
export function formCreationCommandExpiry(key: unknown, now = Date.now()): number | null {
  const created = formCreationCommandCreatedAt(key, now);
  if (created === null) return null;
  const expires = created + formCreationCommandPolicy.lifetimeMs;
  return expires <= now ? null : expires;
}

/** Consumers retain their own immutable lifetime without duplicating UUID parsing. */
export function formCreationCommandCreatedAt(key: unknown, now = Date.now()): number | null {
  if (typeof key !== 'string' || !keyPattern.test(key) || !validTime(now)) return null;
  const created = Number.parseInt(key.slice(0, 13).replace('-', ''), 16);
  return created > now + formCreationCommandPolicy.futureSkewMs ? null : created;
}

export function createFormCreationCommandKey(now = Date.now()): string {
  if (!validTime(now)) throw new Error('Invalid command time.');
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const time = now.toString(16).padStart(12, '0');
  for (let index = 0; index < 6; index++) bytes[index] = Number.parseInt(time.slice(index * 2, index * 2 + 2), 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function validTime(now: number): boolean {
  return Number.isSafeInteger(now) && now >= 0 && now < 2 ** 48;
}
