import {
  parseLanguageManifest,
  parsePluginManifest,
  parseThemeManifest,
  MAX_EXTENSION_RUNTIME_RELEASES,
  validateExtensionDependencyGraph,
  type ExtensionIdentity,
} from '@platform/extensions';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';

const MAX_RELEASES_PER_FAMILY = MAX_EXTENSION_RUNTIME_RELEASES;
const MAX_ROLLBACK_CANDIDATES = 8;
const DIAGNOSTIC_CODE = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;

export type ExtensionFamily = 'plugin' | 'theme' | 'language';
type ReleaseState = 'staged' | 'active' | 'quarantined' | 'retired';

export type InstalledExtensionRelease<Manifest extends ExtensionIdentity = ExtensionIdentity> = Readonly<{
  id: string;
  family: ExtensionFamily;
  key: string;
  releaseId: string;
  version: string;
  artifactObjectKey: string;
  artifactSha256: string;
  manifest: Manifest;
  state: ReleaseState;
  installedByUserId: string;
}>;

export type ReconciledExtension<Manifest extends ExtensionIdentity, Loaded> = Readonly<{
  release: InstalledExtensionRelease<Manifest>;
  loaded: Loaded;
}>;

type ReleaseRow = Readonly<{
  id: string;
  key: string;
  marketplace_release_id: string;
  version: string;
  artifact_object_key: string;
  artifact_sha256: string;
  manifest: unknown;
  state: ReleaseState;
  installed_by_user_id: string;
}>;

export type ExtensionReconciliationTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class ExtensionReleaseLoadError extends Error {
  readonly diagnosticCode: string;

  constructor(diagnosticCode: string, message: string, options?: ErrorOptions) {
    if (!DIAGNOSTIC_CODE.test(diagnosticCode) || diagnosticCode.length > 100) {
      throw new TypeError('Extension release diagnostic code is invalid.');
    }
    super(message, options);
    this.name = 'ExtensionReleaseLoadError';
    this.diagnosticCode = diagnosticCode;
  }
}

export async function reconcileExtensionReleases<Manifest extends ExtensionIdentity, Loaded>(options: Readonly<{
  family: ExtensionFamily;
  baseManifests: readonly Manifest[];
  load(release: InstalledExtensionRelease<Manifest>): Promise<Loaded>;
  validateSnapshot?(loaded: readonly Loaded[]): void;
  runTransaction?: ExtensionReconciliationTransactionRunner;
}>): Promise<readonly ReconciledExtension<Manifest, Loaded>[]> {
  const runTransaction = options.runTransaction ?? withTransaction;
  const familyLabel = familyLabelFor(options.family);
  validateExtensionDependencyGraph(options.baseManifests, familyLabel);
  const baseByKey = new Map(options.baseManifests.map((manifest) => [manifest.key, manifest]));
  const loadedByRelease = new Map<string, Loaded>();
  const initial = await readReleases(runTransaction, options.family, ['active', 'staged']);
  const active = new Map<string, ReconciledExtension<Manifest, Loaded>>();
  const invalidActiveKeys = new Set<string>();

  for (const row of initial.filter((candidate) => candidate.state === 'active')) {
    try {
      const release = parseRelease<Manifest>(options.family, row);
      if (baseByKey.has(release.key)) throw new ExtensionReleaseLoadError('identity.reserved', 'The extension key is owned by Core.');
      const loaded = await loadCached(release, options.load, loadedByRelease);
      validateLoadedSnapshot(options.validateSnapshot, [...active.values()].map((entry) => entry.loaded).concat(loaded));
      active.set(release.key, Object.freeze({ release, loaded }));
    } catch (error) {
      if (retryableLoadFailure(error)) throw error;
      invalidActiveKeys.add(row.key);
      await quarantineRelease(runTransaction, options.family, row.key, row.id, diagnosticCode(error), ['active']);
    }
  }

  await quarantineInvalidActiveDependencies(runTransaction, options.family, baseByKey, active, invalidActiveKeys);
  await restoreRetiredReleases({
    family: options.family,
    runTransaction,
    baseByKey,
    active,
    invalidActiveKeys,
    load: options.load,
    validateSnapshot: options.validateSnapshot,
    loadedByRelease,
  });

  const pending = new Map<string, InstalledExtensionRelease<Manifest>>();
  for (const row of initial.filter((candidate) => candidate.state === 'staged')) {
    try {
      const release = parseRelease<Manifest>(options.family, row);
      if (baseByKey.has(release.key)) throw new ExtensionReleaseLoadError('identity.reserved', 'The extension key is owned by Core.');
      const loaded = await loadCached(release, options.load, loadedByRelease);
      validateLoadedSnapshot(options.validateSnapshot, [
        ...[...active.values()].filter((entry) => entry.release.key !== release.key).map((entry) => entry.loaded),
        ...[...pending.values()].filter((entry) => entry.key !== release.key).map((entry) => loadedByRelease.get(releaseCacheKey(entry))!),
        loaded,
      ]);
      pending.set(release.key, release);
    } catch (error) {
      if (retryableLoadFailure(error)) throw error;
      await quarantineRelease(runTransaction, options.family, row.key, row.id, diagnosticCode(error), ['staged']);
    }
  }

  let progressed = true;
  while (progressed && pending.size > 0) {
    progressed = false;
    for (const [key, release] of pending) {
      if (!dependenciesSatisfied(release.manifest, baseByKey, active)) continue;
      const activated = await activateRelease(runTransaction, options.family, release, ['staged'], baseByKey);
      pending.delete(key);
      progressed = true;
      if (!activated) continue;
      active.set(key, Object.freeze({ release: Object.freeze({ ...release, state: 'active' }), loaded: loadedByRelease.get(releaseCacheKey(release))! }));
    }
  }

  for (const release of cycleMembers(pending)) {
    await quarantineRelease(runTransaction, options.family, release.key, release.id, 'dependency.cycle', ['staged']);
    pending.delete(release.key);
  }

  return loadCurrentActive({
    family: options.family,
    runTransaction,
    baseByKey,
    load: options.load,
    validateSnapshot: options.validateSnapshot,
    loadedByRelease,
  });
}

async function quarantineInvalidActiveDependencies<Manifest extends ExtensionIdentity, Loaded>(
  runTransaction: ExtensionReconciliationTransactionRunner,
  family: ExtensionFamily,
  baseByKey: ReadonlyMap<string, Manifest>,
  active: Map<string, ReconciledExtension<Manifest, Loaded>>,
  invalidActiveKeys: Set<string>,
): Promise<void> {
  let changed = true;
  while (changed) {
    changed = false;
    for (const [key, extension] of active) {
      if (dependencyClosureIsValid(key, baseByKey, active)) continue;
      await quarantineRelease(runTransaction, family, key, extension.release.id, 'dependency.unavailable', ['active']);
      active.delete(key);
      invalidActiveKeys.add(key);
      changed = true;
    }
  }
}

async function restoreRetiredReleases<Manifest extends ExtensionIdentity, Loaded>(options: Readonly<{
  family: ExtensionFamily;
  runTransaction: ExtensionReconciliationTransactionRunner;
  baseByKey: ReadonlyMap<string, Manifest>;
  active: Map<string, ReconciledExtension<Manifest, Loaded>>;
  invalidActiveKeys: Set<string>;
  load(release: InstalledExtensionRelease<Manifest>): Promise<Loaded>;
  validateSnapshot?(loaded: readonly Loaded[]): void;
  loadedByRelease: Map<string, Loaded>;
}>): Promise<void> {
  let progressed = true;
  while (progressed && options.invalidActiveKeys.size > 0) {
    progressed = false;
    for (const key of [...options.invalidActiveKeys]) {
      const candidates = await readRetiredReleases(options.runTransaction, options.family, key);
      for (const row of candidates) {
        try {
          const release = parseRelease<Manifest>(options.family, row);
          if (options.baseByKey.has(release.key) || !dependenciesSatisfied(release.manifest, options.baseByKey, options.active)) continue;
          const loaded = await loadCached(release, options.load, options.loadedByRelease);
          validateLoadedSnapshot(options.validateSnapshot, [
            ...[...options.active.values()].filter((entry) => entry.release.key !== release.key).map((entry) => entry.loaded),
            loaded,
          ]);
          if (!await activateRelease(options.runTransaction, options.family, release, ['retired'], options.baseByKey)) continue;
          options.active.set(key, Object.freeze({ release: Object.freeze({ ...release, state: 'active' }), loaded }));
          options.invalidActiveKeys.delete(key);
          progressed = true;
          break;
        } catch (error) {
          if (retryableLoadFailure(error)) throw error;
          // Retired releases remain immutable evidence; try the next bounded candidate.
        }
      }
    }
  }
}

async function loadCurrentActive<Manifest extends ExtensionIdentity, Loaded>(options: Readonly<{
  family: ExtensionFamily;
  runTransaction: ExtensionReconciliationTransactionRunner;
  baseByKey: ReadonlyMap<string, Manifest>;
  load(release: InstalledExtensionRelease<Manifest>): Promise<Loaded>;
  validateSnapshot?(loaded: readonly Loaded[]): void;
  loadedByRelease: Map<string, Loaded>;
}>): Promise<readonly ReconciledExtension<Manifest, Loaded>[]> {
  const rows = await readReleases(options.runTransaction, options.family, ['active']);
  const loaded = new Map<string, ReconciledExtension<Manifest, Loaded>>();
  for (const row of rows) {
    try {
      const release = parseRelease<Manifest>(options.family, row);
      if (options.baseByKey.has(release.key)) throw new ExtensionReleaseLoadError('identity.reserved', 'The extension key is owned by Core.');
      const value = await loadCached(release, options.load, options.loadedByRelease);
      validateLoadedSnapshot(options.validateSnapshot, [...loaded.values()].map((entry) => entry.loaded).concat(value));
      loaded.set(release.key, Object.freeze({ release, loaded: value }));
    } catch (error) {
      if (retryableLoadFailure(error)) throw error;
      await quarantineRelease(options.runTransaction, options.family, row.key, row.id, diagnosticCode(error), ['active']);
    }
  }
  for (const [key, extension] of [...loaded]) {
    if (dependencyClosureIsValid(key, options.baseByKey, loaded)) continue;
    await quarantineRelease(options.runTransaction, options.family, key, extension.release.id, 'dependency.unavailable', ['active']);
    loaded.delete(key);
  }
  return Object.freeze([...loaded.values()].sort((left, right) => left.release.key.localeCompare(right.release.key)));
}

/** Resource/dependency failures are not evidence that signed bytes are invalid.
 * Abort reconciliation without replacing the published snapshot or retiring a
 * healthy release. Error wrappers preserve the explicit host retryability. */
function retryableLoadFailure(error: unknown): boolean {
  const visited = new Set<object>();
  let current = error;
  for (let depth = 0; depth < 8 && current && typeof current === 'object'; depth += 1) {
    if (visited.has(current)) return false;
    visited.add(current);
    if ('retryable' in current && current.retryable === true) return true;
    if ('code' in current && typeof current.code === 'string'
      && (['ENOSPC', 'EDQUOT', 'EMFILE', 'ENFILE', 'EIO', 'EBUSY', 'ETIMEDOUT', 'EACCES', 'ENOENT'].includes(current.code)
        || /^(?:08|40|53|57|55P03)/u.test(current.code))) return true;
    current = 'cause' in current ? current.cause : undefined;
  }
  return false;
}

async function readReleases(
  runTransaction: ExtensionReconciliationTransactionRunner,
  family: ExtensionFamily,
  states: readonly ReleaseState[],
): Promise<readonly ReleaseRow[]> {
  const configuration = familyConfiguration(family);
  return runTransaction({ platformAdmin: true }, async (client) => {
    const result = await client.query<ReleaseRow>(`
      SELECT release.id::TEXT,
             release.${configuration.keyColumn} AS key,
             release.marketplace_release_id,
             release.version,
             release.artifact_object_key,
             release.artifact_sha256,
             release.manifest,
             release.state,
             release.installed_by_user_id::TEXT
      FROM ${configuration.releaseTable} AS release
      WHERE release.state = ANY($1::VARCHAR[])
      ${family === 'plugin' ? `AND EXISTS (SELECT 1 FROM plugin_installations installation WHERE installation.plugin_key = release.plugin_key AND installation.removal_requested_at IS NULL)` : ''}
      ORDER BY release.${configuration.keyColumn}, release.id
      LIMIT $2`, [states, MAX_RELEASES_PER_FAMILY + 1]);
    if (result.rows.length > MAX_RELEASES_PER_FAMILY) {
      throw new Error(`${familyLabelFor(family)} release registry exceeds ${MAX_RELEASES_PER_FAMILY} active and staged releases.`);
    }
    return Object.freeze([...result.rows]);
  });
}

async function readRetiredReleases(
  runTransaction: ExtensionReconciliationTransactionRunner,
  family: ExtensionFamily,
  key: string,
): Promise<readonly ReleaseRow[]> {
  const configuration = familyConfiguration(family);
  return runTransaction({ platformAdmin: true }, async (client) => Object.freeze([...(await client.query<ReleaseRow>(`
    SELECT release.id::TEXT,
           release.${configuration.keyColumn} AS key,
           release.marketplace_release_id,
           release.version,
           release.artifact_object_key,
           release.artifact_sha256,
           release.manifest,
           release.state,
           release.installed_by_user_id::TEXT
    FROM ${configuration.releaseTable} AS release
    WHERE release.${configuration.keyColumn} = $1 AND release.state = 'retired'
    ${family === 'plugin' ? `AND EXISTS (SELECT 1 FROM plugin_installations installation WHERE installation.plugin_key = release.plugin_key AND installation.removal_requested_at IS NULL)` : ''}
    ORDER BY release.activated_at DESC NULLS LAST, release.id DESC
    LIMIT $2`, [key, MAX_ROLLBACK_CANDIDATES])).rows]));
}

async function activateRelease(
  runTransaction: ExtensionReconciliationTransactionRunner,
  family: ExtensionFamily,
  release: InstalledExtensionRelease,
  sourceStates: readonly ('staged' | 'retired')[],
  baseByKey: ReadonlyMap<string, ExtensionIdentity>,
): Promise<boolean> {
  const configuration = familyConfiguration(family);
  try {
    return await runTransaction({ platformAdmin: true }, async (client) => {
    await reconciliationLock(client, family);
    await extensionLock(client, family, release.key);
    const current = await client.query<{ state: ReleaseState }>(`
      SELECT state FROM ${configuration.releaseTable}
      WHERE ${configuration.keyColumn} = $1 AND id = $2::BIGINT
      ${family === 'plugin' ? `AND EXISTS (SELECT 1 FROM plugin_installations installation WHERE installation.plugin_key = $1 AND installation.removal_requested_at IS NULL)` : ''}
      FOR UPDATE`, [release.key, release.id]);
    const state = current.rows[0]?.state;
    if (!await exactDependenciesAreActive(client, configuration, release.manifest, baseByKey)) return false;
    if (state === 'active') return true;
    if (!state || !sourceStates.includes(state as 'staged' | 'retired')) return false;
    await client.query(`
      UPDATE ${configuration.releaseTable}
      SET state = 'retired', retired_at = NOW(), quarantined_at = NULL, diagnostic_code = NULL
      WHERE ${configuration.keyColumn} = $1 AND state = 'active' AND id <> $2::BIGINT`, [release.key, release.id]);
    const activated = await client.query(`
      UPDATE ${configuration.releaseTable}
      SET state = 'active', activated_at = NOW(), quarantined_at = NULL, retired_at = NULL, diagnostic_code = NULL
      WHERE ${configuration.keyColumn} = $1 AND id = $2::BIGINT AND state = $3`, [release.key, release.id, state]);
    if (activated.rowCount !== 1) return false;
    await touchInstallation(client, configuration, release.key);
    return true;
  });
  } catch (error) {
    if (family !== 'plugin' || !error || typeof error !== 'object' || !('constraint' in error) || error.constraint !== 'plugin_contribution_references') throw error;
    if (sourceStates.includes('staged')) await quarantineRelease(runTransaction, family, release.key, release.id, 'contributions.in_use', ['staged']);
    return false;
  }
}

async function quarantineRelease(
  runTransaction: ExtensionReconciliationTransactionRunner,
  family: ExtensionFamily,
  key: string,
  id: string,
  diagnostic: string,
  sourceStates: readonly ('staged' | 'active')[],
): Promise<boolean> {
  const configuration = familyConfiguration(family);
  return runTransaction({ platformAdmin: true }, async (client) => {
    await reconciliationLock(client, family);
    await extensionLock(client, family, key);
    const quarantined = await client.query(`
      UPDATE ${configuration.releaseTable}
      SET state = 'quarantined', quarantined_at = NOW(), retired_at = NULL, diagnostic_code = $3
      WHERE ${configuration.keyColumn} = $1 AND id = $2::BIGINT AND state = ANY($4::VARCHAR[])`,
    [key, id, diagnostic, sourceStates]);
    if (quarantined.rowCount !== 1) return false;
    await touchInstallation(client, configuration, key);
    return true;
  });
}

async function touchInstallation(client: PoolClient, configuration: FamilyConfiguration, key: string): Promise<void> {
  const touched = await client.query(`UPDATE ${configuration.installationTable} SET updated_at = NOW() WHERE ${configuration.keyColumn} = $1`, [key]);
  if (touched.rowCount !== 1) throw new Error('Extension installation policy is unavailable.');
}

function extensionLock(client: PoolClient, family: ExtensionFamily, key: string): Promise<unknown> {
  return client.query('SELECT pg_advisory_xact_lock(hashtextextended($1 || $2, 0))', [`${family}-installation:`, key]);
}

function reconciliationLock(client: PoolClient, family: ExtensionFamily): Promise<unknown> {
  return client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`${family}-reconciliation`]);
}

async function exactDependenciesAreActive(
  client: PoolClient,
  configuration: FamilyConfiguration,
  manifest: ExtensionIdentity,
  baseByKey: ReadonlyMap<string, ExtensionIdentity>,
): Promise<boolean> {
  const external = manifest.dependencies.filter((dependency) => !baseByKey.has(dependency.key));
  if (manifest.dependencies.some((dependency) => (
    baseByKey.has(dependency.key) && baseByKey.get(dependency.key)?.version !== dependency.version
  ))) return false;
  if (external.length === 0) return true;
  const result = await client.query<{ key: string; version: string }>(`
    SELECT ${configuration.keyColumn} AS key, version
    FROM ${configuration.releaseTable}
    WHERE ${configuration.keyColumn} = ANY($1::TEXT[]) AND state = 'active'
    ${configuration.keyColumn === 'plugin_key' ? `AND EXISTS (SELECT 1 FROM plugin_installations installation WHERE installation.plugin_key = ${configuration.releaseTable}.plugin_key AND installation.removal_requested_at IS NULL)` : ''}
    FOR SHARE`, [external.map(({ key }) => key)]);
  const active = new Map(result.rows.map(({ key, version }) => [key, version]));
  return external.every((dependency) => active.get(dependency.key) === dependency.version);
}

function parseRelease<Manifest extends ExtensionIdentity>(family: ExtensionFamily, row: ReleaseRow): InstalledExtensionRelease<Manifest> {
  const manifest = (family === 'plugin'
    ? parsePluginManifest(row.manifest)
    : family === 'theme'
      ? parseThemeManifest(row.manifest)
      : parseLanguageManifest(row.manifest)) as unknown as Manifest;
  if (manifest.key !== row.key || manifest.version !== row.version) {
    throw new ExtensionReleaseLoadError('manifest.identity_mismatch', 'The release manifest does not match its stored identity.');
  }
  return Object.freeze({
    id: row.id,
    family,
    key: row.key,
    releaseId: row.marketplace_release_id,
    version: row.version,
    artifactObjectKey: row.artifact_object_key,
    artifactSha256: row.artifact_sha256,
    manifest,
    state: row.state,
    installedByUserId: row.installed_by_user_id,
  });
}

async function loadCached<Manifest extends ExtensionIdentity, Loaded>(
  release: InstalledExtensionRelease<Manifest>,
  load: (release: InstalledExtensionRelease<Manifest>) => Promise<Loaded>,
  cache: Map<string, Loaded>,
): Promise<Loaded> {
  const key = releaseCacheKey(release);
  if (cache.has(key)) return cache.get(key)!;
  const loaded = await load(release);
  cache.set(key, loaded);
  return loaded;
}

function releaseCacheKey(release: InstalledExtensionRelease): string {
  return `${release.id}\u0000${release.artifactSha256}`;
}

function dependenciesSatisfied<Manifest extends ExtensionIdentity, Loaded>(
  manifest: ExtensionIdentity,
  baseByKey: ReadonlyMap<string, Manifest>,
  active: ReadonlyMap<string, ReconciledExtension<Manifest, Loaded>>,
): boolean {
  return manifest.dependencies.every((dependency) => (
    baseByKey.get(dependency.key)?.version === dependency.version
    || active.get(dependency.key)?.release.version === dependency.version
  ));
}

function dependencyClosureIsValid<Manifest extends ExtensionIdentity, Loaded>(
  key: string,
  baseByKey: ReadonlyMap<string, Manifest>,
  active: ReadonlyMap<string, ReconciledExtension<Manifest, Loaded>>,
): boolean {
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (candidateKey: string): boolean => {
    if (baseByKey.has(candidateKey)) return true;
    if (visiting.has(candidateKey)) return false;
    if (visited.has(candidateKey)) return true;
    const candidate = active.get(candidateKey);
    if (!candidate) return false;
    visiting.add(candidateKey);
    for (const dependency of candidate.release.manifest.dependencies) {
      const base = baseByKey.get(dependency.key);
      if (base) {
        if (base.version !== dependency.version) return false;
        continue;
      }
      const target = active.get(dependency.key);
      if (!target || target.release.version !== dependency.version || !visit(dependency.key)) return false;
    }
    visiting.delete(candidateKey);
    visited.add(candidateKey);
    return true;
  };
  return visit(key);
}

function cycleMembers<Manifest extends ExtensionIdentity>(pending: ReadonlyMap<string, InstalledExtensionRelease<Manifest>>): readonly InstalledExtensionRelease<Manifest>[] {
  const cycles = new Set<string>();
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (key: string, path: readonly string[]): void => {
    if (visiting.has(key)) {
      const start = path.indexOf(key);
      for (const member of path.slice(start)) cycles.add(member);
      return;
    }
    if (visited.has(key)) return;
    visiting.add(key);
    const release = pending.get(key);
    for (const dependency of release?.manifest.dependencies ?? []) if (pending.has(dependency.key)) visit(dependency.key, [...path, dependency.key]);
    visiting.delete(key);
    visited.add(key);
  };
  for (const key of pending.keys()) visit(key, [key]);
  return Object.freeze([...cycles].flatMap((key) => pending.get(key) ? [pending.get(key)!] : []));
}

function diagnosticCode(error: unknown): string {
  const code = error && typeof error === 'object' && 'diagnosticCode' in error
    ? (error as { diagnosticCode?: unknown }).diagnosticCode
    : undefined;
  return typeof code === 'string' && code.length <= 100 && DIAGNOSTIC_CODE.test(code) ? code : 'artifact.invalid';
}

function validateLoadedSnapshot<Loaded>(validate: ((loaded: readonly Loaded[]) => void) | undefined, loaded: readonly Loaded[]): void {
  if (!validate) return;
  try {
    validate(Object.freeze([...loaded]));
  } catch (error) {
    if (error instanceof ExtensionReleaseLoadError) throw error;
    throw new ExtensionReleaseLoadError('registry.conflict', 'The extension conflicts with the active registry.', { cause: error });
  }
}

type FamilyConfiguration = Readonly<{
  keyColumn: string;
  installationTable: string;
  releaseTable: string;
}>;

function familyConfiguration(family: ExtensionFamily): FamilyConfiguration {
  return Object.freeze({
    keyColumn: `${family}_key`,
    installationTable: `${family}_installations`,
    releaseTable: `${family}_installation_releases`,
  });
}

function familyLabelFor(family: ExtensionFamily): 'Plugin' | 'Theme' | 'Language' {
  return family === 'plugin' ? 'Plugin' : family === 'theme' ? 'Theme' : 'Language';
}
