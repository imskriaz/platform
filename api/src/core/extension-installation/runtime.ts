import { createHash } from 'node:crypto';
import { compareExtensionVersions, newestExtensionRelease, validExtensionVersion, type ExtensionUpdateChannel } from '@platform/extensions';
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
  ExtensionUpdatePolicy,
  ExtensionUpdatePolicyInput,
  PluginMarketplaceInstallation,
  ThemeMarketplaceInstallation,
} from '@platform/api-client';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { OutboundHttpClient } from '../http/outbound.ts';

const EXTENSION_KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const RELEASE_ID = /^[1-9][0-9]{0,38}$/u;
const SHA256 = /^[a-f0-9]{64}$/u;
const MAX_JSON_BYTES = 1024 * 1024;
const MAX_CONCURRENT_INSTALLATIONS = 2;
const AUTOMATIC_UPDATE_CHECK_BATCH_SIZE = 10;
const AUTOMATIC_UPDATE_AUTHORITIES = ['plugin', 'theme', 'language'] as const;
let automaticUpdateAuthorityOffset = 0;
const automaticUpdateCursors = new Map<(typeof AUTOMATIC_UPDATE_AUTHORITIES)[number], string>();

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
  marketplace_slug: string;
  marketplace_release_id: string;
  version: string;
  artifact_object_key: string;
  artifact_sha256: string;
  status: InstallationState | 'quarantined';
  revision: string;
  auto_update: boolean;
  update_channel: ExtensionUpdateChannel;
  installed_by_user_id: string;
};

type MarketplaceReleaseChannels = {
  stable_version?: string | null;
  stable_release_id?: string | null;
  beta_version?: string | null;
  beta_release_id?: string | null;
};

/** Shared HTTP transport only. Resource validation and persistence stay in each authority below. */
class MarketplaceTransport {
  readonly #baseURL: URL;
  readonly #outbound: OutboundHttpClient;

  constructor(environment: NodeJS.ProcessEnv = process.env, fetchImplementation: typeof fetch = fetch, outboundClient?: OutboundHttpClient) {
    this.#baseURL = marketplaceURL(environment.MARKETPLACE_URL);
    this.#outbound = outboundClient ?? new OutboundHttpClient({ timeoutMs: 30_000, fetchImpl: fetchImplementation });
  }

  async json<T>(pathname: string, query: MarketplaceListQuery = {}): Promise<T> {
    const target = new URL(pathname, this.#baseURL);
    if (query.search) target.searchParams.set('search', query.search);
    target.searchParams.set('limit', String(query.limit ?? 20));
    target.searchParams.set('offset', String(query.offset ?? 0));
    const response = await this.#outbound.request(target.toString(), {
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
    const response = await this.#outbound.request(target.toString(), {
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

  async search(userId: string, query: MarketplaceListQuery = {}): Promise<MarketplacePluginPage> {
    const page = await this.#transport.json<MarketplacePluginPage>('/api/v1/marketplace/plugins', query);
    return enrichMarketplacePage(this.#runTransaction, userId, page, 'plugin', 'plugin_key');
  }

  updatePolicy(userId: string, key: string, input: ExtensionUpdatePolicyInput): Promise<ExtensionUpdatePolicy> {
    return saveUpdatePolicy(this.#runTransaction, userId, 'plugin', key, input);
  }
  async updateCandidate(userId: string, slug: string, channel: ExtensionUpdateChannel): Promise<{ releaseId: string; version: string } | undefined> {
    return selectMarketplaceRelease(await this.#transport.json<unknown>(`/api/v1/marketplace/plugins/${encodeURIComponent(slug)}`), channel);
  }

  async install(userId: string, slug: string, releaseId: string): Promise<PluginMarketplaceInstallation> {
    if (!EXTENSION_KEY.test(slug) || !validDatabaseId(releaseId)) throw new MarketplaceClientInputError();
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
    const state = await this.#stage(userId, candidate, expected, slug);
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

  #stage(userId: string, candidate: PluginInstallCandidate, expected: InstallationRow | undefined, slug: string): Promise<InstallationState> {
    return this.#runTransaction({ userId, platformAdmin: true }, async (client) => {
      await installationLock(client, 'plugin', candidate.plugin_key);
      const result = await client.query<InstallationRow>(`${pluginInstallationSelect} WHERE installation.plugin_key = $1 FOR UPDATE`, [candidate.plugin_key]);
      const current = result.rows[0];
      if (current && current.status !== 'quarantined' && sameRelease(current, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256)) return current.status;
      rejectNonUpgrade(current, candidate.version);
      if (!sameSnapshot(current, expected)) throw new MarketplaceInstallationConflictError();
      if (current) {
        const updated = await client.query(`UPDATE plugin_installations SET marketplace_slug = $2, marketplace_release_id = $3, version = $4, artifact_object_key = $5, artifact_sha256 = $6, manifest = $7::JSONB, status = 'staged', restart_required = TRUE, installed_by_user_id = $8::BIGINT, installed_at = NOW(), loaded_at = NULL, diagnostic_code = NULL WHERE plugin_key = $1 AND revision = $9::BIGINT`, [candidate.plugin_key, slug, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256, JSON.stringify(candidate.manifest), userId, current.revision]);
        if (updated.rowCount !== 1) throw new MarketplaceInstallationConflictError();
        return 'staged';
      }
      const inserted = await client.query(`INSERT INTO plugin_installations (plugin_key, marketplace_slug, marketplace_release_id, version, artifact_object_key, artifact_sha256, manifest, status, restart_required, installed_by_user_id) VALUES ($1, $2, $3, $4, $5, $6, $7::JSONB, 'staged', TRUE, $8::BIGINT) ON CONFLICT (plugin_key) DO NOTHING`, [candidate.plugin_key, slug, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256, JSON.stringify(candidate.manifest), userId]);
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
  async search(userId: string, query: MarketplaceListQuery = {}): Promise<MarketplaceThemePage> { const page = await this.#transport.json<MarketplaceThemePage>('/api/v1/marketplace/themes', query); return enrichMarketplacePage(this.#runTransaction, userId, page, 'theme', 'theme_key'); }
  updatePolicy(userId: string, key: string, input: ExtensionUpdatePolicyInput): Promise<ExtensionUpdatePolicy> { return saveUpdatePolicy(this.#runTransaction, userId, 'theme', key, input); }
  async updateCandidate(userId: string, slug: string, channel: ExtensionUpdateChannel): Promise<{ releaseId: string; version: string } | undefined> { return selectMarketplaceRelease(await this.#transport.json<unknown>(`/api/v1/marketplace/themes/${encodeURIComponent(slug)}`), channel); }
  async install(userId: string, slug: string, releaseId: string): Promise<ThemeMarketplaceInstallation> {
    if (!EXTENSION_KEY.test(slug) || !validDatabaseId(releaseId)) throw new MarketplaceClientInputError();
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
    const state = await this.#stage(userId, candidate, expected, slug); return { theme_key: candidate.theme_key, version: candidate.version, status: state, restart_required: state === 'staged' };
  }
  #snapshot(userId: string, key: string): Promise<InstallationRow | undefined> { return this.#runTransaction({ userId, platformAdmin: true }, async (client) => (await client.query<InstallationRow>(`${themeInstallationSelect} WHERE installation.theme_key = $1`, [key])).rows[0]); }
  #stage(userId: string, candidate: ThemeInstallCandidate, expected: InstallationRow | undefined, slug: string): Promise<InstallationState> { return this.#runTransaction({ userId, platformAdmin: true }, async (client) => { await installationLock(client, 'theme', candidate.theme_key); const current = (await client.query<InstallationRow>(`${themeInstallationSelect} WHERE installation.theme_key = $1 FOR UPDATE`, [candidate.theme_key])).rows[0]; if (current && current.status !== 'quarantined' && sameRelease(current, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256)) return current.status; rejectNonUpgrade(current, candidate.version); if (!sameSnapshot(current, expected)) throw new MarketplaceInstallationConflictError(); if (current) { const updated = await client.query(`UPDATE theme_installations SET marketplace_slug = $2, marketplace_release_id = $3, version = $4, artifact_object_key = $5, artifact_sha256 = $6, manifest = $7::JSONB, status = 'staged', restart_required = TRUE, installed_by_user_id = $8::BIGINT, installed_at = NOW(), loaded_at = NULL, diagnostic_code = NULL WHERE theme_key = $1 AND revision = $9::BIGINT`, [candidate.theme_key, slug, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256, JSON.stringify(candidate.manifest), userId, current.revision]); if (updated.rowCount !== 1) throw new MarketplaceInstallationConflictError(); return 'staged'; } const inserted = await client.query(`INSERT INTO theme_installations (theme_key, marketplace_slug, marketplace_release_id, version, artifact_object_key, artifact_sha256, manifest, status, restart_required, installed_by_user_id) VALUES ($1, $2, $3, $4, $5, $6, $7::JSONB, 'staged', TRUE, $8::BIGINT) ON CONFLICT (theme_key) DO NOTHING`, [candidate.theme_key, slug, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256, JSON.stringify(candidate.manifest), userId]); if (inserted.rowCount !== 1) throw new MarketplaceInstallationConflictError(); return 'staged'; }); }
}

export class LanguageMarketplaceClientService {
  readonly #transport: MarketplaceTransport;
  readonly #artifacts: LanguageArtifactStore;
  readonly #runTransaction: InstallationTransactionRunner;
  readonly #inFlight = new Map<string, { releaseId: string; promise: Promise<LanguageInstallation> }>();
  #activeInstallations = 0;
  constructor(environment: NodeJS.ProcessEnv = process.env, artifacts: LanguageArtifactStore = new FileLanguageArtifactStore(), fetchImplementation: typeof fetch = fetch, runTransaction: InstallationTransactionRunner = withTransaction) { this.#transport = new MarketplaceTransport(environment, fetchImplementation); this.#artifacts = artifacts; this.#runTransaction = runTransaction; }
  async search(userId: string, query: MarketplaceListQuery = {}): Promise<MarketplaceLanguagePage> { const page = await this.#transport.json<MarketplaceLanguagePage>('/api/v1/marketplace/languages', query); return enrichMarketplacePage(this.#runTransaction, userId, page, 'language', 'language_key'); }
  updatePolicy(userId: string, key: string, input: ExtensionUpdatePolicyInput): Promise<ExtensionUpdatePolicy> { return saveUpdatePolicy(this.#runTransaction, userId, 'language', key, input); }
  async updateCandidate(userId: string, slug: string, channel: ExtensionUpdateChannel): Promise<{ releaseId: string; version: string } | undefined> { return selectMarketplaceRelease(await this.#transport.json<unknown>(`/api/v1/marketplace/languages/${encodeURIComponent(slug)}`), channel); }
  async install(userId: string, slug: string, releaseId: string): Promise<LanguageInstallation> {
    if (!EXTENSION_KEY.test(slug) || !validDatabaseId(releaseId)) throw new MarketplaceClientInputError(); const existing = this.#inFlight.get(slug); if (existing) { if (existing.releaseId === releaseId) return existing.promise; throw new MarketplaceInstallBusyError(); } if (this.#activeInstallations >= MAX_CONCURRENT_INSTALLATIONS) throw new MarketplaceInstallBusyError(); this.#activeInstallations += 1; const promise = this.#install(userId, slug, releaseId); this.#inFlight.set(slug, { releaseId, promise }); try { return await promise; } finally { this.#inFlight.delete(slug); this.#activeInstallations -= 1; }
  }
  async #install(userId: string, slug: string, releaseId: string): Promise<LanguageInstallation> {
    const releasePath = `/api/v1/marketplace/languages/${encodeURIComponent(slug)}/releases/${encodeURIComponent(releaseId)}`; const release = approvedLanguageRelease(await this.#transport.json<unknown>(releasePath), releaseId); const expected = await this.#snapshot(userId, release.language_key); const content = await this.#transport.download(`${releasePath}/download`); if (createHash('sha256').update(content).digest('hex') !== release.artifact_sha256) throw new MarketplaceClientIntegrityError(); const stored = await this.#artifacts.put(content); const candidate: LanguageInstallCandidate = { ...release, artifact_object_key: stored.object_key }; await this.#artifacts.prepareInstallation(candidate); const state = await this.#stage(userId, candidate, expected, slug); return { language_key: candidate.language_key, version: candidate.version, status: state, restart_required: state === 'staged' };
  }
  #snapshot(userId: string, key: string): Promise<InstallationRow | undefined> { return this.#runTransaction({ userId, platformAdmin: true }, async (client) => (await client.query<InstallationRow>(`${languageInstallationSelect} WHERE installation.language_key = $1`, [key])).rows[0]); }
  #stage(userId: string, candidate: LanguageInstallCandidate, expected: InstallationRow | undefined, slug: string): Promise<InstallationState> { return this.#runTransaction({ userId, platformAdmin: true }, async (client) => { await installationLock(client, 'language', candidate.language_key); const current = (await client.query<InstallationRow>(`${languageInstallationSelect} WHERE installation.language_key = $1 FOR UPDATE`, [candidate.language_key])).rows[0]; if (current && current.status !== 'quarantined' && sameRelease(current, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256)) return current.status; rejectNonUpgrade(current, candidate.version); if (!sameSnapshot(current, expected)) throw new MarketplaceInstallationConflictError(); if (current) { const updated = await client.query(`UPDATE language_installations SET marketplace_slug = $2, marketplace_release_id = $3, version = $4, artifact_object_key = $5, artifact_sha256 = $6, manifest = $7::JSONB, status = 'staged', restart_required = TRUE, installed_by_user_id = $8::BIGINT, installed_at = NOW(), loaded_at = NULL, diagnostic_code = NULL WHERE language_key = $1 AND revision = $9::BIGINT`, [candidate.language_key, slug, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256, JSON.stringify(candidate.manifest), userId, current.revision]); if (updated.rowCount !== 1) throw new MarketplaceInstallationConflictError(); return 'staged'; } const inserted = await client.query(`INSERT INTO language_installations (language_key, marketplace_slug, marketplace_release_id, version, artifact_object_key, artifact_sha256, manifest, status, restart_required, installed_by_user_id) VALUES ($1, $2, $3, $4, $5, $6, $7::JSONB, 'staged', TRUE, $8::BIGINT) ON CONFLICT (language_key) DO NOTHING`, [candidate.language_key, slug, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256, JSON.stringify(candidate.manifest), userId]); if (inserted.rowCount !== 1) throw new MarketplaceInstallationConflictError(); return 'staged'; }); }
}

type MarketplacePage = {
  items: readonly (MarketplaceReleaseChannels & Record<string, unknown>)[];
  page: { limit: number; offset: number; total: number };
};

async function enrichMarketplacePage<T extends MarketplacePage>(
  runTransaction: InstallationTransactionRunner,
  userId: string,
  page: T,
  authority: 'plugin' | 'theme' | 'language',
  keyName: 'plugin_key' | 'theme_key' | 'language_key',
): Promise<T> {
  const keys = page.items.map((item) => item[keyName]).filter((key): key is string => typeof key === 'string' && EXTENSION_KEY.test(key));
  const rows = keys.length === 0 ? [] : await runTransaction({ userId, platformAdmin: true }, async (client) => (await client.query<InstallationRow>(
    `${installationSelect(authority)} WHERE installation.${keyName} = ANY($1::TEXT[])`,
    [keys],
  )).rows);
  const installed = new Map(rows.map((row) => [row.key, row]));
  const items = page.items.map((item) => {
    const row = installed.get(item[keyName] as string);
    const release = row ? releaseForChannel(item, row.update_channel) : undefined;
    return {
      ...item,
      installed_version: row?.version ?? null,
      update_available: Boolean(row && release && compareExtensionVersions(release.version, row.version) > 0),
      auto_update: row?.auto_update ?? false,
      update_channel: row?.update_channel ?? 'stable',
      installation_revision: row?.revision ?? null,
    };
  });
  return { ...page, items } as T;
}

function saveUpdatePolicy(
  runTransaction: InstallationTransactionRunner,
  userId: string,
  authority: 'plugin' | 'theme' | 'language',
  key: string,
  input: ExtensionUpdatePolicyInput,
): Promise<ExtensionUpdatePolicy> {
  if (!EXTENSION_KEY.test(key) || !validRevision(input.revision)
    || typeof input.auto_update !== 'boolean' || !['stable', 'beta'].includes(input.update_channel)) throw new MarketplaceClientInputError();
  const keyName = `${authority}_key`;
  return runTransaction({ userId, platformAdmin: true }, async (client) => {
    const result = await client.query<{ auto_update: boolean; update_channel: ExtensionUpdateChannel; revision: string }>(
      `UPDATE ${authority}_installations SET auto_update = $2, update_channel = $3 WHERE ${keyName} = $1 AND revision = $4::BIGINT RETURNING auto_update, update_channel, revision::TEXT`,
      [key, input.auto_update, input.update_channel, input.revision],
    );
    const saved = result.rows[0];
    if (!saved) throw new MarketplaceInstallationConflictError();
    return saved;
  });
}

function releaseForChannel(item: MarketplaceReleaseChannels, channel: ExtensionUpdateChannel): { version: string; releaseId: string } | undefined {
  const release = (version: unknown, releaseId: unknown) => validExtensionVersion(version) && validDatabaseId(releaseId) ? { version, releaseId } : undefined;
  const candidates = [release(item.stable_version, item.stable_release_id),
    channel === 'beta' ? release(item.beta_version, item.beta_release_id) : undefined].filter((entry): entry is { version: string; releaseId: string } => Boolean(entry));
  return newestExtensionRelease(candidates);
}

function selectMarketplaceRelease(value: unknown, channel: ExtensionUpdateChannel): { releaseId: string; version: string } | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new MarketplaceClientIntegrityError();
  const raw = value as MarketplaceReleaseChannels & Record<string, unknown>;
  const selected = releaseForChannel(raw, channel);
  if (!selected) return undefined;
  return selected;
}

export function createPluginMarketplaceClientService(): PluginMarketplaceClientService { return new PluginMarketplaceClientService(); }
export function createThemeMarketplaceClientService(): ThemeMarketplaceClientService { return new ThemeMarketplaceClientService(); }
export function createLanguageMarketplaceClientService(): LanguageMarketplaceClientService { return new LanguageMarketplaceClientService(); }

/** Checks opted-in installations and stages at most `limit` verified updates per run. */
export async function runAutomaticExtensionUpdates(
  userId: string,
  environment: NodeJS.ProcessEnv = process.env,
  limit = 10,
): Promise<number> {
  if (!validDatabaseId(userId) || !Number.isSafeInteger(limit) || limit < 1 || limit > 50) throw new MarketplaceClientInputError();
  const plugin = new PluginMarketplaceClientService(environment);
  const theme = new ThemeMarketplaceClientService(environment);
  const language = new LanguageMarketplaceClientService(environment);
  let completed = 0;
  const services = { plugin, theme, language } as const;
  const authorities = AUTOMATIC_UPDATE_AUTHORITIES.map((_, index) => AUTOMATIC_UPDATE_AUTHORITIES[(index + automaticUpdateAuthorityOffset) % AUTOMATIC_UPDATE_AUTHORITIES.length]!);
  automaticUpdateAuthorityOffset = (automaticUpdateAuthorityOffset + 1) % AUTOMATIC_UPDATE_AUTHORITIES.length;
  for (const authority of authorities) {
    if (completed >= limit) break;
    const service = services[authority];
    const rows = await runAutomaticRows(userId, authority, Math.min(AUTOMATIC_UPDATE_CHECK_BATCH_SIZE, limit - completed));
    for (const row of rows) {
      if (completed >= limit) break;
      try {
        const candidate = await service.updateCandidate(userId, row.marketplace_slug, row.update_channel);
        if (!candidate || compareExtensionVersions(candidate.version, row.version) <= 0) continue;
        await service.install(userId, row.marketplace_slug, candidate.releaseId);
        completed += 1;
      } catch (error) {
        if (error instanceof MarketplaceInstallBusyError || error instanceof MarketplaceClientUnavailableError) continue;
        console.error(`Automatic ${authority} update failed for ${row.key}.`, error);
      }
    }
  }
  return completed;
}

async function runAutomaticRows(userId: string, authority: 'plugin' | 'theme' | 'language', limit: number): Promise<InstallationRow[]> {
  return withTransaction({ userId, platformAdmin: true }, async (client) => {
    const cursor = automaticUpdateCursors.get(authority) ?? '';
    const first = (await client.query<InstallationRow>(
      `${installationSelect(authority)} WHERE installation.auto_update AND installation.status <> 'quarantined' AND installation.${authority}_key > $1 ORDER BY installation.${authority}_key LIMIT $2`,
      [cursor, limit],
    )).rows;
    const remaining = limit - first.length;
    const wrapped = remaining > 0 && cursor ? (await client.query<InstallationRow>(
      `${installationSelect(authority)} WHERE installation.auto_update AND installation.status <> 'quarantined' AND installation.${authority}_key <= $1 ORDER BY installation.${authority}_key LIMIT $2`,
      [cursor, remaining],
    )).rows : [];
    const rows = [...first, ...wrapped];
    const last = rows.at(-1);
    if (last) automaticUpdateCursors.set(authority, last.key);
    return rows;
  });
}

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
  if (raw.release_id !== expectedReleaseId || !validDatabaseId(raw[idName]) || typeof raw[keyName] !== 'string' || !EXTENSION_KEY.test(raw[keyName] as string) || !validExtensionVersion(raw.version) || typeof raw.artifact_sha256 !== 'string' || !SHA256.test(raw.artifact_sha256 as string) || !raw.manifest || typeof raw.manifest !== 'object' || Array.isArray(raw.manifest)) throw new MarketplaceClientIntegrityError();
  return raw;
}
function sameRelease(row: InstallationRow, releaseId: string, version: string, objectKey: string, checksum: string): boolean { return row.marketplace_release_id === releaseId && row.version === version && row.artifact_object_key === objectKey && row.artifact_sha256 === checksum; }
function rejectNonUpgrade(current: InstallationRow | undefined, candidateVersion: string): void {
  if (current && current.status !== 'quarantined' && compareExtensionVersions(candidateVersion, current.version) <= 0) throw new MarketplaceInstallationConflictError();
}
function sameSnapshot(current: InstallationRow | undefined, expected: InstallationRow | undefined): boolean { if (!current || !expected) return current === expected; return current.id === expected.id && current.revision === expected.revision; }
function installationLock(client: PoolClient, authority: 'plugin' | 'theme' | 'language', key: string): Promise<unknown> { return client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1 || ':' || $2, 0))`, [`${authority}-installation`, key]); }
function validRevision(value: unknown): value is string {
  return validDatabaseId(value);
}
function validDatabaseId(value: unknown): value is string {
  return typeof value === 'string' && RELEASE_ID.test(value) && BigInt(value) <= BigInt('9223372036854775807');
}
const pluginInstallationSelect = `SELECT installation.id::TEXT, installation.plugin_key AS key, installation.marketplace_slug, installation.marketplace_release_id, installation.version, installation.artifact_object_key, installation.artifact_sha256, installation.status, installation.revision::TEXT, installation.auto_update, installation.update_channel, installation.installed_by_user_id::TEXT FROM plugin_installations AS installation`;
const themeInstallationSelect = `SELECT installation.id::TEXT, installation.theme_key AS key, installation.marketplace_slug, installation.marketplace_release_id, installation.version, installation.artifact_object_key, installation.artifact_sha256, installation.status, installation.revision::TEXT, installation.auto_update, installation.update_channel, installation.installed_by_user_id::TEXT FROM theme_installations AS installation`;
const languageInstallationSelect = `SELECT installation.id::TEXT, installation.language_key AS key, installation.marketplace_slug, installation.marketplace_release_id, installation.version, installation.artifact_object_key, installation.artifact_sha256, installation.status, installation.revision::TEXT, installation.auto_update, installation.update_channel, installation.installed_by_user_id::TEXT FROM language_installations AS installation`;
function installationSelect(authority: 'plugin' | 'theme' | 'language'): string { return authority === 'plugin' ? pluginInstallationSelect : authority === 'theme' ? themeInstallationSelect : languageInstallationSelect; }
async function boundedBody(response: Response, maximumBytes: number, invalid: () => Error): Promise<Buffer> { const reader = response.body?.getReader(); if (!reader) throw invalid(); const chunks: Uint8Array[] = []; let total = 0; try { while (true) { const next = await reader.read(); if (next.done) break; if (!next.value) continue; total += next.value.byteLength; if (total > maximumBytes) { try { await reader.cancel(); } catch {} throw invalid(); } chunks.push(next.value); } } finally { reader.releaseLock(); } return Buffer.concat(chunks, total); }
async function validateDeclaredLength(response: Response, maximumBytes: number, invalid: () => Error): Promise<void> { const raw = response.headers.get('content-length'); if (raw === null) return; const value = Number(raw); if (Number.isSafeInteger(value) && value >= 0 && value <= maximumBytes) return; try { await response.body?.cancel(); } catch {} throw invalid(); }
function marketplaceURL(raw: string | undefined): URL { if (!raw) throw new Error('MARKETPLACE_URL is required.'); const result = new URL(raw); if (result.protocol !== 'https:' || result.port || result.username || result.password || result.pathname !== '/' || result.search || result.hash || result.origin !== raw) throw new Error('MARKETPLACE_URL must be a canonical HTTPS origin without a public port.'); return result; }
