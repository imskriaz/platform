import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { assertTransactionContext, withTransaction, type TransactionContext } from '../../database/pool.ts';

const SITE_WINDOW_MS = 60_000;
const SITE_ATTEMPTS = 120;
const CLIENT_WINDOW_MS = 5 * 60_000;
const CLIENT_ATTEMPTS = 20;
const MAXIMUM_SITE_BUCKETS = 1_024;
const MAXIMUM_CLIENT_BUCKETS = 4_096;
const POSTGRES_CLEANUP_BATCH_SIZE = 64;

type AttemptBucket = { timestamps: number[] };
type AttemptClock = { now(): number };

export type PasswordAttemptAdmission = {
  allowed: boolean;
  retryAfterSeconds: number;
};

export interface PasswordAttemptLimiterContract {
  consume(siteId: string, clientKey: string, networkId?: string): PasswordAttemptAdmission | Promise<PasswordAttemptAdmission>;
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

type RateLimitClock = { now(): number };
type RateLimitTransactionRunner = <T>(context: TransactionContext, operation: (client: import('pg').PoolClient) => Promise<T>) => Promise<T>;

/**
 * Uses one atomic PostgreSQL row per site/window partition so every monolith
 * process shares the same password admission decision without Redis.
 */
export class PostgresPasswordAttemptLimiter implements PasswordAttemptLimiterContract {
  readonly #runTransaction: RateLimitTransactionRunner;
  readonly #clock: RateLimitClock;
  readonly #siteLimit: number;
  readonly #siteWindowMs: number;
  readonly #clientLimit: number;
  readonly #clientWindowMs: number;

  constructor(
    runTransaction: RateLimitTransactionRunner = withTransaction,
    siteLimit = SITE_ATTEMPTS,
    siteWindowMs = SITE_WINDOW_MS,
    clientLimit = CLIENT_ATTEMPTS,
    clientWindowMs = CLIENT_WINDOW_MS,
    clock: RateLimitClock = { now: Date.now },
  ) {
    for (const value of [siteLimit, siteWindowMs, clientLimit, clientWindowMs]) {
      if (!Number.isSafeInteger(value) || value < 1) throw new Error('Password attempt limits are invalid.');
    }
    // The schema caps request_count at 100,000; reserve one count for rejection.
    if (siteLimit >= 100_000 || clientLimit >= 100_000) {
      throw new Error('Password attempt limits exceed the PostgreSQL bucket capacity.');
    }
    if (siteWindowMs > CLIENT_WINDOW_MS || clientWindowMs > CLIENT_WINDOW_MS) {
      throw new Error('PostgreSQL password attempt windows exceed the five-minute retention bound.');
    }
    this.#runTransaction = runTransaction;
    this.#siteLimit = siteLimit;
    this.#siteWindowMs = siteWindowMs;
    this.#clientLimit = clientLimit;
    this.#clientWindowMs = clientWindowMs;
    this.#clock = clock;
  }

  async consume(siteId: string, clientKey: string, networkId?: string): Promise<PasswordAttemptAdmission> {
    if (!siteId || !networkId) return { allowed: false, retryAfterSeconds: 60 };
    const context = { networkId, siteId, authentication: true };
    try {
      assertTransactionContext(context);
    } catch {
      return { allowed: false, retryAfterSeconds: 60 };
    }
    const now = new Date(this.#clock.now());
    return this.#runTransaction(
      context,
      async (client) => {
        const site = await consumePostgresBucket(client, siteId, digest('site'), now, this.#siteLimit, this.#siteWindowMs);
        if (!site.allowed) return site;
        const clientBucket = digest(`client:${boundedKey(clientKey)}`);
        // The Site upsert holds the shared lock through cleanup and capacity admission.
        await client.query(`
          WITH candidates AS MATERIALIZED (
            SELECT ctid, bucket_key, window_started_at FROM runtime_rate_limit_buckets
            WHERE site_id = $1::BIGINT ORDER BY bucket_key LIMIT $4::INTEGER
          )
          DELETE FROM runtime_rate_limit_buckets
          WHERE site_id = $1::BIGINT AND ctid = ANY (ARRAY (
            SELECT ctid FROM candidates
            WHERE bucket_key <> $2 AND bucket_key <> $6 AND window_started_at <= $3::TIMESTAMPTZ
            LIMIT $5::INTEGER
          ))
        `, [siteId, digest('site'), new Date(now.getTime() - CLIENT_WINDOW_MS).toISOString(),
          MAXIMUM_CLIENT_BUCKETS + 1, POSTGRES_CLEANUP_BATCH_SIZE, clientBucket]);
        const capacity = await client.query<{ available: boolean }>(`
          SELECT EXISTS (
            SELECT 1 FROM runtime_rate_limit_buckets WHERE site_id = $1::BIGINT AND bucket_key = $2
          ) OR (
            SELECT COUNT(*) FROM (
              SELECT 1 FROM runtime_rate_limit_buckets WHERE site_id = $1::BIGINT ORDER BY bucket_key LIMIT $3::INTEGER
            ) AS bounded
          ) < $3::INTEGER AS available
        `, [siteId, clientBucket, MAXIMUM_CLIENT_BUCKETS + 1]);
        if (capacity.rows[0]?.available !== true) {
          return { allowed: false, retryAfterSeconds: Math.ceil(CLIENT_WINDOW_MS / 1_000) };
        }
        return consumePostgresBucket(client, siteId, clientBucket, now, this.#clientLimit, this.#clientWindowMs);
      },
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
  platformPasswordAttemptLimiter?: PasswordAttemptLimiter;
  platformPostgresPasswordAttemptLimiter?: PostgresPasswordAttemptLimiter;
};

export function passwordAttemptLimiter(environment: NodeJS.ProcessEnv = process.env): PasswordAttemptLimiterContract {
  const state = globalThis as PasswordAttemptRateLimitState;
  if (environment.DATABASE_URL) {
    state.platformPostgresPasswordAttemptLimiter ??= new PostgresPasswordAttemptLimiter();
    return state.platformPostgresPasswordAttemptLimiter;
  }
  state.platformPasswordAttemptLimiter ??= new PasswordAttemptLimiter();
  return state.platformPasswordAttemptLimiter;
}

async function consumePostgresBucket(
  client: import('pg').PoolClient,
  siteId: string,
  bucketKey: string,
  now: Date,
  limit: number,
  windowMs: number,
): Promise<PasswordAttemptAdmission> {
  const result = await client.query<{ window_started_at: Date; request_count: number }>(`
    INSERT INTO runtime_rate_limit_buckets (site_id, bucket_key, window_started_at, request_count)
    VALUES ($1::BIGINT, $2, $3::TIMESTAMPTZ, 1)
    ON CONFLICT (site_id, bucket_key) DO UPDATE
    SET window_started_at = CASE
          WHEN runtime_rate_limit_buckets.window_started_at <= $3::TIMESTAMPTZ - ($4::BIGINT * INTERVAL '1 millisecond')
            THEN $3::TIMESTAMPTZ
          ELSE runtime_rate_limit_buckets.window_started_at
        END,
        request_count = CASE
          WHEN runtime_rate_limit_buckets.window_started_at <= $3::TIMESTAMPTZ - ($4::BIGINT * INTERVAL '1 millisecond')
            THEN 1
          WHEN runtime_rate_limit_buckets.request_count <= $5::INTEGER
            THEN runtime_rate_limit_buckets.request_count + 1
          ELSE runtime_rate_limit_buckets.request_count
        END
    RETURNING window_started_at, request_count
  `, [siteId, bucketKey, now.toISOString(), windowMs, limit]);
  const row = result.rows[0];
  if (!row) throw new Error('Rate-limit bucket update returned no row.');
  // The conflicting row is locked by the upsert and saturates at limit + 1,
  // keeping both the first over-limit attempt and subsequent attempts denied.
  const allowed = Number(row.request_count) <= limit;
  return {
    allowed,
    retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((new Date(row.window_started_at).getTime() + windowMs - now.getTime()) / 1_000)),
  };
}

function digest(value: string): string {
  return createHash('sha256').update(`platform-rate-limit:${value}`, 'utf8').digest('hex');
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
