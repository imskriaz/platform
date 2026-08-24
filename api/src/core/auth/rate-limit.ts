import { isIP } from 'node:net';

const SITE_WINDOW_MS = 60_000;
const SITE_ATTEMPTS = 120;
const CLIENT_WINDOW_MS = 5 * 60_000;
const CLIENT_ATTEMPTS = 20;
const MAXIMUM_SITE_BUCKETS = 1_024;
const MAXIMUM_CLIENT_BUCKETS = 4_096;

type AttemptBucket = { timestamps: number[] };
type AttemptClock = { now(): number };

export type PasswordAttemptAdmission = {
  allowed: boolean;
  retryAfterSeconds: number;
};

export interface PasswordAttemptLimiterContract {
  consume(siteId: string, clientKey: string): PasswordAttemptAdmission;
}

export class PasswordAttemptLimiter implements PasswordAttemptLimiterContract {
  private readonly sites = new Map<string, AttemptBucket>();
  private readonly clients = new Map<string, AttemptBucket>();
  private readonly siteLimit: number;
  private readonly siteWindowMs: number;
  private readonly clientLimit: number;
  private readonly clientWindowMs: number;
  private readonly clock: AttemptClock;

  constructor(
    siteLimit = SITE_ATTEMPTS,
    siteWindowMs = SITE_WINDOW_MS,
    clientLimit = CLIENT_ATTEMPTS,
    clientWindowMs = CLIENT_WINDOW_MS,
    clock: AttemptClock = { now: Date.now },
  ) {
    for (const value of [siteLimit, siteWindowMs, clientLimit, clientWindowMs]) {
      if (!Number.isSafeInteger(value) || value < 1) {
        throw new Error('Password attempt limits are invalid.');
      }
    }
    this.siteLimit = siteLimit;
    this.siteWindowMs = siteWindowMs;
    this.clientLimit = clientLimit;
    this.clientWindowMs = clientWindowMs;
    this.clock = clock;
  }

  consume(siteId: string, clientKey: string): PasswordAttemptAdmission {
    const now = this.clock.now();
    const siteAdmission = consumeBucket(
      this.sites,
      `site:${boundedKey(siteId)}`,
      this.siteLimit,
      this.siteWindowMs,
      MAXIMUM_SITE_BUCKETS,
      now,
    );
    if (!siteAdmission.allowed) return siteAdmission;
    return consumeBucket(
      this.clients,
      `site:${boundedKey(siteId)}:client:${boundedKey(clientKey)}`,
      this.clientLimit,
      this.clientWindowMs,
      MAXIMUM_CLIENT_BUCKETS,
      now,
    );
  }
}

export function passwordRequestClientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded && forwarded.length <= 256) {
    const firstAddress = forwarded.split(',', 1)[0]?.trim() ?? '';
    if (isIP(firstAddress)) return firstAddress;
  }
  const realAddress = request.headers.get('x-real-ip')?.trim() ?? '';
  if (realAddress.length <= 64 && isIP(realAddress)) return realAddress;
  return 'unattributed';
}

type PasswordAttemptRateLimitState = typeof globalThis & {
  alumniCommonsPasswordAttemptLimiter?: PasswordAttemptLimiter;
};

export function passwordAttemptLimiter(): PasswordAttemptLimiter {
  const state = globalThis as PasswordAttemptRateLimitState;
  state.alumniCommonsPasswordAttemptLimiter ??= new PasswordAttemptLimiter();
  return state.alumniCommonsPasswordAttemptLimiter;
}

function consumeBucket(
  buckets: Map<string, AttemptBucket>,
  key: string,
  limit: number,
  windowMs: number,
  maximumBuckets: number,
  now: number,
): PasswordAttemptAdmission {
  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((timestamp) => timestamp > now - windowMs);
  if (bucket.timestamps.length >= limit) {
    touch(buckets, key, bucket, maximumBuckets);
    const retryAt = (bucket.timestamps[0] ?? now) + windowMs;
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((retryAt - now) / 1_000)) };
  }
  bucket.timestamps.push(now);
  touch(buckets, key, bucket, maximumBuckets);
  return { allowed: true, retryAfterSeconds: 0 };
}

function touch(
  buckets: Map<string, AttemptBucket>,
  key: string,
  bucket: AttemptBucket,
  maximumBuckets: number,
): void {
  buckets.delete(key);
  buckets.set(key, bucket);
  while (buckets.size > maximumBuckets) {
    const oldest = buckets.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    buckets.delete(oldest);
  }
}

function boundedKey(value: string): string {
  const normalized = value.trim();
  return normalized.length > 0 && normalized.length <= 160 ? normalized : 'unattributed';
}
