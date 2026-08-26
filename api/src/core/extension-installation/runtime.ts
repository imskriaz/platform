import { createHash } from 'node:crypto';
import {
  MAX_MARKETPLACE_ARTIFACT_BYTES,
  FileLanguageArtifactStore,
  FilePluginArtifactStore,
  FileThemeArtifactStore,
  type LanguageArtifactStore,
  type LanguageInstallCandidate,
  type LanguageManifest,
  type PluginArtifactStore,
  type PluginInstallCandidate,
  type PluginManifest,
  type ThemeArtifactStore,
  type ThemeInstallCandidate,
  type ThemeManifest,
} from '@platform/marketplace-client';
import type {
  MarketplaceLanguagePage,
  LanguageInstallation,
  MarketplacePluginPage,
  MarketplaceThemePage,
  PluginMarketplaceInstallation,
  ThemeMarketplaceInstallation,
} from '@platform/api-client';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';

const EXTENSION_KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const RELEASE_ID = /^[1-9][0-9]{0,38}$/u;
const SHA256 = /^[a-f0-9]{64}$/u;
const MAX_JSON_BYTES = 1024 * 1024;
const MAX_CONCURRENT_INSTALLATIONS = 2;

export type MarketplaceListQuery = {
  search?: string;
  limit?: number;
  offset?: number;
};

type InstallationTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

type InstallationState = 'staged' | 'installed';
type InstallationRow = {
  id: string;
  key: string;
  marketplace_release_id: string;
  version: string;
  artifact_object_key: string;
  artifact_sha256: string;
  status: InstallationState | 'quarantined';
  revision: string;
};

/** Shared HTTP transport only. Resource validation and persistence stay in each authority below. */
class MarketplaceTransport {
  readonly #baseURL: URL;
  readonly #fetch: typeof fetch;

  constructor(environment: NodeJS.ProcessEnv = process.env, fetchImplementation: typeof fetch = fetch) {
    this.#baseURL = marketplaceURL(environment.MARKETPLACE_URL);
    this.#fetch = fetchImplementation;
  }

  async json<T>(pathname: string, query: MarketplaceListQuery = {}): Promise<T> {
    const target = new URL(pathname, this.#baseURL);
    if (query.search) target.searchParams.set('search', query.search);
    target.searchParams.set('limit', String(query.limit ?? 20));
    target.searchParams.set('offset', String(query.offset ?? 0));
    const response = await this.#fetch(target, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new MarketplaceClientUnavailableError();
    await validateDeclaredLength(response, MAX_JSON_BYTES, () => new MarketplaceClientUnavailableError());
    const content = await boundedBody(response, MAX_JSON_BYTES, () => new MarketplaceClientUnavailableError());
    try {
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(content)) as T;
    } catch {
      throw new MarketplaceClientUnavailableError();
    }
  }

  async download(pathname: string): Promise<Buffer> {
    const target = new URL(pathname, this.#baseURL);
    const response = await this.#fetch(target, {
      headers: { Accept: 'application/zip' },
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new MarketplaceClientUnavailableError();
    await validateDeclaredLength(response, MAX_MARKETPLACE_ARTIFACT_BYTES, () => new MarketplaceClientIntegrityError());
    const content = await boundedBody(response, MAX_MARKETPLACE_ARTIFACT_BYTES, () => new MarketplaceClientIntegrityError());
    if (content.length < 4 || content.length > MAX_MARKETPLACE_ARTIFACT_BYTES) throw new MarketplaceClientIntegrityError();
    return content;
  }
}

export class PluginMarketplaceClientService {
  readonly #transport: MarketplaceTransport;
  readonly #artifacts: PluginArtifactStore;
  readonly #runTransaction: InstallationTransactionRunner;
  readonly #inFlight = new Map<string, { releaseId: string; promise: Promise<PluginMarketplaceInstallation> }>();
  #activeInstallations = 0;

  constructor(
    environment: NodeJS.ProcessEnv = process.env,
    artifacts: PluginArtifactStore = new FilePluginArtifactStore(),
    fetchImplementation: typeof fetch = fetch,
    runTransaction: InstallationTransactionRunner = withTransaction,
  ) {
    this.#transport = new MarketplaceTransport(environment, fetchImplementation);
    this.#artifacts = artifacts;
    this.#runTransaction = runTransaction;
  }

  search(query: MarketplaceListQuery = {}): Promise<MarketplacePluginPage> {
    return this.#transport.json<MarketplacePluginPage>('/api/v1/marketplace/plugins', query);
  }

  async install(userId: string, slug: string, releaseId: string): Promise<PluginMarketplaceInstallation> {
    if (!EXTENSION_KEY.test(slug) || !RELEASE_ID.test(releaseId)) throw new MarketplaceClientInputError();
    return await this.#runExclusive(slug, releaseId, () => this.#install(userId, slug, releaseId));
  }

  async #install(userId: string, slug: string, releaseId: string): Promise<PluginMarketplaceInstallation> {
    const releasePath = `/api/v1/marketplace/plugins/${encodeURIComponent(slug)}/releases/${encodeURIComponent(releaseId)}`;
    const release = approvedPluginRelease(await this.#transport.json<unknown>(releasePath), releaseId);
    const expected = await this.#snapshot(userId, release.plugin_key);
    const content = await this.#transport.download(`${releasePath}/download`);
    if (createHash('sha256').update(content).digest('hex') !== release.artifact_sha256) throw new MarketplaceClientIntegrityError();
    const stored = await this.#artifacts.put(content);
    const candidate: PluginInstallCandidate = { ...release, artifact_object_key: stored.object_key };
    await this.#artifacts.prepareInstallation(candidate);
    const state = await this.#stage(userId, candidate, expected);
    return { plugin_key: candidate.plugin_key, version: candidate.version, status: state, restart_required: state === 'staged' };
  }

  #runExclusive<T>(key: string, releaseId: string, operation: () => Promise<T>): Promise<T> {
    const existing = this.#inFlight.get(key);
    if (existing) {
      if (existing.releaseId === releaseId) return existing.promise as Promise<T>;
      throw new MarketplaceInstallBusyError();
    }
    if (this.#activeInstallations >= MAX_CONCURRENT_INSTALLATIONS) throw new MarketplaceInstallBusyError();
    this.#activeInstallations += 1;
    const promise = operation();
    this.#inFlight.set(key, { releaseId, promise: promise as Promise<PluginMarketplaceInstallation> });
    return promise.finally(() => { this.#inFlight.delete(key); this.#activeInstallations -= 1; });
  }

  #snapshot(userId: string, key: string): Promise<InstallationRow | undefined> {
    return this.#runTransaction({ userId, platformAdmin: true }, async (client) => {
      const result = await client.query<InstallationRow>(`${pluginInstallationSelect} WHERE installation.plugin_key = $1`, [key]);
      return result.rows[0];
    });
  }

  #stage(userId: string, candidate: PluginInstallCandidate, expected: InstallationRow | undefined): Promise<InstallationState> {
    return this.#runTransaction({ userId, platformAdmin: true }, async (client) => {
      await installationLock(client, 'plugin', candidate.plugin_key);
      const result = await client.query<InstallationRow>(`${pluginInstallationSelect} WHERE installation.plugin_key = $1 FOR UPDATE`, [candidate.plugin_key]);
      const current = result.rows[0];
      if (current && current.status !== 'quarantined' && sameRelease(current, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256)) return current.status;
      if (!sameSnapshot(current, expected)) throw new MarketplaceInstallationConflictError();
      if (current) {
        const updated = await client.query(`UPDATE plugin_installations SET marketplace_release_id = $2, version = $3, artifact_object_key = $4, artifact_sha256 = $5, manifest = $6::JSONB, status = 'staged', restart_required = TRUE, installed_by_user_id = $7::BIGINT, installed_at = NOW(), loaded_at = NULL, diagnostic_code = NULL WHERE plugin_key = $1 AND revision = $8::BIGINT`, [candidate.plugin_key, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256, JSON.stringify(candidate.manifest), userId, current.revision]);
        if (updated.rowCount !== 1) throw new MarketplaceInstallationConflictError();
        return 'staged';
      }
      const inserted = await client.query(`INSERT INTO plugin_installations (plugin_key, marketplace_release_id, version, artifact_object_key, artifact_sha256, manifest, status, restart_required, installed_by_user_id) VALUES ($1, $2, $3, $4, $5, $6::JSONB, 'staged', TRUE, $7::BIGINT) ON CONFLICT (plugin_key) DO NOTHING`, [candidate.plugin_key, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256, JSON.stringify(candidate.manifest), userId]);
      if (inserted.rowCount !== 1) throw new MarketplaceInstallationConflictError();
      return 'staged';
    });
  }
}

export class ThemeMarketplaceClientService {
  readonly #transport: MarketplaceTransport;
  readonly #artifacts: ThemeArtifactStore;
  readonly #runTransaction: InstallationTransactionRunner;
  readonly #inFlight = new Map<string, { releaseId: string; promise: Promise<ThemeMarketplaceInstallation> }>();
  #activeInstallations = 0;

  constructor(environment: NodeJS.ProcessEnv = process.env, artifacts: ThemeArtifactStore = new FileThemeArtifactStore(), fetchImplementation: typeof fetch = fetch, runTransaction: InstallationTransactionRunner = withTransaction) {
    this.#transport = new MarketplaceTransport(environment, fetchImplementation); this.#artifacts = artifacts; this.#runTransaction = runTransaction;
  }
  search(query: MarketplaceListQuery = {}): Promise<MarketplaceThemePage> { return this.#transport.json<MarketplaceThemePage>('/api/v1/marketplace/themes', query); }
  async install(userId: string, slug: string, releaseId: string): Promise<ThemeMarketplaceInstallation> {
    if (!EXTENSION_KEY.test(slug) || !RELEASE_ID.test(releaseId)) throw new MarketplaceClientInputError();
    const existing = this.#inFlight.get(slug); if (existing) { if (existing.releaseId === releaseId) return existing.promise; throw new MarketplaceInstallBusyError(); }
    if (this.#activeInstallations >= MAX_CONCURRENT_INSTALLATIONS) throw new MarketplaceInstallBusyError(); this.#activeInstallations += 1;
    const promise = this.#install(userId, slug, releaseId); this.#inFlight.set(slug, { releaseId, promise });
    try { return await promise; } finally { this.#inFlight.delete(slug); this.#activeInstallations -= 1; }
  }
  async #install(userId: string, slug: string, releaseId: string): Promise<ThemeMarketplaceInstallation> {
    const releasePath = `/api/v1/marketplace/themes/${encodeURIComponent(slug)}/releases/${encodeURIComponent(releaseId)}`;
    const release = approvedThemeRelease(await this.#transport.json<unknown>(releasePath), releaseId); const expected = await this.#snapshot(userId, release.theme_key);
    const content = await this.#transport.download(`${releasePath}/download`); if (createHash('sha256').update(content).digest('hex') !== release.artifact_sha256) throw new MarketplaceClientIntegrityError();
    const stored = await this.#artifacts.put(content); const candidate: ThemeInstallCandidate = { ...release, artifact_object_key: stored.object_key }; await this.#artifacts.prepareInstallation(candidate);
    const state = await this.#stage(userId, candidate, expected); return { theme_key: candidate.theme_key, version: candidate.version, status: state, restart_required: state === 'staged' };
  }
  #snapshot(userId: string, key: string): Promise<InstallationRow | undefined> { return this.#runTransaction({ userId, platformAdmin: true }, async (client) => (await client.query<InstallationRow>(`${themeInstallationSelect} WHERE installation.theme_key = $1`, [key])).rows[0]); }
  #stage(userId: string, candidate: ThemeInstallCandidate, expected: InstallationRow | undefined): Promise<InstallationState> { return this.#runTransaction({ userId, platformAdmin: true }, async (client) => { await installationLock(client, 'theme', candidate.theme_key); const current = (await client.query<InstallationRow>(`${themeInstallationSelect} WHERE installation.theme_key = $1 FOR UPDATE`, [candidate.theme_key])).rows[0]; if (current && current.status !== 'quarantined' && sameRelease(current, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256)) return current.status; if (!sameSnapshot(current, expected)) throw new MarketplaceInstallationConflictError(); if (current) { const updated = await client.query(`UPDATE theme_installations SET marketplace_release_id = $2, version = $3, artifact_object_key = $4, artifact_sha256 = $5, manifest = $6::JSONB, status = 'staged', restart_required = TRUE, installed_by_user_id = $7::BIGINT, installed_at = NOW(), loaded_at = NULL, diagnostic_code = NULL WHERE theme_key = $1 AND revision = $8::BIGINT`, [candidate.theme_key, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256, JSON.stringify(candidate.manifest), userId, current.revision]); if (updated.rowCount !== 1) throw new MarketplaceInstallationConflictError(); return 'staged'; } const inserted = await client.query(`INSERT INTO theme_installations (theme_key, marketplace_release_id, version, artifact_object_key, artifact_sha256, manifest, status, restart_required, installed_by_user_id) VALUES ($1, $2, $3, $4, $5, $6::JSONB, 'staged', TRUE, $7::BIGINT) ON CONFLICT (theme_key) DO NOTHING`, [candidate.theme_key, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256, JSON.stringify(candidate.manifest), userId]); if (inserted.rowCount !== 1) throw new MarketplaceInstallationConflictError(); return 'staged'; }); }
}

export class LanguageMarketplaceClientService {
  readonly #transport: MarketplaceTransport;
  readonly #artifacts: LanguageArtifactStore;
  readonly #runTransaction: InstallationTransactionRunner;
  readonly #inFlight = new Map<string, { releaseId: string; promise: Promise<LanguageInstallation> }>();
  #activeInstallations = 0;
  constructor(environment: NodeJS.ProcessEnv = process.env, artifacts: LanguageArtifactStore = new FileLanguageArtifactStore(), fetchImplementation: typeof fetch = fetch, runTransaction: InstallationTransactionRunner = withTransaction) { this.#transport = new MarketplaceTransport(environment, fetchImplementation); this.#artifacts = artifacts; this.#runTransaction = runTransaction; }
  search(query: MarketplaceListQuery = {}): Promise<MarketplaceLanguagePage> { return this.#transport.json<MarketplaceLanguagePage>('/api/v1/marketplace/languages', query); }
  async install(userId: string, slug: string, releaseId: string): Promise<LanguageInstallation> {
    if (!EXTENSION_KEY.test(slug) || !RELEASE_ID.test(releaseId)) throw new MarketplaceClientInputError(); const existing = this.#inFlight.get(slug); if (existing) { if (existing.releaseId === releaseId) return existing.promise; throw new MarketplaceInstallBusyError(); } if (this.#activeInstallations >= MAX_CONCURRENT_INSTALLATIONS) throw new MarketplaceInstallBusyError(); this.#activeInstallations += 1; const promise = this.#install(userId, slug, releaseId); this.#inFlight.set(slug, { releaseId, promise }); try { return await promise; } finally { this.#inFlight.delete(slug); this.#activeInstallations -= 1; }
  }
  async #install(userId: string, slug: string, releaseId: string): Promise<LanguageInstallation> {
    const releasePath = `/api/v1/marketplace/languages/${encodeURIComponent(slug)}/releases/${encodeURIComponent(releaseId)}`; const release = approvedLanguageRelease(await this.#transport.json<unknown>(releasePath), releaseId); const expected = await this.#snapshot(userId, release.language_key); const content = await this.#transport.download(`${releasePath}/download`); if (createHash('sha256').update(content).digest('hex') !== release.artifact_sha256) throw new MarketplaceClientIntegrityError(); const stored = await this.#artifacts.put(content); const candidate: LanguageInstallCandidate = { ...release, artifact_object_key: stored.object_key }; await this.#artifacts.prepareInstallation(candidate); const state = await this.#stage(userId, candidate, expected); return { language_key: candidate.language_key, version: candidate.version, status: state, restart_required: state === 'staged' };
  }
  #snapshot(userId: string, key: string): Promise<InstallationRow | undefined> { return this.#runTransaction({ userId, platformAdmin: true }, async (client) => (await client.query<InstallationRow>(`${languageInstallationSelect} WHERE installation.language_key = $1`, [key])).rows[0]); }
  #stage(userId: string, candidate: LanguageInstallCandidate, expected: InstallationRow | undefined): Promise<InstallationState> { return this.#runTransaction({ userId, platformAdmin: true }, async (client) => { await installationLock(client, 'language', candidate.language_key); const current = (await client.query<InstallationRow>(`${languageInstallationSelect} WHERE installation.language_key = $1 FOR UPDATE`, [candidate.language_key])).rows[0]; if (current && current.status !== 'quarantined' && sameRelease(current, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256)) return current.status; if (!sameSnapshot(current, expected)) throw new MarketplaceInstallationConflictError(); if (current) { const updated = await client.query(`UPDATE language_installations SET marketplace_release_id = $2, version = $3, artifact_object_key = $4, artifact_sha256 = $5, manifest = $6::JSONB, status = 'staged', restart_required = TRUE, installed_by_user_id = $7::BIGINT, installed_at = NOW(), loaded_at = NULL, diagnostic_code = NULL WHERE language_key = $1 AND revision = $8::BIGINT`, [candidate.language_key, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256, JSON.stringify(candidate.manifest), userId, current.revision]); if (updated.rowCount !== 1) throw new MarketplaceInstallationConflictError(); return 'staged'; } const inserted = await client.query(`INSERT INTO language_installations (language_key, marketplace_release_id, version, artifact_object_key, artifact_sha256, manifest, status, restart_required, installed_by_user_id) VALUES ($1, $2, $3, $4, $5, $6::JSONB, 'staged', TRUE, $7::BIGINT) ON CONFLICT (language_key) DO NOTHING`, [candidate.language_key, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256, JSON.stringify(candidate.manifest), userId]); if (inserted.rowCount !== 1) throw new MarketplaceInstallationConflictError(); return 'staged'; }); }
}

export function createPluginMarketplaceClientService(): PluginMarketplaceClientService { return new PluginMarketplaceClientService(); }
export function createThemeMarketplaceClientService(): ThemeMarketplaceClientService { return new ThemeMarketplaceClientService(); }
export function createLanguageMarketplaceClientService(): LanguageMarketplaceClientService { return new LanguageMarketplaceClientService(); }

export class MarketplaceClientInputError extends Error {}
export class MarketplaceClientUnavailableError extends Error {}
export class MarketplaceInstallBusyError extends MarketplaceClientUnavailableError {}
export class MarketplaceClientIntegrityError extends Error {}
export class MarketplaceInstallationConflictError extends MarketplaceClientIntegrityError {}

function approvedPluginRelease(value: unknown, expectedReleaseId: string): PluginInstallCandidate {
  const raw = releaseObject(value, expectedReleaseId, 'plugin_key', 'plugin_id'); const manifest = raw.manifest as PluginManifest;
  if (manifest.key !== raw.plugin_key || manifest.version !== raw.version || typeof manifest.serverEntry !== 'string') throw new MarketplaceClientIntegrityError();
  return raw as unknown as PluginInstallCandidate;
}
function approvedThemeRelease(value: unknown, expectedReleaseId: string): ThemeInstallCandidate {
  const raw = releaseObject(value, expectedReleaseId, 'theme_key', 'theme_id'); const manifest = raw.manifest as ThemeManifest;
  if (manifest.key !== raw.theme_key || manifest.version !== raw.version || manifest.styleEntry !== 'style.css' || manifest.themeConfigEntry !== 'theme.json') throw new MarketplaceClientIntegrityError();
  return raw as unknown as ThemeInstallCandidate;
}
function approvedLanguageRelease(value: unknown, expectedReleaseId: string): LanguageInstallCandidate {
  const raw = releaseObject(value, expectedReleaseId, 'language_key', 'language_id'); const manifest = raw.manifest as LanguageManifest;
  if (manifest.key !== raw.language_key || manifest.version !== raw.version || typeof manifest.translationEntry !== 'string' || !manifest.translationEntry.endsWith('.mo')) throw new MarketplaceClientIntegrityError();
  return raw as unknown as LanguageInstallCandidate;
}
function releaseObject(value: unknown, expectedReleaseId: string, keyName: 'plugin_key' | 'theme_key' | 'language_key', idName: 'plugin_id' | 'theme_id' | 'language_id'): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new MarketplaceClientIntegrityError(); const raw = value as Record<string, unknown>;
  if (raw.release_id !== expectedReleaseId || typeof raw[idName] !== 'string' || typeof raw[keyName] !== 'string' || !EXTENSION_KEY.test(raw[keyName] as string) || typeof raw.version !== 'string' || typeof raw.artifact_sha256 !== 'string' || !SHA256.test(raw.artifact_sha256 as string) || !raw.manifest || typeof raw.manifest !== 'object' || Array.isArray(raw.manifest)) throw new MarketplaceClientIntegrityError();
  return raw;
}
function sameRelease(row: InstallationRow, releaseId: string, version: string, objectKey: string, checksum: string): boolean { return row.marketplace_release_id === releaseId && row.version === version && row.artifact_object_key === objectKey && row.artifact_sha256 === checksum; }
function sameSnapshot(current: InstallationRow | undefined, expected: InstallationRow | undefined): boolean { if (!current || !expected) return current === expected; return current.id === expected.id && current.revision === expected.revision; }
function installationLock(client: PoolClient, authority: 'plugin' | 'theme' | 'language', key: string): Promise<unknown> { return client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1 || ':' || $2, 0))`, [`${authority}-installation`, key]); }
const pluginInstallationSelect = `SELECT installation.id::TEXT, installation.plugin_key AS key, installation.marketplace_release_id, installation.version, installation.artifact_object_key, installation.artifact_sha256, installation.status, installation.revision::TEXT FROM plugin_installations AS installation`;
const themeInstallationSelect = `SELECT installation.id::TEXT, installation.theme_key AS key, installation.marketplace_release_id, installation.version, installation.artifact_object_key, installation.artifact_sha256, installation.status, installation.revision::TEXT FROM theme_installations AS installation`;
const languageInstallationSelect = `SELECT installation.id::TEXT, installation.language_key AS key, installation.marketplace_release_id, installation.version, installation.artifact_object_key, installation.artifact_sha256, installation.status, installation.revision::TEXT FROM language_installations AS installation`;
async function boundedBody(response: Response, maximumBytes: number, invalid: () => Error): Promise<Buffer> { const reader = response.body?.getReader(); if (!reader) throw invalid(); const chunks: Uint8Array[] = []; let total = 0; try { while (true) { const next = await reader.read(); if (next.done) break; if (!next.value) continue; total += next.value.byteLength; if (total > maximumBytes) { try { await reader.cancel(); } catch {} throw invalid(); } chunks.push(next.value); } } finally { reader.releaseLock(); } return Buffer.concat(chunks, total); }
async function validateDeclaredLength(response: Response, maximumBytes: number, invalid: () => Error): Promise<void> { const raw = response.headers.get('content-length'); if (raw === null) return; const value = Number(raw); if (Number.isSafeInteger(value) && value >= 0 && value <= maximumBytes) return; try { await response.body?.cancel(); } catch {} throw invalid(); }
function marketplaceURL(raw: string | undefined): URL { if (!raw) throw new Error('MARKETPLACE_URL is required.'); const result = new URL(raw); if (result.protocol !== 'https:' || result.port || result.username || result.password || result.pathname !== '/' || result.search || result.hash || result.origin !== raw) throw new Error('MARKETPLACE_URL must be a canonical HTTPS origin without a public port.'); return result; }
