import { createHash } from 'node:crypto';
import {
  FileMarketplaceArtifactStore,
  MAX_MARKETPLACE_ARTIFACT_BYTES,
  type MarketplaceArtifactStore,
  type MarketplaceInstallCandidate,
} from '@alumnicommons/marketplace-client';
import type { MarketplacePage } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';

const PACKAGE_KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const RELEASE_ID = /^[1-9][0-9]{0,38}$/u;
const SHA256 = /^[a-f0-9]{64}$/u;
const MAX_MARKETPLACE_JSON_BYTES = 1024 * 1024;

export type MarketplaceSearchQuery = {
  type?: 'module' | 'theme';
  search?: string;
  limit?: number;
  offset?: number;
};

export type MarketplaceInstallation = {
  package_key: string;
  version: string;
  status: 'staged';
  restart_required: true;
};

type InstallationTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class MarketplaceClientService {
  readonly #baseURL: URL;
  readonly #artifacts: MarketplaceArtifactStore;
  readonly #fetch: typeof fetch;
  readonly #runTransaction: InstallationTransactionRunner;

  constructor(
    environment: NodeJS.ProcessEnv = process.env,
    artifacts: MarketplaceArtifactStore = new FileMarketplaceArtifactStore(),
    fetchImplementation: typeof fetch = fetch,
    runTransaction: InstallationTransactionRunner = withTransaction,
  ) {
    this.#baseURL = marketplaceURL(environment.MARKETPLACE_URL);
    this.#artifacts = artifacts;
    this.#fetch = fetchImplementation;
    this.#runTransaction = runTransaction;
  }

  async search(query: MarketplaceSearchQuery): Promise<MarketplacePage> {
    const target = new URL('/api/v1/marketplace', this.#baseURL);
    if (query.type) target.searchParams.set('type', query.type);
    if (query.search) target.searchParams.set('search', query.search);
    target.searchParams.set('limit', String(query.limit ?? 20));
    target.searchParams.set('offset', String(query.offset ?? 0));
    return await this.#json<MarketplacePage>(target, 5_000);
  }

  async install(userId: string, slug: string, releaseId: string): Promise<MarketplaceInstallation> {
    if (!PACKAGE_KEY.test(slug) || !RELEASE_ID.test(releaseId)) throw new MarketplaceClientInputError();
    const releaseURL = new URL(
      `/api/v1/marketplace/${encodeURIComponent(slug)}/releases/${encodeURIComponent(releaseId)}`,
      this.#baseURL,
    );
    const release = approvedRelease(await this.#json<unknown>(releaseURL, 5_000), releaseId);
    const downloadURL = new URL(`${releaseURL.pathname}/download`, this.#baseURL);
    const content = await this.#download(downloadURL);
    const checksum = createHash('sha256').update(content).digest('hex');
    if (checksum !== release.artifact_sha256) throw new MarketplaceClientIntegrityError();

    const stored = await this.#artifacts.put(content);
    const candidate: MarketplaceInstallCandidate = { ...release, artifact_object_key: stored.object_key };
    try {
      await this.#artifacts.prepareInstallation(candidate);
      await this.#runTransaction({ userId, platformAdmin: true }, async (client) => {
        await client.query(`
          INSERT INTO package_installations (
            package_key, package_type, marketplace_release_id, version,
            artifact_object_key, artifact_sha256, manifest, status,
            restart_required, installed_by_user_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7::JSONB, 'staged', TRUE, $8::BIGINT)
          ON CONFLICT (package_key) DO UPDATE
          SET package_type = EXCLUDED.package_type,
              marketplace_release_id = EXCLUDED.marketplace_release_id,
              version = EXCLUDED.version,
              artifact_object_key = EXCLUDED.artifact_object_key,
              artifact_sha256 = EXCLUDED.artifact_sha256,
              manifest = EXCLUDED.manifest,
              status = 'staged', restart_required = TRUE,
              installed_by_user_id = EXCLUDED.installed_by_user_id,
              installed_at = NOW(), loaded_at = NULL, diagnostic_code = NULL
        `, [
          release.package_key,
          release.package_type,
          release.release_id,
          release.version,
          stored.object_key,
          stored.sha256,
          JSON.stringify(release.manifest),
          userId,
        ]);
      });
    } catch (error) {
      // The same content-addressed object can back another installed release.
      // Keep it for reference-aware maintenance instead of deleting shared
      // bytes on an ambiguous install failure.
      throw error;
    }
    return { package_key: release.package_key, version: release.version, status: 'staged', restart_required: true };
  }

  async #json<T>(url: URL, timeout: number): Promise<T> {
    const response = await this.#fetch(url, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(timeout),
    });
    if (!response.ok) throw new MarketplaceClientUnavailableError();
    await validateDeclaredLength(response, MAX_MARKETPLACE_JSON_BYTES, () => new MarketplaceClientUnavailableError());
    const content = await boundedBody(
      response,
      MAX_MARKETPLACE_JSON_BYTES,
      () => new MarketplaceClientUnavailableError(),
    );
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(content);
      return JSON.parse(text) as T;
    } catch {
      throw new MarketplaceClientUnavailableError();
    }
  }

  async #download(url: URL): Promise<Buffer> {
    const response = await this.#fetch(url, {
      headers: { Accept: 'application/zip' },
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new MarketplaceClientUnavailableError();
    await validateDeclaredLength(response, MAX_MARKETPLACE_ARTIFACT_BYTES, () => new MarketplaceClientIntegrityError());
    const content = await boundedBody(
      response,
      MAX_MARKETPLACE_ARTIFACT_BYTES,
      () => new MarketplaceClientIntegrityError(),
    );
    if (content.length < 4 || content.length > MAX_MARKETPLACE_ARTIFACT_BYTES) throw new MarketplaceClientIntegrityError();
    return content;
  }
}

export class MarketplaceClientInputError extends Error {}
export class MarketplaceClientUnavailableError extends Error {}
export class MarketplaceClientIntegrityError extends Error {}

async function boundedBody(
  response: Response,
  maximumBytes: number,
  invalid: () => Error,
): Promise<Buffer> {
  const reader = response.body?.getReader();
  if (!reader) throw invalid();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      if (!next.value) continue;
      total += next.value.byteLength;
      if (total > maximumBytes) {
        try { await reader.cancel(); } catch { /* The size violation remains authoritative. */ }
        throw invalid();
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

async function validateDeclaredLength(response: Response, maximumBytes: number, invalid: () => Error): Promise<void> {
  const declaredLength = response.headers.get('content-length');
  if (declaredLength === null) return;
  const declaredSize = Number(declaredLength);
  if (Number.isSafeInteger(declaredSize) && declaredSize >= 0 && declaredSize <= maximumBytes) return;
  await cancelBody(response);
  throw invalid();
}

async function cancelBody(response: Response): Promise<void> {
  try { await response.body?.cancel(); } catch { /* The invalid length remains authoritative. */ }
}

function marketplaceURL(raw: string | undefined): URL {
  if (!raw) throw new Error('MARKETPLACE_URL is required.');
  const result = new URL(raw);
  if (result.protocol !== 'https:' || result.port || result.username || result.password || result.pathname !== '/' || result.search || result.hash || result.origin !== raw) {
    throw new Error('MARKETPLACE_URL must be a canonical HTTPS origin without a public port.');
  }
  return result;
}

function approvedRelease(value: unknown, expectedReleaseId: string): MarketplaceInstallCandidate {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new MarketplaceClientIntegrityError();
  const raw = value as Record<string, unknown>;
  const manifest = raw.manifest as Record<string, unknown> | undefined;
  if (
    raw.release_id !== expectedReleaseId
    || typeof raw.package_id !== 'string'
    || typeof raw.package_key !== 'string'
    || !PACKAGE_KEY.test(raw.package_key)
    || (raw.package_type !== 'module' && raw.package_type !== 'theme')
    || typeof raw.version !== 'string'
    || typeof raw.artifact_sha256 !== 'string'
    || !SHA256.test(raw.artifact_sha256)
    || !manifest
    || manifest.key !== raw.package_key
    || manifest.type !== raw.package_type
    || manifest.version !== raw.version
  ) throw new MarketplaceClientIntegrityError();
  return raw as unknown as MarketplaceInstallCandidate;
}

export function createMarketplaceClientService(): MarketplaceClientService {
  return new MarketplaceClientService();
}
