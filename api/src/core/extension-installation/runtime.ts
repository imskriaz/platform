import { createHash } from 'node:crypto';
import { compareExtensionVersions, MAX_EXTENSION_RUNTIME_RELEASES, newestExtensionRelease, validExtensionVersion, type ExtensionUpdateChannel } from '@platform/extensions';
import {
  MAX_MARKETPLACE_ARTIFACT_BYTES,
  createMarketplaceReleaseVerifier,
  FileLanguageArtifactStore,
  FilePluginArtifactStore,
  FileThemeArtifactStore,
  type LanguageArtifactStore,
  type LanguageInstallCandidate,
  type LanguageManifest,
  type MarketplaceReleaseAuthority,
  type MarketplaceReleaseVerifier,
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
const MAX_DEPENDENCY_PLAN_RELEASES = MAX_EXTENSION_RUNTIME_RELEASES;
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
  active_version: string | null;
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
  readonly #verifier: MarketplaceReleaseVerifier;
  readonly #inFlight = new Map<string, { releaseId: string; promise: Promise<PluginMarketplaceInstallation> }>();
  #activeInstallations = 0;

  constructor(
    environment: NodeJS.ProcessEnv = process.env,
    artifacts: PluginArtifactStore = new FilePluginArtifactStore(),
    fetchImplementation: typeof fetch = fetch,
    runTransaction: InstallationTransactionRunner = withTransaction,
    verifier: MarketplaceReleaseVerifier = createMarketplaceReleaseVerifier(environment),
  ) {
    this.#transport = new MarketplaceTransport(environment, fetchImplementation);
    this.#artifacts = artifacts;
    this.#runTransaction = runTransaction;
    this.#verifier = verifier;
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
    assertReleaseAttestation('plugin', release, this.#verifier);
    const plan = await dependencyPlan(release, slug, 'plugin', this.#transport, approvedPluginDependency);
    let state: InstallationState = 'staged';
    for (const planned of plan) state = await this.#stageRelease(userId, planned.slug, planned.release);
    return { plugin_key: release.plugin_key, version: release.version, status: state, activation_pending: state === 'staged' };
  }

  async #stageRelease(userId: string, slug: string, release: PluginInstallCandidate): Promise<InstallationState> {
    assertReleaseAttestation('plugin', release, this.#verifier);
    const expected = await this.#snapshot(userId, release.plugin_key);
    const path = `/api/v1/marketplace/plugins/${encodeURIComponent(slug)}/releases/${encodeURIComponent(release.release_id)}`;
    const content = await this.#transport.download(`${path}/download`);
    if (content.byteLength !== release.artifact_size || createHash('sha256').update(content).digest('hex') !== release.artifact_sha256) throw new MarketplaceClientIntegrityError();
    const stored = await this.#artifacts.put(content);
    const candidate: PluginInstallCandidate = { ...release, artifact_object_key: stored.object_key };
    await this.#artifacts.prepareInstallation(candidate);
    return this.#stage(userId, candidate, expected, slug);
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
    return stageInstallation(this.#runTransaction, 'plugin', userId, slug, candidate.plugin_key, candidate, expected);
  }
}

export class ThemeMarketplaceClientService {
  readonly #transport: MarketplaceTransport;
  readonly #artifacts: ThemeArtifactStore;
  readonly #runTransaction: InstallationTransactionRunner;
  readonly #verifier: MarketplaceReleaseVerifier;
  readonly #inFlight = new Map<string, { releaseId: string; promise: Promise<ThemeMarketplaceInstallation> }>();
  #activeInstallations = 0;

  constructor(environment: NodeJS.ProcessEnv = process.env, artifacts: ThemeArtifactStore = new FileThemeArtifactStore(), fetchImplementation: typeof fetch = fetch, runTransaction: InstallationTransactionRunner = withTransaction, verifier: MarketplaceReleaseVerifier = createMarketplaceReleaseVerifier(environment)) {
    this.#transport = new MarketplaceTransport(environment, fetchImplementation); this.#artifacts = artifacts; this.#runTransaction = runTransaction; this.#verifier = verifier;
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
    const release = approvedThemeRelease(await this.#transport.json<unknown>(releasePath), releaseId);
    assertReleaseAttestation('theme', release, this.#verifier);
    const plan = await dependencyPlan(release, slug, 'theme', this.#transport, approvedThemeDependency);
    let state: InstallationState = 'staged';
    for (const planned of plan) state = await this.#stageRelease(userId, planned.slug, planned.release);
    return { theme_key: release.theme_key, version: release.version, status: state, activation_pending: state === 'staged' };
  }
  async #stageRelease(userId: string, slug: string, release: ThemeInstallCandidate): Promise<InstallationState> {
    assertReleaseAttestation('theme', release, this.#verifier); const expected = await this.#snapshot(userId, release.theme_key);
    const path = `/api/v1/marketplace/themes/${encodeURIComponent(slug)}/releases/${encodeURIComponent(release.release_id)}`;
    const content = await this.#transport.download(`${path}/download`); if (content.byteLength !== release.artifact_size || createHash('sha256').update(content).digest('hex') !== release.artifact_sha256) throw new MarketplaceClientIntegrityError();
    const stored = await this.#artifacts.put(content); const candidate: ThemeInstallCandidate = { ...release, artifact_object_key: stored.object_key }; await this.#artifacts.prepareInstallation(candidate);
    return this.#stage(userId, candidate, expected, slug);
  }
  #snapshot(userId: string, key: string): Promise<InstallationRow | undefined> { return this.#runTransaction({ userId, platformAdmin: true }, async (client) => (await client.query<InstallationRow>(`${themeInstallationSelect} WHERE installation.theme_key = $1`, [key])).rows[0]); }
  #stage(userId: string, candidate: ThemeInstallCandidate, expected: InstallationRow | undefined, slug: string): Promise<InstallationState> {
    return stageInstallation(this.#runTransaction, 'theme', userId, slug, candidate.theme_key, candidate, expected);
  }
}

export class LanguageMarketplaceClientService {
  readonly #transport: MarketplaceTransport;
  readonly #artifacts: LanguageArtifactStore;
  readonly #runTransaction: InstallationTransactionRunner;
  readonly #verifier: MarketplaceReleaseVerifier;
  readonly #inFlight = new Map<string, { releaseId: string; promise: Promise<LanguageInstallation> }>();
  #activeInstallations = 0;
  constructor(environment: NodeJS.ProcessEnv = process.env, artifacts: LanguageArtifactStore = new FileLanguageArtifactStore(), fetchImplementation: typeof fetch = fetch, runTransaction: InstallationTransactionRunner = withTransaction, verifier: MarketplaceReleaseVerifier = createMarketplaceReleaseVerifier(environment)) { this.#transport = new MarketplaceTransport(environment, fetchImplementation); this.#artifacts = artifacts; this.#runTransaction = runTransaction; this.#verifier = verifier; }
  async search(userId: string, query: MarketplaceListQuery = {}): Promise<MarketplaceLanguagePage> { const page = await this.#transport.json<MarketplaceLanguagePage>('/api/v1/marketplace/languages', query); return enrichMarketplacePage(this.#runTransaction, userId, page, 'language', 'language_key'); }
  updatePolicy(userId: string, key: string, input: ExtensionUpdatePolicyInput): Promise<ExtensionUpdatePolicy> { return saveUpdatePolicy(this.#runTransaction, userId, 'language', key, input); }
  async updateCandidate(userId: string, slug: string, channel: ExtensionUpdateChannel): Promise<{ releaseId: string; version: string } | undefined> { return selectMarketplaceRelease(await this.#transport.json<unknown>(`/api/v1/marketplace/languages/${encodeURIComponent(slug)}`), channel); }
  async install(userId: string, slug: string, releaseId: string): Promise<LanguageInstallation> {
    if (!EXTENSION_KEY.test(slug) || !validDatabaseId(releaseId)) throw new MarketplaceClientInputError(); const existing = this.#inFlight.get(slug); if (existing) { if (existing.releaseId === releaseId) return existing.promise; throw new MarketplaceInstallBusyError(); } if (this.#activeInstallations >= MAX_CONCURRENT_INSTALLATIONS) throw new MarketplaceInstallBusyError(); this.#activeInstallations += 1; const promise = this.#install(userId, slug, releaseId); this.#inFlight.set(slug, { releaseId, promise }); try { return await promise; } finally { this.#inFlight.delete(slug); this.#activeInstallations -= 1; }
  }
  async #install(userId: string, slug: string, releaseId: string): Promise<LanguageInstallation> {
    const releasePath = `/api/v1/marketplace/languages/${encodeURIComponent(slug)}/releases/${encodeURIComponent(releaseId)}`; const release = approvedLanguageRelease(await this.#transport.json<unknown>(releasePath), releaseId); assertReleaseAttestation('language', release, this.#verifier);
    const plan = await dependencyPlan(release, slug, 'language', this.#transport, approvedLanguageDependency);
    let state: InstallationState = 'staged'; for (const planned of plan) state = await this.#stageRelease(userId, planned.slug, planned.release);
    return { language_key: release.language_key, version: release.version, status: state, activation_pending: state === 'staged' };
  }
  async #stageRelease(userId: string, slug: string, release: LanguageInstallCandidate): Promise<InstallationState> {
    assertReleaseAttestation('language', release, this.#verifier); const expected = await this.#snapshot(userId, release.language_key); const path = `/api/v1/marketplace/languages/${encodeURIComponent(slug)}/releases/${encodeURIComponent(release.release_id)}`; const content = await this.#transport.download(`${path}/download`); if (content.byteLength !== release.artifact_size || createHash('sha256').update(content).digest('hex') !== release.artifact_sha256) throw new MarketplaceClientIntegrityError(); const stored = await this.#artifacts.put(content); const candidate: LanguageInstallCandidate = { ...release, artifact_object_key: stored.object_key }; await this.#artifacts.prepareInstallation(candidate); return this.#stage(userId, candidate, expected, slug);
  }
  #snapshot(userId: string, key: string): Promise<InstallationRow | undefined> { return this.#runTransaction({ userId, platformAdmin: true }, async (client) => (await client.query<InstallationRow>(`${languageInstallationSelect} WHERE installation.language_key = $1`, [key])).rows[0]); }
  #stage(userId: string, candidate: LanguageInstallCandidate, expected: InstallationRow | undefined, slug: string): Promise<InstallationState> {
    return stageInstallation(this.#runTransaction, 'language', userId, slug, candidate.language_key, candidate, expected);
  }
}

type InstallCandidate = Readonly<{
  release_id: string;
  version: string;
  artifact_object_key: string;
  artifact_sha256: string;
  manifest: PluginManifest | ThemeManifest | LanguageManifest;
}>;

type DependencyCandidate = PluginInstallCandidate | ThemeInstallCandidate | LanguageInstallCandidate;
type PlannedDependency<Candidate extends DependencyCandidate> = Readonly<{ slug: string; release: Candidate }>;

async function dependencyPlan<Candidate extends DependencyCandidate>(
  root: Candidate,
  rootSlug: string,
  family: 'plugin' | 'theme' | 'language',
  transport: MarketplaceTransport,
  parse: (value: unknown, expectedKey: string, expectedVersion: string) => Candidate,
): Promise<readonly PlannedDependency<Candidate>[]> {
  const result: PlannedDependency<Candidate>[] = [];
  const selected = new Map<string, string>();
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = async (release: Candidate, slug: string): Promise<void> => {
    const existing = selected.get(release.manifest.key);
    if (existing && existing !== release.manifest.version) throw new MarketplaceClientIntegrityError();
    if (!existing && selected.size >= MAX_DEPENDENCY_PLAN_RELEASES) throw new MarketplaceClientIntegrityError();
    selected.set(release.manifest.key, release.manifest.version);
    const identity = `${release.manifest.key}@${release.manifest.version}`;
    if (visiting.has(identity)) throw new MarketplaceClientIntegrityError();
    if (visited.has(identity)) return;
    visiting.add(identity);
    for (const dependency of release.manifest.dependencies) {
      const path = `/api/v1/marketplace/${family}s/by-key/${encodeURIComponent(dependency.key)}/versions/${encodeURIComponent(dependency.version)}`;
      const candidate = parse(await transport.json<unknown>(path), dependency.key, dependency.version);
      await visit(candidate, dependencySlug(candidate));
    }
    visiting.delete(identity);
    visited.add(identity);
    result.push(Object.freeze({ slug, release }));
  };
  await visit(root, rootSlug);
  return Object.freeze(result);
}

function dependencySlug(candidate: DependencyCandidate): string {
  const value = candidate as DependencyCandidate & { marketplace_slug?: unknown };
  if (typeof value.marketplace_slug !== 'string' || !EXTENSION_KEY.test(value.marketplace_slug)) throw new MarketplaceClientIntegrityError();
  return value.marketplace_slug;
}

function stageInstallation(
  runTransaction: InstallationTransactionRunner,
  authority: 'plugin' | 'theme' | 'language',
  userId: string,
  slug: string,
  key: string,
  candidate: InstallCandidate,
  expected: InstallationRow | undefined,
): Promise<InstallationState> {
  const keyName = `${authority}_key`;
  const installationTable = `${authority}_installations`;
  const releaseTable = `${authority}_installation_releases`;
  return runTransaction({ userId, platformAdmin: true }, async (client) => {
    await installationLock(client, authority, key);
    const current = (await client.query<InstallationRow>(
      `${installationSelect(authority)} WHERE installation.${keyName} = $1 FOR UPDATE OF installation`,
      [key],
    )).rows[0];
    if (current && current.status !== 'quarantined'
      && sameRelease(current, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256)) {
      return current.status;
    }
    rejectNonUpgrade(current, candidate.version);
    if (!sameSnapshot(current, expected)) throw new MarketplaceInstallationConflictError();

    if (current) {
      const updated = await client.query(
        `UPDATE ${installationTable} SET marketplace_slug = $2 WHERE ${keyName} = $1 AND revision = $3::BIGINT`,
        [key, slug, current.revision],
      );
      if (updated.rowCount !== 1) throw new MarketplaceInstallationConflictError();
    } else {
      const inserted = await client.query(
        `INSERT INTO ${installationTable} (${keyName}, marketplace_slug) VALUES ($1, $2) ON CONFLICT (${keyName}) DO NOTHING`,
        [key, slug],
      );
      if (inserted.rowCount !== 1) throw new MarketplaceInstallationConflictError();
    }

    await client.query(
      `UPDATE ${releaseTable} SET state = 'retired', retired_at = NOW(), activated_at = NULL, quarantined_at = NULL, diagnostic_code = NULL WHERE ${keyName} = $1 AND state = 'staged' AND marketplace_release_id <> $2`,
      [key, candidate.release_id],
    );
    const staged = await client.query(
      `INSERT INTO ${releaseTable} (${keyName}, marketplace_release_id, version, artifact_object_key, artifact_sha256, manifest, state, installed_by_user_id) VALUES ($1, $2, $3, $4, $5, $6::JSONB, 'staged', $7::BIGINT)
       ON CONFLICT (marketplace_release_id) DO UPDATE SET state = 'staged', installed_by_user_id = EXCLUDED.installed_by_user_id, staged_at = NOW(), activated_at = NULL, quarantined_at = NULL, retired_at = NULL, diagnostic_code = NULL
       WHERE ${releaseTable}.${keyName} = EXCLUDED.${keyName}
         AND ${releaseTable}.version = EXCLUDED.version
         AND ${releaseTable}.artifact_object_key = EXCLUDED.artifact_object_key
         AND ${releaseTable}.artifact_sha256 = EXCLUDED.artifact_sha256
         AND ${releaseTable}.manifest = EXCLUDED.manifest
         AND ${releaseTable}.state IN ('quarantined', 'retired')`,
      [key, candidate.release_id, candidate.version, candidate.artifact_object_key, candidate.artifact_sha256, JSON.stringify(candidate.manifest), userId],
    );
    if (staged.rowCount !== 1) throw new MarketplaceInstallationConflictError();
    return 'staged';
  });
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
      installed_version: row?.active_version ?? null,
      update_available: Boolean(row?.active_version && release && compareExtensionVersions(release.version, row.active_version) > 0),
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
        if (!candidate || !row.active_version || compareExtensionVersions(candidate.version, row.active_version) <= 0) continue;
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
      `${installationSelect(authority)} WHERE installation.auto_update AND active_release.id IS NOT NULL AND (candidate_release.id IS NULL OR candidate_release.state <> 'staged') AND installation.${authority}_key > $1 ORDER BY installation.${authority}_key LIMIT $2`,
      [cursor, limit],
    )).rows;
    const remaining = limit - first.length;
    const wrapped = remaining > 0 && cursor ? (await client.query<InstallationRow>(
      `${installationSelect(authority)} WHERE installation.auto_update AND active_release.id IS NOT NULL AND (candidate_release.id IS NULL OR candidate_release.state <> 'staged') AND installation.${authority}_key <= $1 ORDER BY installation.${authority}_key LIMIT $2`,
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
function approvedPluginDependency(value: unknown, expectedKey: string, expectedVersion: string): PluginInstallCandidate {
  const raw = dependencyReleaseObject(value);
  const candidate = approvedPluginRelease(raw, raw.release_id as string);
  if (candidate.plugin_key !== expectedKey || candidate.version !== expectedVersion) throw new MarketplaceClientIntegrityError();
  return Object.freeze({ ...candidate, marketplace_slug: raw.marketplace_slug }) as PluginInstallCandidate;
}
function approvedThemeRelease(value: unknown, expectedReleaseId: string): ThemeInstallCandidate {
  const raw = releaseObject(value, expectedReleaseId, 'theme_key', 'theme_id'); const manifest = raw.manifest as ThemeManifest;
  if (manifest.key !== raw.theme_key || manifest.version !== raw.version || manifest.styleEntry !== 'style.css' || manifest.themeConfigEntry !== 'theme.json') throw new MarketplaceClientIntegrityError();
  return raw as unknown as ThemeInstallCandidate;
}
function approvedThemeDependency(value: unknown, expectedKey: string, expectedVersion: string): ThemeInstallCandidate {
  const raw = dependencyReleaseObject(value);
  const candidate = approvedThemeRelease(raw, raw.release_id as string);
  if (candidate.theme_key !== expectedKey || candidate.version !== expectedVersion) throw new MarketplaceClientIntegrityError();
  return Object.freeze({ ...candidate, marketplace_slug: raw.marketplace_slug }) as ThemeInstallCandidate;
}
function approvedLanguageRelease(value: unknown, expectedReleaseId: string): LanguageInstallCandidate {
  const raw = releaseObject(value, expectedReleaseId, 'language_key', 'language_id'); const manifest = raw.manifest as LanguageManifest;
  if (manifest.key !== raw.language_key || manifest.version !== raw.version || typeof manifest.translationEntry !== 'string' || !manifest.translationEntry.endsWith('.mo')) throw new MarketplaceClientIntegrityError();
  return raw as unknown as LanguageInstallCandidate;
}
function approvedLanguageDependency(value: unknown, expectedKey: string, expectedVersion: string): LanguageInstallCandidate {
  const raw = dependencyReleaseObject(value);
  const candidate = approvedLanguageRelease(raw, raw.release_id as string);
  if (candidate.language_key !== expectedKey || candidate.version !== expectedVersion) throw new MarketplaceClientIntegrityError();
  return Object.freeze({ ...candidate, marketplace_slug: raw.marketplace_slug }) as LanguageInstallCandidate;
}
function dependencyReleaseObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new MarketplaceClientIntegrityError();
  const raw = value as Record<string, unknown>;
  if (!validDatabaseId(raw.release_id) || typeof raw.marketplace_slug !== 'string' || !EXTENSION_KEY.test(raw.marketplace_slug)) throw new MarketplaceClientIntegrityError();
  return raw;
}
function releaseObject(value: unknown, expectedReleaseId: string, keyName: 'plugin_key' | 'theme_key' | 'language_key', idName: 'plugin_id' | 'theme_id' | 'language_id'): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new MarketplaceClientIntegrityError(); const raw = value as Record<string, unknown>;
  if (raw.release_id !== expectedReleaseId || !validDatabaseId(raw[idName]) || typeof raw[keyName] !== 'string' || !EXTENSION_KEY.test(raw[keyName] as string) || !validExtensionVersion(raw.version) || typeof raw.artifact_sha256 !== 'string' || !SHA256.test(raw.artifact_sha256 as string) || !Number.isSafeInteger(raw.artifact_size) || Number(raw.artifact_size) < 1 || Number(raw.artifact_size) > MAX_MARKETPLACE_ARTIFACT_BYTES || typeof raw.attestation_key_id !== 'string' || typeof raw.attestation_signature !== 'string' || !raw.manifest || typeof raw.manifest !== 'object' || Array.isArray(raw.manifest)) throw new MarketplaceClientIntegrityError();
  return raw;
}
function assertReleaseAttestation(authority: MarketplaceReleaseAuthority, release: PluginInstallCandidate | ThemeInstallCandidate | LanguageInstallCandidate, verifier: MarketplaceReleaseVerifier): void {
  const extensionKey = 'plugin_key' in release ? release.plugin_key : 'theme_key' in release ? release.theme_key : release.language_key;
  if (!verifier.verify({ authority, extension_key: extensionKey, version: release.version, artifact_sha256: release.artifact_sha256, artifact_size: release.artifact_size, manifest: release.manifest }, { attestation_key_id: release.attestation_key_id, attestation_signature: release.attestation_signature })) throw new MarketplaceClientIntegrityError();
}
function sameRelease(row: InstallationRow, releaseId: string, version: string, objectKey: string, checksum: string): boolean { return row.marketplace_release_id === releaseId && row.version === version && row.artifact_object_key === objectKey && row.artifact_sha256 === checksum; }
function rejectNonUpgrade(current: InstallationRow | undefined, candidateVersion: string): void {
  if (current?.active_version && compareExtensionVersions(candidateVersion, current.active_version) <= 0) throw new MarketplaceInstallationConflictError();
  if (current?.status === 'staged' && compareExtensionVersions(candidateVersion, current.version) <= 0) throw new MarketplaceInstallationConflictError();
}
function sameSnapshot(current: InstallationRow | undefined, expected: InstallationRow | undefined): boolean { if (!current || !expected) return current === expected; return current.id === expected.id && current.revision === expected.revision; }
function installationLock(client: PoolClient, authority: 'plugin' | 'theme' | 'language', key: string): Promise<unknown> { return client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1 || ':' || $2, 0))`, [`${authority}-installation`, key]); }
function validRevision(value: unknown): value is string {
  return validDatabaseId(value);
}
function validDatabaseId(value: unknown): value is string {
  return typeof value === 'string' && RELEASE_ID.test(value) && BigInt(value) <= BigInt('9223372036854775807');
}
const pluginInstallationSelect = installationSelect('plugin');
const themeInstallationSelect = installationSelect('theme');
const languageInstallationSelect = installationSelect('language');
function installationSelect(authority: 'plugin' | 'theme' | 'language'): string {
  const keyName = `${authority}_key`;
  const releaseTable = `${authority}_installation_releases`;
  return `SELECT installation.id::TEXT,
                 installation.${keyName} AS key,
                 installation.marketplace_slug,
                 COALESCE(candidate_release.marketplace_release_id, active_release.marketplace_release_id) AS marketplace_release_id,
                 COALESCE(candidate_release.version, active_release.version) AS version,
                 COALESCE(candidate_release.artifact_object_key, active_release.artifact_object_key) AS artifact_object_key,
                 COALESCE(candidate_release.artifact_sha256, active_release.artifact_sha256) AS artifact_sha256,
                 CASE WHEN candidate_release.state = 'staged' THEN 'staged'
                      WHEN candidate_release.state = 'quarantined' THEN 'quarantined'
                      WHEN active_release.id IS NOT NULL THEN 'installed' END AS status,
                 active_release.version AS active_version,
                 installation.revision::TEXT,
                 installation.auto_update,
                 installation.update_channel,
                 COALESCE(candidate_release.installed_by_user_id, active_release.installed_by_user_id)::TEXT AS installed_by_user_id
          FROM ${authority}_installations AS installation
          LEFT JOIN LATERAL (
            SELECT release.*
            FROM ${releaseTable} AS release
            WHERE release.${keyName} = installation.${keyName}
              AND release.state IN ('staged', 'quarantined')
            ORDER BY CASE release.state WHEN 'staged' THEN 0 ELSE 1 END, release.id DESC
            LIMIT 1
          ) AS candidate_release ON TRUE
          LEFT JOIN ${releaseTable} AS active_release
            ON active_release.${keyName} = installation.${keyName}
           AND active_release.state = 'active'`;
}
async function boundedBody(response: Response, maximumBytes: number, invalid: () => Error): Promise<Buffer> { const reader = response.body?.getReader(); if (!reader) throw invalid(); const chunks: Uint8Array[] = []; let total = 0; try { while (true) { const next = await reader.read(); if (next.done) break; if (!next.value) continue; total += next.value.byteLength; if (total > maximumBytes) { try { await reader.cancel(); } catch {} throw invalid(); } chunks.push(next.value); } } finally { reader.releaseLock(); } return Buffer.concat(chunks, total); }
async function validateDeclaredLength(response: Response, maximumBytes: number, invalid: () => Error): Promise<void> { const raw = response.headers.get('content-length'); if (raw === null) return; const value = Number(raw); if (Number.isSafeInteger(value) && value >= 0 && value <= maximumBytes) return; try { await response.body?.cancel(); } catch {} throw invalid(); }
function marketplaceURL(raw: string | undefined): URL { if (!raw) throw new Error('MARKETPLACE_URL is required.'); const result = new URL(raw); if (result.protocol !== 'https:' || result.port || result.username || result.password || result.pathname !== '/' || result.search || result.hash || result.origin !== raw) throw new Error('MARKETPLACE_URL must be a canonical HTTPS origin without a public port.'); return result; }
