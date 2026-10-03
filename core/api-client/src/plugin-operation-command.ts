/** Shared bounds for durable Plugin operation intent, admission and receipts. */
export const pluginOperationCommandPolicy = Object.freeze({
  lifetimeMs: 86_400_000,
  futureSkewMs: 30_000,
  maximumPendingPerUserSite: 256,
  cleanupBatch: 64,
  maximumRequestBodyBytes: 512 * 1_024,
  maximumBrowserCommandBytes: 512 * 1_024 + 8_192,
  maximumReceiptBytes: 65_536,
  maximumRecordWitnesses: 128,
  maximumCapabilities: 128,
});

const keyPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u;
const validTime = (value: number): boolean => Number.isSafeInteger(value) && value >= 0 && value < 2 ** 48;

/** Syntax only; identity never grants authorization or tenant access. */
export function isPluginOperationCommandKey(value: unknown): value is string {
  return typeof value === 'string' && value.length === 36 && keyPattern.test(value);
}

/** The UUID's immutable time denies expired intent even after receipt pruning. */
export function pluginOperationCommandExpiry(key: unknown, now = Date.now()): number | null {
  if (!isPluginOperationCommandKey(key) || !validTime(now)) return null;
  const created = Number.parseInt(key.slice(0, 13).replace('-', ''), 16);
  const expiry = created + pluginOperationCommandPolicy.lifetimeMs;
  return created > now + pluginOperationCommandPolicy.futureSkewMs || expiry <= now ? null : expiry;
}

export function createPluginOperationCommandKey(now = Date.now()): string {
  if (!validTime(now)) throw new TypeError('Invalid Plugin command time.');
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const time = now.toString(16).padStart(12, '0');
  const random = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${time.slice(0, 8)}-${time.slice(8)}-7${random.slice(1, 4)}-${((bytes[2]! & 0x3f) | 0x80).toString(16)}${random.slice(6, 8)}-${random.slice(8, 20)}`;
}
