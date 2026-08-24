import { createHash } from 'node:crypto';
import {
  MAX_MARKETPLACE_ARTIFACT_BYTES,
  type MarketplaceArtifactStore,
  type MarketplaceInstallCandidate,
} from '@alumnicommons/marketplace-client';
import type { MarketplacePage } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { ManagedMarketplaceArtifactStore } from './artifacts.ts';

const PACKAGE_KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const RELEASE_ID = /^[1-9][0-9]{0,38}$/u;
const SHA256 = /^[a-f0-9]{64}$/u;
const MAX_MARKETPLACE_JSON_BYTES = 1024 * 1024;
const MAX_CONCURRENT_INSTALLATIONS = 2;

export type MarketplaceSearchQuery = {
  type?: 'module' | 'theme';
  search?: string;
  limit?: number;
  offset?: number;
};

export type MarketplaceInstallation = {
  package_key: string;
  version: string;
  status: 'staged' | 'installed';
  restart_required: boolean;
};

type InstallationTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

type InstallationRow = {
  id: string;
  package_key: string;
  package_type: 'module' | 'theme';
  marketplace_release_id: string;
  version: string;
  artifact_object_key: string;
  artifact_sha256: string;
  manifest: MarketplaceInstallCandidate['manifest'];
  status: 'staged' | 'installed' | 'quarantined';
  revision: string;
};

export class MarketplaceClientService {
  readonly #baseURL: URL;
  readonly #artifacts: MarketplaceArtifactStore;
  readonly #fetch: typeof fetch;
  readonly #runTransaction: InstallationTransactionRunner;
  readonly #packageInstalls = new Map<string, { releaseId: string; promise: Promise<MarketplaceInstallation> }>();
  #activeInstallations = 0;

  constructor(
    environment: NodeJS.ProcessEnv = process.env,
    artifacts: MarketplaceArtifactStore = new ManagedMarketplaceArtifactStore(),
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
    const existing = this.#packageInstalls.get(slug);
    if (existing) {
      if (existing.releaseId === releaseId) return existing.promise;
      throw new MarketplaceInstallBusyError();
    }
    if (this.#activeInstallations >= MAX_CONCURRENT_INSTALLATIONS) throw new MarketplaceInstallBusyError();
    this.#activeInstallations += 1;
    const promise = this.#install(userId, slug, releaseId);
    this.#packageInstalls.set(slug, { releaseId, promise });
    try {
      return await promise;
    } finally {
      this.#packageInstalls.delete(slug);
      this.#activeInstallations -= 1;
    }
  }

  async #install(userId: string, slug: string, releaseId: string): Promise<MarketplaceInstallation> {
    const releaseURL = new URL(
      `/api/v1/marketplace/${encodeURIComponent(slug)}/releases/${encodeURIComponent(releaseId)}`,
      this.#baseURL,
    );
    const release = approvedRelease(await this.#json<unknown>(releaseURL, 5_000), releaseId);
    const expected = await this.#installationSnapshot(userId, release.package_key);
    const downloadURL = new URL(`${releaseURL.pathname}/download`, this.#baseURL);
    const content = await this.#download(downloadURL);
    const checksum = createHash('sha256').update(content).digest('hex');
    if (checksum !== release.artifact_sha256) throw new MarketplaceClientIntegrityError();

    const stored = await this.#artifacts.put(content);
    const candidate: MarketplaceInstallCandidate = { ...release, artifact_object_key: stored.object_key };
    try {
      await this.#artifacts.prepareInstallation(candidate);
      const state = await this.#stageInstallation(userId, candidate, expected);
      return {
        package_key: release.package_key,
        version: release.version,
        status: state.status,
        restart_required: state.status === 'staged',
      };
    } catch (error) {
      // Failed and replaced content-addressed artifacts remain available for a
      // grace period. Startup maintenance removes only aged unreferenced data,
      // avoiding races with another request preparing the same release.
      throw error;
    }
  }

  #installationSnapshot(userId: string, packageKey: string): Promise<InstallationRow | undefined> {
    return this.#runTransaction({ userId, platformAdmin: true }, async (client) => {
      const result = await client.query<InstallationRow>(`${installationSelect}
        WHERE installation.package_key = $1
      `, [packageKey]);
      return result.rows[0];
    });
  }

  #stageInstallation(
    userId: string,
    candidate: MarketplaceInstallCandidate,
    expected: InstallationRow | undefined,
  ): Promise<{ status: 'staged' | 'installed' }> {
    return this.#runTransaction({ userId, platformAdmin: true }, async (client) => {
      await packageInstallationLock(client, candidate.package_key);
      const currentResult = await client.query<InstallationRow>(`${installationSelect}
        WHERE installation.package_key = $1
        FOR UPDATE
      `, [candidate.package_key]);
      const current = currentResult.rows[0];
      if (current && current.status !== 'quarantined' && sameRelease(current, candidate)) {
        return { status: current.status };
      }
      if (!sameSnapshot(current, expected)) throw new MarketplaceInstallationConflictError();

      if (current) {
        const updated = await client.query(`
          UPDATE package_installations
          SET package_type = $2,
              marketplace_release_id = $3,
              version = $4,
              artifact_object_key = $5,
              artifact_sha256 = $6,
              manifest = $7::JSONB,
              status = 'staged', restart_required = TRUE,
              installed_by_user_id = $8::BIGINT,
              installed_at = NOW(), loaded_at = NULL, diagnostic_code = NULL
          WHERE package_key = $1 AND revision = $9::BIGINT
        `, installationValues(candidate, userId, current.revision));
        if (updated.rowCount !== 1) throw new MarketplaceInstallationConflictError();
        return { status: 'staged' };
      }

      const inserted = await client.query(`
        INSERT INTO package_installations (
          package_key, package_type, marketplace_release_id, version,
          artifact_object_key, artifact_sha256, manifest, status,
          restart_required, installed_by_user_id
        ) VALUES ($1, $2, $3, $4, $5, $6, $7::JSONB, 'staged', TRUE, $8::BIGINT)
        ON CONFLICT (package_key) DO NOTHING
      `, installationValues(candidate, userId));
      if (inserted.rowCount !== 1) throw new MarketplaceInstallationConflictError();
      return { status: 'staged' };
    });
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
export class MarketplaceInstallBusyError extends MarketplaceClientUnavailableError {}
export class MarketplaceClientIntegrityError extends Error {}
export class MarketplaceInstallationConflictError extends MarketplaceClientIntegrityError {}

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

const installationSelect = `
  SELECT installation.id::TEXT, installation.package_key, installation.package_type,
         installation.marketplace_release_id, installation.version,
         installation.artifact_object_key, installation.artifact_sha256,
         installation.manifest, installation.status, installation.revision::TEXT
  FROM package_installations AS installation`;

function installationValues(
  candidate: MarketplaceInstallCandidate,
  userId: string,
  revision?: string,
): unknown[] {
  return [
    candidate.package_key,
    candidate.package_type,
    candidate.release_id,
    candidate.version,
    candidate.artifact_object_key,
    candidate.artifact_sha256,
    JSON.stringify(candidate.manifest),
    userId,
    ...(revision ? [revision] : []),
  ];
}

function sameRelease(row: InstallationRow, candidate: MarketplaceInstallCandidate): boolean {
  return row.marketplace_release_id === candidate.release_id
    && row.package_type === candidate.package_type
    && row.version === candidate.version
    && row.artifact_object_key === candidate.artifact_object_key
    && row.artifact_sha256 === candidate.artifact_sha256;
}

function sameSnapshot(current: InstallationRow | undefined, expected: InstallationRow | undefined): boolean {
  if (!current || !expected) return current === expected;
  return current.id === expected.id && current.revision === expected.revision;
}

function packageInstallationLock(client: PoolClient, packageKey: string): Promise<unknown> {
  return client.query(`SELECT pg_advisory_xact_lock(hashtextextended('package-installation:' || $1, 0))`, [packageKey]);
}
