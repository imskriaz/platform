import { MarketplaceConflictError, MarketplaceNotFoundError } from './errors.ts';
import { compareExtensionVersions, extensionVersionChannel, MAX_EXTENSION_RUNTIME_RELEASES } from '@platform/extensions';
import type { LanguageInstallCandidate, LanguageManifest, MarketplaceReleaseAttestation, PluginInstallCandidate, PluginManifest, StoredMarketplaceArtifact, ThemeInstallCandidate, ThemeManifest } from '@platform/marketplace-client';
import type { LanguageMarketplaceEntry, LanguageMarketplacePage, LanguageMarketplaceQuery, LanguageMarketplaceRelease, LanguageMarketplaceRepository, MarketplaceActor, MarketplaceDatabaseClient, MarketplaceReleaseTarget, MarketplaceStatus, MarketplaceTransactionContext, MarketplaceTransactionRunner, PluginMarketplaceEntry, PluginMarketplacePage, PluginMarketplaceQuery, PluginMarketplaceRelease, PluginMarketplaceRepository, ThemeMarketplaceEntry, ThemeMarketplacePage, ThemeMarketplaceQuery, ThemeMarketplaceRelease, ThemeMarketplaceRepository } from './types.ts';

type Kind = 'plugin' | 'theme' | 'language';
type DependencyGraphRow = {
  extension_key: string;
  version: string;
  dependency_key: string;
  version_requirement: string;
  dependency_release_id: string | null;
  depth: number;
  cycle: boolean;
  continues: boolean;
};
const MAX_DEPENDENCY_GRAPH_DEPTH = 64;
const MAX_DEPENDENCY_GRAPH_NODES = MAX_EXTENSION_RUNTIME_RELEASES;
const MAX_DEPENDENCY_GRAPH_EDGES = 4_096;
const entryTable = (kind: Kind) => `${kind}_marketplace_entries`;
const keyColumn = (kind: Kind) => `${kind}_key`;
const releaseTable = (kind: Kind) => `${kind}_marketplace_releases`;
const entryIdColumn = (kind: Kind) => `${kind}_marketplace_entry_id`;

export class PostgreSQLPluginMarketplaceRepository implements PluginMarketplaceRepository {
  readonly #run: MarketplaceTransactionRunner;
  constructor(run: MarketplaceTransactionRunner) { this.#run = run; }
  public_list(query: PluginMarketplaceQuery) { return this.#run({}, client => listEntries<PluginMarketplaceEntry>(client, 'plugin', query, 'published')); }
  public_get(slug: string) { return this.#run({}, client => getEntry<PluginMarketplaceEntry>(client, 'plugin', slug)); }
  public_release(slug: string, releaseId?: string) { return this.#run({}, client => getRelease<PluginInstallCandidate>(client, 'plugin', slug, releaseId)); }
  public_dependency(key: string, version: string) { return this.#run({}, client => getDependencyRelease<PluginInstallCandidate>(client, 'plugin', key, version)); }
  admin_list(query: PluginMarketplaceQuery, context: MarketplaceTransactionContext) { return this.#run(context, client => listEntries<PluginMarketplaceEntry>(client, 'plugin', query)); }
  create(actor: MarketplaceActor, input: Pick<PluginMarketplaceEntry, 'plugin_key' | 'slug' | 'name' | 'summary' | 'description'>, context: MarketplaceTransactionContext) { return this.#run(context, client => createEntry<PluginMarketplaceEntry>(client, 'plugin', actor, input)); }
  release_target(actor: MarketplaceActor, slug: string, context: MarketplaceTransactionContext) { return this.#run(context, client => resolveReleaseTarget(client, 'plugin', actor, slug)); }
  create_release(actor: MarketplaceActor, slug: string, manifest: PluginManifest, artifact: StoredMarketplaceArtifact, attestation: MarketplaceReleaseAttestation, context: MarketplaceTransactionContext) { return this.#run(context, client => createRelease<PluginMarketplaceRelease>(client, 'plugin', actor, slug, manifest, artifact, attestation)); }
  review(actor: MarketplaceActor, releaseId: string, decision: 'approved' | 'rejected', note: string, context: MarketplaceTransactionContext) { return this.#run(context, client => reviewRelease<PluginMarketplaceRelease>(client, 'plugin', actor, releaseId, decision, note)); }
}
export class PostgreSQLThemeMarketplaceRepository implements ThemeMarketplaceRepository {
  readonly #run: MarketplaceTransactionRunner;
  constructor(run: MarketplaceTransactionRunner) { this.#run = run; }
  public_list(query: ThemeMarketplaceQuery) { return this.#run({}, client => listEntries<ThemeMarketplaceEntry>(client, 'theme', query, 'published')); }
  public_get(slug: string) { return this.#run({}, client => getEntry<ThemeMarketplaceEntry>(client, 'theme', slug)); }
  public_release(slug: string, releaseId?: string) { return this.#run({}, client => getRelease<ThemeInstallCandidate>(client, 'theme', slug, releaseId)); }
  public_dependency(key: string, version: string) { return this.#run({}, client => getDependencyRelease<ThemeInstallCandidate>(client, 'theme', key, version)); }
  admin_list(query: ThemeMarketplaceQuery, context: MarketplaceTransactionContext) { return this.#run(context, client => listEntries<ThemeMarketplaceEntry>(client, 'theme', query)); }
  create(actor: MarketplaceActor, input: Pick<ThemeMarketplaceEntry, 'theme_key' | 'slug' | 'name' | 'summary' | 'description'>, context: MarketplaceTransactionContext) { return this.#run(context, client => createEntry<ThemeMarketplaceEntry>(client, 'theme', actor, input)); }
  release_target(actor: MarketplaceActor, slug: string, context: MarketplaceTransactionContext) { return this.#run(context, client => resolveReleaseTarget(client, 'theme', actor, slug)); }
  create_release(actor: MarketplaceActor, slug: string, manifest: ThemeManifest, artifact: StoredMarketplaceArtifact, attestation: MarketplaceReleaseAttestation, context: MarketplaceTransactionContext) { return this.#run(context, client => createRelease<ThemeMarketplaceRelease>(client, 'theme', actor, slug, manifest, artifact, attestation)); }
  review(actor: MarketplaceActor, releaseId: string, decision: 'approved' | 'rejected', note: string, context: MarketplaceTransactionContext) { return this.#run(context, client => reviewRelease<ThemeMarketplaceRelease>(client, 'theme', actor, releaseId, decision, note)); }
}
export class PostgreSQLLanguageMarketplaceRepository implements LanguageMarketplaceRepository {
  readonly #run: MarketplaceTransactionRunner;
  constructor(run: MarketplaceTransactionRunner) { this.#run = run; }
  public_list(query: LanguageMarketplaceQuery) { return this.#run({}, client => listEntries<LanguageMarketplaceEntry>(client, 'language', query, 'published')); }
  public_get(slug: string) { return this.#run({}, client => getEntry<LanguageMarketplaceEntry>(client, 'language', slug)); }
  public_release(slug: string, releaseId?: string) { return this.#run({}, client => getRelease<LanguageInstallCandidate>(client, 'language', slug, releaseId)); }
  public_dependency(key: string, version: string) { return this.#run({}, client => getDependencyRelease<LanguageInstallCandidate>(client, 'language', key, version)); }
  admin_list(query: LanguageMarketplaceQuery, context: MarketplaceTransactionContext) { return this.#run(context, client => listEntries<LanguageMarketplaceEntry>(client, 'language', query)); }
  create(actor: MarketplaceActor, input: Pick<LanguageMarketplaceEntry, 'language_key' | 'slug' | 'name' | 'summary' | 'description' | 'locale' | 'flag_emoji'>, context: MarketplaceTransactionContext) { return this.#run(context, client => createEntry<LanguageMarketplaceEntry>(client, 'language', actor, input)); }
  release_target(actor: MarketplaceActor, slug: string, context: MarketplaceTransactionContext) { return this.#run(context, client => resolveReleaseTarget(client, 'language', actor, slug)); }
  create_release(actor: MarketplaceActor, slug: string, manifest: LanguageManifest, artifact: StoredMarketplaceArtifact, attestation: MarketplaceReleaseAttestation, context: MarketplaceTransactionContext) { return this.#run(context, client => createRelease<LanguageMarketplaceRelease>(client, 'language', actor, slug, manifest, artifact, attestation)); }
  review(actor: MarketplaceActor, releaseId: string, decision: 'approved' | 'rejected', note: string, context: MarketplaceTransactionContext) { return this.#run(context, client => reviewRelease<LanguageMarketplaceRelease>(client, 'language', actor, releaseId, decision, note)); }
}

async function listEntries<T>(client: MarketplaceDatabaseClient, kind: Kind, query: { search?: string; status?: MarketplaceStatus; owner_user_id?: string; limit: number; offset: number }, forcedStatus?: MarketplaceStatus): Promise<{ items: readonly T[]; page: { limit: number; offset: number; total: number } }> {
  const where: string[] = [];
  const values: unknown[] = [];
  const parameter = (value: unknown): string => { values.push(value); return `$${values.length}`; };
  const status = forcedStatus ?? query.status;
  if (status) where.push(`entry.status = ${parameter(status)}`);
  if (query.owner_user_id) where.push(`entry.owner_user_id = ${parameter(query.owner_user_id)}::BIGINT`);
  if (query.search) where.push(`to_tsvector('simple', entry.name || ' ' || entry.summary) @@ websearch_to_tsquery('simple', ${parameter(query.search)})`);
  const predicate = where.length > 0 ? ` WHERE ${where.join(' AND ')}` : '';
  const count = await client.query<{ total: string }>(`SELECT COUNT(*)::TEXT AS total FROM ${entryTable(kind)} entry${predicate}`, [...values]);
  const languageColumns = kind === 'language' ? ', entry.locale, entry.flag_emoji' : '';
  const limit = parameter(query.limit);
  const offset = parameter(query.offset);
  const result = await client.query<T>(`SELECT entry.id::TEXT, entry.${keyColumn(kind)}, entry.slug, entry.owner_user_id::TEXT, marketplace_publisher_name(entry.owner_user_id) AS owner_name, entry.name, entry.summary, entry.description${languageColumns}, entry.status, stable.id::TEXT AS stable_release_id, stable.version AS stable_version, beta.id::TEXT AS beta_release_id, beta.version AS beta_version, pending.id::TEXT AS review_release_id, pending.version AS review_release_version, entry.updated_at::TEXT FROM ${entryTable(kind)} entry LEFT JOIN LATERAL (SELECT release.id, release.version FROM ${releaseTable(kind)} release WHERE release.${entryIdColumn(kind)} = entry.id AND release.status = 'approved' AND POSITION('-' IN release.version) = 0 ORDER BY release.reviewed_at DESC, release.id DESC LIMIT 1) stable ON TRUE LEFT JOIN LATERAL (SELECT release.id, release.version FROM ${releaseTable(kind)} release WHERE release.${entryIdColumn(kind)} = entry.id AND release.status = 'approved' AND POSITION('-' IN release.version) > 0 ORDER BY release.reviewed_at DESC, release.id DESC LIMIT 1) beta ON TRUE LEFT JOIN LATERAL (SELECT release.id, release.version FROM ${releaseTable(kind)} release WHERE release.${entryIdColumn(kind)} = entry.id AND release.status = 'submitted' ORDER BY release.submitted_at DESC, release.id DESC LIMIT 1) pending ON TRUE${predicate} ORDER BY entry.updated_at DESC, entry.id DESC LIMIT ${limit} OFFSET ${offset}`, values);
  const total = Number(count.rows[0]?.total ?? NaN); if (!Number.isSafeInteger(total) || total < 0) throw new Error('Marketplace count is invalid.');
  return { items: result.rows, page: { limit: query.limit, offset: query.offset, total } };
}
async function getEntry<T>(client: MarketplaceDatabaseClient, kind: Kind, slug: string): Promise<T | undefined> { const languageColumns = kind === 'language' ? ', entry.locale, entry.flag_emoji' : ''; const result = await client.query<T>(`SELECT entry.id::TEXT, entry.${keyColumn(kind)}, entry.slug, entry.owner_user_id::TEXT, marketplace_publisher_name(entry.owner_user_id) AS owner_name, entry.name, entry.summary, entry.description${languageColumns}, entry.status, stable.id::TEXT AS stable_release_id, stable.version AS stable_version, beta.id::TEXT AS beta_release_id, beta.version AS beta_version, pending.id::TEXT AS review_release_id, pending.version AS review_release_version, entry.updated_at::TEXT FROM ${entryTable(kind)} entry LEFT JOIN LATERAL (SELECT id, version FROM ${releaseTable(kind)} WHERE ${entryIdColumn(kind)} = entry.id AND status = 'approved' AND POSITION('-' IN version) = 0 ORDER BY reviewed_at DESC, id DESC LIMIT 1) stable ON TRUE LEFT JOIN LATERAL (SELECT id, version FROM ${releaseTable(kind)} WHERE ${entryIdColumn(kind)} = entry.id AND status = 'approved' AND POSITION('-' IN version) > 0 ORDER BY reviewed_at DESC, id DESC LIMIT 1) beta ON TRUE LEFT JOIN LATERAL (SELECT id, version FROM ${releaseTable(kind)} WHERE ${entryIdColumn(kind)} = entry.id AND status = 'submitted' ORDER BY submitted_at DESC, id DESC LIMIT 1) pending ON TRUE WHERE entry.slug = $1 AND entry.status = 'published'`, [slug]); return result.rows[0]; }
async function getRelease<T>(client: MarketplaceDatabaseClient, kind: Kind, slug: string, releaseId?: string): Promise<T | undefined> {
  const releasePredicate = releaseId
    ? `candidate.${entryIdColumn(kind)} = entry.id AND candidate.id = $2::BIGINT AND candidate.status = 'approved'`
    : `candidate.${entryIdColumn(kind)} = entry.id AND candidate.status = 'approved' ORDER BY candidate.reviewed_at DESC, candidate.id DESC LIMIT 1`;
  const values = releaseId ? [slug, releaseId] : [slug];
  const result = await client.query<T>(`SELECT release.id::TEXT AS release_id, release.${entryIdColumn(kind)}::TEXT AS ${kind}_id, entry.${keyColumn(kind)}, release.version, release.artifact_object_key, release.artifact_sha256, release.artifact_size::INTEGER, release.attestation_key_id, release.attestation_signature, release.manifest FROM ${entryTable(kind)} entry JOIN LATERAL (SELECT candidate.* FROM ${releaseTable(kind)} candidate WHERE ${releasePredicate}) release ON TRUE WHERE entry.slug = $1 AND entry.status = 'published'`, values);
  return result.rows[0];
}
async function getDependencyRelease<T>(client: MarketplaceDatabaseClient, kind: Kind, key: string, version: string): Promise<(T & { marketplace_slug: string }) | undefined> {
  const result = await client.query<T & { marketplace_slug: string }>(`SELECT release.id::TEXT AS release_id, release.${entryIdColumn(kind)}::TEXT AS ${kind}_id, entry.${keyColumn(kind)}, entry.slug AS marketplace_slug, release.version, release.artifact_object_key, release.artifact_sha256, release.artifact_size::INTEGER, release.attestation_key_id, release.attestation_signature, release.manifest FROM ${entryTable(kind)} entry JOIN ${releaseTable(kind)} release ON release.${entryIdColumn(kind)} = entry.id WHERE entry.${keyColumn(kind)} = $1 AND release.version = $2 AND entry.status = 'published' AND release.status = 'approved'`, [key, version]);
  return result.rows[0];
}
async function resolveReleaseTarget(client: MarketplaceDatabaseClient, kind: Kind, actor: MarketplaceActor, slug: string, lock = false): Promise<MarketplaceReleaseTarget> {
  const result = await client.query<MarketplaceReleaseTarget>(`SELECT id::TEXT, ${keyColumn(kind)} AS key, owner_user_id::TEXT${kind === 'language' ? ', locale, flag_emoji' : ''} FROM ${entryTable(kind)} WHERE slug = $1 AND status <> 'suspended'${lock ? ' FOR UPDATE' : ''}`, [slug]);
  const target = result.rows[0];
  if (!target || target.owner_user_id !== actor.user_id) throw new MarketplaceNotFoundError();
  return target;
}
async function createEntry<T>(client: MarketplaceDatabaseClient, kind: Kind, actor: MarketplaceActor, input: Record<string, string>): Promise<T> { const languageColumns = kind === 'language' ? ', locale, flag_emoji' : ''; const languageValues = kind === 'language' ? ', $7, $8' : ''; const languageSelect = kind === 'language' ? ', locale, flag_emoji' : ''; const values = kind === 'language' ? [input[keyColumn(kind)], input.slug, actor.user_id, input.name, input.summary, input.description, input.locale, input.flag_emoji] : [input[keyColumn(kind)], input.slug, actor.user_id, input.name, input.summary, input.description]; const result = await client.query<T>(`INSERT INTO ${entryTable(kind)} (${keyColumn(kind)}, slug, owner_user_id, name, summary, description${languageColumns}) VALUES ($1, $2, $3::BIGINT, $4, $5, $6${languageValues}) RETURNING id::TEXT, ${keyColumn(kind)}, slug, owner_user_id::TEXT, marketplace_publisher_name(owner_user_id) AS owner_name, name, summary, description${languageSelect}, status, updated_at::TEXT`, values).catch(rethrowCreationConflict); if (!result.rows[0]) throw new Error('Marketplace entry creation returned no row.'); return result.rows[0]; }
async function createRelease<T>(client: MarketplaceDatabaseClient, kind: Kind, actor: MarketplaceActor, slug: string, manifest: PluginManifest | ThemeManifest | LanguageManifest, artifact: StoredMarketplaceArtifact, attestation: MarketplaceReleaseAttestation): Promise<T> { const item = await resolveReleaseTarget(client, kind, actor, slug, true); if (item.key !== manifest.key) throw new MarketplaceConflictError('The release manifest does not match this Marketplace entry.'); if (kind === 'language' && (!('locale' in manifest) || !('flagEmoji' in manifest) || item.locale !== manifest.locale || item.flag_emoji !== manifest.flagEmoji)) throw new MarketplaceConflictError('The release Language metadata does not match this Marketplace entry.'); const result = await client.query<T & { id: string }>(`INSERT INTO ${releaseTable(kind)} (${entryIdColumn(kind)}, version, source_provider, artifact_object_key, artifact_sha256, artifact_size, attestation_key_id, attestation_signature, manifest, host_api, submitted_by_user_id) VALUES ($1::BIGINT, $2, 'upload', $3, $4, $5, $6, $7, $8::JSONB, $9, $10::BIGINT) RETURNING id::TEXT, ${entryIdColumn(kind)}::TEXT AS ${kind}_id, version, source_provider, artifact_sha256, artifact_size, attestation_key_id, attestation_signature, manifest, status, review_note, submitted_at::TEXT, reviewed_at::TEXT`, [item.id, manifest.version, artifact.object_key, artifact.sha256, artifact.size, attestation.attestation_key_id, attestation.attestation_signature, JSON.stringify(manifest), manifest.hostApi, actor.user_id]).catch(rethrowCreationConflict); const release = result.rows[0]; if (!release) throw new Error('Marketplace release creation returned no row.'); for (const dependency of manifest.dependencies) { await client.query(`INSERT INTO ${releaseDependencyTable(kind)} (${kind}_marketplace_release_id, dependency_${kind}_key, version_requirement) VALUES ($1::BIGINT, $2, $3)`, [release.id, dependency.key, dependency.version]); } await client.query(`UPDATE ${entryTable(kind)} SET status = CASE WHEN status = 'published' THEN status ELSE 'pending_review' END WHERE id = $1::BIGINT`, [item.id]); return release; }
async function reviewRelease<T>(client: MarketplaceDatabaseClient, kind: Kind, actor: MarketplaceActor, releaseId: string, decision: 'approved' | 'rejected', note: string): Promise<T> {
  const candidate = await client.query<{ entry_id: string; extension_key: string; version: string }>(`SELECT release.${entryIdColumn(kind)}::TEXT AS entry_id, entry.${keyColumn(kind)} AS extension_key, release.version FROM ${releaseTable(kind)} AS release JOIN ${entryTable(kind)} AS entry ON entry.id = release.${entryIdColumn(kind)} WHERE release.id = $1::BIGINT AND release.status = 'submitted' FOR UPDATE OF entry`, [releaseId]);
  const pending = candidate.rows[0];
  if (!pending) throw new MarketplaceConflictError('The release is no longer awaiting review.');
  // Submission locks the entry first; reread the release after any entry wait.
  const awaiting = await client.query<{ version: string }>(`SELECT version FROM ${releaseTable(kind)} WHERE id = $1::BIGINT AND ${entryIdColumn(kind)} = $2::BIGINT AND status = 'submitted' FOR UPDATE`, [releaseId, pending.entry_id]);
  if (!awaiting.rows[0]) throw new MarketplaceConflictError('The release is no longer awaiting review.');
  pending.version = awaiting.rows[0].version;
  if (decision === 'approved') {
    const approved = await client.query<{ version: string }>(`SELECT version FROM ${releaseTable(kind)} WHERE ${entryIdColumn(kind)} = $1::BIGINT AND status = 'approved'`, [pending.entry_id]);
    if (approved.rows.some(({ version }) => extensionVersionChannel(version) === extensionVersionChannel(pending.version) && compareExtensionVersions(version, pending.version) >= 0)) throw new MarketplaceConflictError('The release version must be newer than the approved release in its channel.');
    await validateReleaseDependencies(client, kind, releaseId, pending.extension_key, pending.version);
  }
  const result = await client.query<T & Record<string, string>>(`UPDATE ${releaseTable(kind)} SET status = $2, reviewed_by_user_id = $3::BIGINT, review_note = NULLIF($4, ''), reviewed_at = NOW() WHERE id = $1::BIGINT AND status = 'submitted' RETURNING id::TEXT, ${entryIdColumn(kind)}::TEXT AS ${kind}_id, version, source_provider, artifact_sha256, artifact_size, attestation_key_id, attestation_signature, manifest, status, review_note, submitted_at::TEXT, reviewed_at::TEXT`, [releaseId, decision, actor.user_id, note]);
  const release = result.rows[0];
  if (!release) throw new MarketplaceConflictError('The release is no longer awaiting review.');
  const entryId = release[`${kind}_id`];
  await client.query(`UPDATE ${entryTable(kind)} AS entry SET status = CASE WHEN $2 = 'approved' THEN 'published' WHEN EXISTS (SELECT 1 FROM ${releaseTable(kind)} AS approved WHERE approved.${entryIdColumn(kind)} = entry.id AND approved.status = 'approved') THEN 'published' ELSE 'rejected' END WHERE entry.id = $1::BIGINT`, [entryId, decision]);
  return release;
}

async function validateReleaseDependencies(client: MarketplaceDatabaseClient, kind: Kind, releaseId: string, rootKey: string, rootVersion: string): Promise<void> {
  const releaseIdColumn = `${kind}_marketplace_release_id`;
  const dependencyKeyColumn = `dependency_${kind}_key`;
  const graph = await client.query<DependencyGraphRow>(`
    WITH RECURSIVE dependency_graph AS (
      SELECT entry.${keyColumn(kind)} AS extension_key,
             release.version::TEXT AS version,
             dependency.${dependencyKeyColumn} AS dependency_key,
             dependency.version_requirement,
             dependency_release.id AS dependency_release_id,
             ARRAY[entry.${keyColumn(kind)}]::TEXT[] AS path,
             1 AS depth,
             dependency.${dependencyKeyColumn} = entry.${keyColumn(kind)} AS cycle
      FROM ${releaseTable(kind)} AS release
      JOIN ${entryTable(kind)} AS entry ON entry.id = release.${entryIdColumn(kind)}
      JOIN ${releaseDependencyTable(kind)} AS dependency ON dependency.${releaseIdColumn} = release.id
      LEFT JOIN ${entryTable(kind)} AS dependency_entry
        ON dependency_entry.${keyColumn(kind)} = dependency.${dependencyKeyColumn}
       AND dependency_entry.status = 'published'
      LEFT JOIN ${releaseTable(kind)} AS dependency_release
        ON dependency_release.${entryIdColumn(kind)} = dependency_entry.id
       AND dependency_release.version = dependency.version_requirement
       AND dependency_release.status = 'approved'
      WHERE release.id = $1::BIGINT AND release.status = 'submitted'
      UNION ALL
      SELECT parent.dependency_key,
             parent.version_requirement,
             dependency.${dependencyKeyColumn},
             dependency.version_requirement,
             dependency_release.id,
             parent.path || parent.dependency_key,
             parent.depth + 1,
             dependency.${dependencyKeyColumn} = ANY(parent.path || parent.dependency_key)
      FROM dependency_graph AS parent
      JOIN ${releaseDependencyTable(kind)} AS dependency ON dependency.${releaseIdColumn} = parent.dependency_release_id
      LEFT JOIN ${entryTable(kind)} AS dependency_entry
        ON dependency_entry.${keyColumn(kind)} = dependency.${dependencyKeyColumn}
       AND dependency_entry.status = 'published'
      LEFT JOIN ${releaseTable(kind)} AS dependency_release
        ON dependency_release.${entryIdColumn(kind)} = dependency_entry.id
       AND dependency_release.version = dependency.version_requirement
       AND dependency_release.status = 'approved'
      WHERE NOT parent.cycle AND parent.depth < $3
    )
    SELECT graph.extension_key,
           graph.version,
           graph.dependency_key,
           graph.version_requirement,
           graph.dependency_release_id::TEXT,
           graph.depth,
           graph.cycle,
           graph.dependency_release_id IS NOT NULL
             AND EXISTS (
               SELECT 1
               FROM ${releaseDependencyTable(kind)} AS nested_dependency
               WHERE nested_dependency.${releaseIdColumn} = graph.dependency_release_id
             ) AS continues
    FROM dependency_graph AS graph
    LIMIT $2
  `, [releaseId, MAX_DEPENDENCY_GRAPH_EDGES + 1, MAX_DEPENDENCY_GRAPH_DEPTH]);
  validateDependencyGraph(rootKey, rootVersion, graph.rows);
}

function validateDependencyGraph(rootKey: string, rootVersion: string, rows: readonly DependencyGraphRow[]): void {
  if (rows.length > MAX_DEPENDENCY_GRAPH_EDGES) throw new MarketplaceConflictError('The release dependency graph exceeds the supported edge limit.');
  const versions = new Map<string, string>([[rootKey, rootVersion]]);
  const dependencies = new Map<string, Set<string>>();
  let unavailable: Pick<DependencyGraphRow, 'dependency_key' | 'version_requirement'> | undefined;

  for (const row of rows) {
    requireOneVersion(versions, row.extension_key, row.version);
    requireOneVersion(versions, row.dependency_key, row.version_requirement);
    if (versions.size > MAX_DEPENDENCY_GRAPH_NODES) throw new MarketplaceConflictError('The release dependency graph exceeds the supported extension limit.');
    if (row.depth >= MAX_DEPENDENCY_GRAPH_DEPTH && row.continues && !row.cycle) throw new MarketplaceConflictError('The release dependency graph exceeds the supported depth limit.');
    const targets = dependencies.get(row.extension_key) ?? new Set<string>();
    targets.add(row.dependency_key);
    dependencies.set(row.extension_key, targets);
    if (!row.dependency_release_id && !unavailable) unavailable = row;
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (key: string): void => {
    if (visiting.has(key)) throw new MarketplaceConflictError(`The release dependency graph contains a cycle involving ${key}.`);
    if (visited.has(key)) return;
    visiting.add(key);
    for (const dependency of dependencies.get(key) ?? []) visit(dependency);
    visiting.delete(key);
    visited.add(key);
  };
  visit(rootKey);

  if (unavailable) throw new MarketplaceConflictError(`The release requires unavailable dependency ${unavailable.dependency_key}@${unavailable.version_requirement}.`);
}

function requireOneVersion(versions: Map<string, string>, key: string, version: string): void {
  const selected = versions.get(key);
  if (selected && selected !== version) throw new MarketplaceConflictError(`The release dependency graph requires incompatible versions of ${key}.`);
  versions.set(key, version);
}
function releaseDependencyTable(kind: Kind): string { return `${kind}_marketplace_release_dependencies`; }

function rethrowCreationConflict(error: unknown): never {
  if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
    throw new MarketplaceConflictError('This Marketplace entry or release already exists.');
  }
  throw error;
}
