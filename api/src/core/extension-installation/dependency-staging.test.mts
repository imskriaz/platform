import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, generateKeyPairSync } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { ArchiveExtractionBudget, PluginArtifactStore, ThemeArtifactStore, LanguageArtifactStore } from '@platform/marketplace-client';
import { MAX_EXTENSION_RUNTIME_RELEASES } from '@platform/extensions';
import { InstallationOperations } from './operations.ts';
import { installationResourceConfiguration } from './configuration.ts';
import { PluginMarketplaceClientService, ThemeMarketplaceClientService, LanguageMarketplaceClientService,
  createPluginMarketplaceClientService, createThemeMarketplaceClientService, createLanguageMarketplaceClientService,
  MarketplaceClientIntegrityError, MarketplaceInstallationConflictError, MarketplaceInstallBusyError, MarketplaceInstallationTimeoutError } from './runtime.ts';

type Family = 'plugin' | 'theme' | 'language';
type TransactionRunner = NonNullable<ConstructorParameters<typeof PluginMarketplaceClientService>[3]>;
const content = Buffer.from('PK\u0003\u0004');
const checksum = createHash('sha256').update(content).digest('hex');
const environment = { MARKETPLACE_URL: 'https://marketplace.example' };
const root = 'a-root', dependency = 'z-dependency';
const order = [dependency, root];

function release(family: Family, key: string, dependencies: readonly { key: string; version: string }[] = []) {
  const id = key === root ? '4' : key === dependency ? '2' : (BigInt(`0x${createHash('sha256').update(key).digest('hex').slice(0, 12)}`) + 10n).toString();
  const manifest = { key, name: key, summary: 'Dependency acceptance', author: 'Platform Test', version: '1.0.0',
    hostApi: 1, allowedScopes: ['platform'], dependencies,
    ...(family === 'plugin' ? { serverEntry: 'server.mjs' } : family === 'theme'
      ? { slotApiVersion: 4, styleEntry: 'style.css', themeConfigEntry: 'theme.json', templatesDirectory: 'templates' }
      : { locale: key === root ? 'bn' : 'en', flagEmoji: '🇧🇩', pathSegment: key === root ? 'bn' : 'en', catalogs: [] }) };
  return { release_id: id, [`${family}_id`]: id, [`${family}_key`]: key, version: manifest.version,
    marketplace_slug: key, artifact_sha256: checksum, artifact_size: content.length,
    attestation_key_id: 'test', attestation_signature: 'a'.repeat(86), manifest };
}

function fixture(family: Family, gate?: Promise<void>, graph?: ReadonlyMap<string, readonly { key: string; version: string }[]>,
  configuredEnvironment: NodeJS.ProcessEnv = environment, artifactSizes?: ReadonlyMap<string, number>, operations?: InstallationOperations,
  onEvent?: (event: string) => void, preparationGate?: Promise<void>, expandedSizes?: ReadonlyMap<string, number>) {
  const events: string[] = [];
  const requests: string[] = [];
  const options = { preparationFailure: false, invalidArtifact: false, invalidDependency: false,
    stageFailure: false, commitUnknown: false, dependencyRetiring: false, staleRoot: false, offline: false, putFailure: false,
    untrustedDependency: false, storedMetadataFailure: false, storedShaFailure: false, storedSizeFailure: false };
  let records = new Map<string, Record<string, unknown>>();
  let stageCommits = 0;
  let stageTail = Promise.resolve();
  const runTransaction: TransactionRunner = async (_context, operation) => {
    let before = structuredClone(records); let changed = false;
    let releaseStage: (() => void) | undefined;
    const query = async (sql: string, values: readonly unknown[] = []) => {
      const normalized = sql.replace(/\s+/gu, ' ').trim(); const key = String(values[0]);
      if (normalized.includes('pg_advisory_xact_lock')) {
        if (key === `${family}-reconciliation`) {
          const preceding = stageTail;
          const held = new Promise<void>((resolve) => { releaseStage = resolve; });
          stageTail = preceding.then(() => held);
          await preceding; before = structuredClone(records);
        }
        events.push(`lock:${values.length === 2 ? `${key}:${values[1]}` : key}`);
        return { rows: [], rowCount: 1 };
      }
      if (normalized.startsWith('SELECT removal_requested_at')) return { rows: records.has(key) || options.dependencyRetiring && key === dependency
        ? [{ removal_requested_at: options.dependencyRetiring && key === dependency ? new Date() : null, removed_at: null }] : [], rowCount: 1 };
      if (normalized.includes(`FROM ${family}_installations AS installation`)) {
        onEvent?.(`${normalized.includes('FOR UPDATE') ? 'locked-read' : 'snapshot'}:${key}`);
        if (options.staleRoot && key === root && normalized.includes('FOR UPDATE')) {
          return { rows: [{ id: '99', key, revision: '99', active_version: '2.0.0', status: 'installed' }], rowCount: 1 };
        }
        const row = records.get(key); return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
      }
      if (normalized.startsWith(`INSERT INTO ${family}_installations`)) {
        changed = true; events.push(`policy:${key}`);
        onEvent?.(`policy:${key}`);
        if (records.has(key)) return { rows: [], rowCount: 0 };
        records.set(key, { id: String(records.size + 1), key, marketplace_slug: values[1], revision: '1',
          active_version: null, auto_update: false, update_channel: 'stable' });
        return { rows: [], rowCount: 1 };
      }
      if (normalized.startsWith(`UPDATE ${family}_installation_releases SET state`)) return { rows: [], rowCount: 0 };
      if (normalized.startsWith(`INSERT INTO ${family}_installation_releases`)) {
        changed = true; events.push(`stage:${key}`);
        onEvent?.(`stage:${key}`);
        if (options.stageFailure && key === root) throw new Error('storage unavailable');
        records.set(key, { ...records.get(key), marketplace_release_id: values[1], version: values[2], artifact_object_key: values[3],
          artifact_sha256: values[4], status: 'staged', installed_by_user_id: values[6] });
        return { rows: [], rowCount: 1 };
      }
      if (normalized.startsWith('UPDATE plugin_installations SET removal_requested_at')) return { rows: [], rowCount: 1 };
      throw new Error('Unexpected dependency-staging statement.');
    };
    try {
      let result;
      try { result = await operation({ query } as unknown as PoolClient); }
      catch (error) { if (changed) { records = before; events.push('rollback'); } throw error; }
      if (changed) {
        stageCommits += 1; events.push('commit');
        if (options.commitUnknown) { options.commitUnknown = false; throw new Error('commit response lost'); }
      }
      return result;
    } finally { releaseStage?.(); }
  };
  const contentFor = (key: string) => {
    if (!artifactSizes?.has(key)) return content;
    const bytes = Buffer.alloc(artifactSizes.get(key)!, 1); content.copy(bytes); return bytes;
  };
  const candidateFor = (key: string, dependencies: readonly { key: string; version: string }[]) => {
    const value = release(family, key, dependencies);
    const bytes = contentFor(key);
    return { ...value, artifact_size: bytes.length, artifact_sha256: createHash('sha256').update(bytes).digest('hex') };
  };
  const fetchImplementation: typeof fetch = async (input) => {
    await gate;
    const url = new URL(String(input)); requests.push(url.pathname);
    if (options.offline) throw new Error('Marketplace offline');
    if (url.pathname.endsWith('/download')) {
      const segments = url.pathname.split('/'); const key = segments.at(-4)!;
      const bytes = options.invalidArtifact && url.pathname.includes(root) ? Buffer.from('PKxx') : contentFor(key);
      return new Response(bytes, { headers: { 'content-length': String(bytes.length) } });
    }
    if (url.pathname.includes('/by-key/')) {
      const key = decodeURIComponent(url.pathname.split('/by-key/')[1]!.split('/')[0]!);
      const value = candidateFor(key, graph?.get(key) ?? []);
      return Response.json(options.invalidDependency ? { ...value, manifest: { ...value.manifest, unexpected: true } } : value);
    }
    return Response.json(candidateFor(root, graph?.get(root) ?? [{ key: dependency, version: '1.0.0' }]));
  };
  const artifacts = {
    put: async (bytes: Buffer) => {
      onEvent?.('put');
      if (options.putFailure) throw new Error('storage full');
      const actualChecksum = createHash('sha256').update(bytes).digest('hex');
      return { object_key: options.storedMetadataFailure ? `aa/${'a'.repeat(62)}` : `${actualChecksum.slice(0, 2)}/${actualChecksum.slice(2)}`,
        sha256: options.storedShaFailure ? 'a'.repeat(64) : actualChecksum, size: bytes.length + (options.storedSizeFailure ? 1 : 0), created: true };
    },
    read: async () => { throw new Error('Artifact read is not used.'); }, remove: async () => undefined,
    prepareInstallation: async (candidate: { manifest: { key: string }; version: string; artifact_sha256: string }, budget?: ArchiveExtractionBudget) => {
      budget?.reserveExpandedBytes(`${family}:${candidate.manifest.key}@${candidate.version}:${candidate.artifact_sha256}`, expandedSizes?.get(candidate.manifest.key) ?? contentFor(candidate.manifest.key).length);
      events.push(`prepare:${candidate.manifest.key}`);
      onEvent?.(`prepare:${candidate.manifest.key}`);
      await preparationGate;
      if (options.preparationFailure && candidate.manifest.key === root) throw new Error('storage full');
      return { release_path: `releases/${candidate.manifest.key}` };
    },
  };
  const verifier = { verify: (input: { extension_key: string }) => !options.untrustedDependency || input.extension_key !== dependency };
  const createService = () => family === 'plugin'
    ? new PluginMarketplaceClientService(configuredEnvironment, artifacts as PluginArtifactStore, fetchImplementation, runTransaction, verifier, operations)
    : family === 'theme' ? new ThemeMarketplaceClientService(configuredEnvironment, artifacts as ThemeArtifactStore, fetchImplementation, runTransaction, verifier, operations)
      : new LanguageMarketplaceClientService(configuredEnvironment, artifacts as LanguageArtifactStore, fetchImplementation, runTransaction, verifier, operations);
  return { events, requests, options, createService, records: () => records, commits: () => stageCommits };
}

for (const family of ['plugin', 'theme', 'language'] as const) {
  test(`${family} shares an expanded file budget across preparation and never stages an excessive plan`, async () => {
    const limit = 1024 * 1024;
    const configured = { ...environment, EXTENSION_INSTALL_MAX_EXPANDED_BYTES: String(limit) };
    const excessive = fixture(family, undefined, undefined, configured, undefined, undefined, undefined, undefined, new Map([[dependency, limit], [root, 4]]));
    await assert.rejects(excessive.createService().install('1', root, '4'), MarketplaceClientIntegrityError);
    assert.deepEqual(excessive.events.filter((event) => event.startsWith('prepare:')), [`prepare:${dependency}`]);
    assert.equal(excessive.records().size, 0);
    assert.equal(excessive.commits(), 0);
    const exact = fixture(family, undefined, undefined, configured, undefined, undefined, undefined, undefined, new Map([[dependency, limit - 4], [root, 4]]));
    assert.equal((await exact.createService().install('1', root, '4')).status, 'staged');
    assert.equal(exact.records().size, 2);
    assert.equal(exact.commits(), 1);
  });

  test(`${family} expiry at snapshot, storage, preparation or staged writes prevents a partial commit and permits retry`, async () => {
    for (const expiredPhase of [`snapshot:${dependency}`, 'put', `prepare:${dependency}`, `policy:${dependency}`, `stage:${dependency}`, `stage:${root}`]) {
      let now = 0;
      let reports = 0;
      const configured = { ...environment, EXTENSION_INSTALL_TIMEOUT_MS: '50' };
      const operations = new InstallationOperations(installationResourceConfiguration(configured), { now: () => now, onUnresponsive: () => { reports += 1; } });
      const state = fixture(family, undefined, undefined, configured, undefined, operations, (event) => { if (event === expiredPhase) now = 50; });
      const service = state.createService();
      await assert.rejects(service.install('1', root, '4'), MarketplaceInstallationTimeoutError);
      assert.equal(state.records().size, 0);
      assert.equal(state.commits(), 0);
      assert.equal(operations.snapshot().active, 0);
      assert.equal(reports, 0);
      if (expiredPhase.startsWith('stage:') || expiredPhase.startsWith('policy:')) assert.ok(state.events.includes('rollback'));
      if (expiredPhase.startsWith('snapshot:')) assert.equal(state.requests.some((pathname) => pathname.endsWith('/download')), false);
      const recovered = fixture(family, undefined, undefined, configured, undefined, operations);
      assert.equal((await recovered.createService().install('1', root, '4')).status, 'staged');
      assert.equal(recovered.commits(), 1);
    }
  });

  test(`${family} non-responsive preparation holds its lease and cannot stage a late result`, async () => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    let reports = 0;
    const configured = { ...environment, EXTENSION_INSTALL_TIMEOUT_MS: '50', EXTENSION_INSTALL_SETTLEMENT_GRACE_MS: '50' };
    const operations = new InstallationOperations(installationResourceConfiguration(configured), { onUnresponsive: () => { reports += 1; } });
    const state = fixture(family, undefined, undefined, configured, undefined, operations, undefined, gate);
    const pending = state.createService().install('1', root, '4');
    try {
      await assert.rejects(pending, MarketplaceInstallationTimeoutError);
      assert.equal(operations.snapshot().active, 1);
      assert.equal(reports, 1);
      assert.equal(state.records().size, 0);
    } finally { finish(); await new Promise<void>((resolve) => setImmediate(resolve)); }
    assert.equal(operations.snapshot().active, 0);
    assert.equal(state.records().size, 0);
    assert.equal(state.commits(), 0);
  });

  test(`${family} a late metadata fetch retains the outer lease and never reaches archive preparation`, async () => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    const configured = { ...environment, EXTENSION_INSTALL_TIMEOUT_MS: '50', EXTENSION_INSTALL_SETTLEMENT_GRACE_MS: '50' };
    const operations = new InstallationOperations(installationResourceConfiguration(configured), { onUnresponsive: () => {} });
    const state = fixture(family, gate, undefined, configured, undefined, operations);
    const pending = state.createService().install('1', root, '4');
    try {
      await assert.rejects(pending, MarketplaceInstallationTimeoutError);
      assert.equal(operations.snapshot().active, 1);
      assert.equal(state.records().size, 0);
    } finally { finish(); await new Promise<void>((resolve) => setImmediate(resolve)); }
    assert.equal(operations.snapshot().active, 0);
    assert.equal(state.requests.some((pathname) => pathname.endsWith('/download')), false);
    assert.deepEqual(state.events, []);
  });

  test(`${family} rejects an excessive root before fetching dependencies or preparing artifacts`, async () => {
    const limit = 1024 * 1024;
    const state = fixture(family, undefined, undefined, { ...environment, EXTENSION_INSTALL_MAX_PLAN_BYTES: String(limit) }, new Map([[root, limit + 1]]));
    await assert.rejects(state.createService().install('1', root, '4'), MarketplaceClientIntegrityError);
    assert.equal(state.requests.length, 1);
    assert.deepEqual(state.events, []);
    assert.equal(state.records().size, 0);
    assert.equal(state.commits(), 0);
  });

  test(`${family} stops expansion at the signed aggregate limit and a restarted configuration can recover`, async () => {
    const limit = 1024 * 1024;
    const configured = { ...environment, EXTENSION_INSTALL_MAX_PLAN_BYTES: String(limit) };
    const graph = new Map([[root, [{ key: dependency, version: '1.0.0' }]], [dependency, [{ key: 'nested', version: '1.0.0' }]], ['nested', []]]);
    const state = fixture(family, undefined, graph, configured, new Map([[dependency, limit]]));
    const existing = state.createService();
    await assert.rejects(existing.install('1', root, '4'), MarketplaceClientIntegrityError);
    assert.equal(state.requests.some((pathname) => pathname.includes('/by-key/nested/')), false);
    assert.equal(state.requests.some((pathname) => pathname.endsWith('/download')), false);
    assert.deepEqual(state.events, []);
    assert.equal(state.records().size, 0);
    configured.EXTENSION_INSTALL_MAX_PLAN_BYTES = String(limit * 2);
    await assert.rejects(existing.install('1', root, '4'), MarketplaceClientIntegrityError);
    const result = await state.createService().install('1', root, '4');
    assert.equal(result.status, 'staged');
    assert.equal(state.records().size, 3);
    assert.equal(state.commits(), 1);
  });

  test(`${family} permits an exact-budget diamond and counts its shared dependency once`, async () => {
    const limit = 1024 * 1024;
    const graph = new Map([[root, [{ key: 'b-left', version: '1.0.0' }, { key: 'b-right', version: '1.0.0' }]],
      ['b-left', [{ key: 'c-shared', version: '1.0.0' }]], ['b-right', [{ key: 'c-shared', version: '1.0.0' }]], ['c-shared', []]]);
    const state = fixture(family, undefined, graph, { ...environment, EXTENSION_INSTALL_MAX_PLAN_BYTES: String(limit) }, new Map([['c-shared', limit - 12]]));
    assert.equal((await state.createService().install('1', root, '4')).status, 'staged');
    assert.equal(state.requests.filter((pathname) => pathname.includes('/by-key/c-shared/')).length, 1);
    assert.equal(state.records().size, 4);
    assert.equal(state.commits(), 1);
    const excessive = fixture(family, undefined, graph, { ...environment, EXTENSION_INSTALL_MAX_PLAN_BYTES: String(limit) }, new Map([['c-shared', limit - 11]]));
    await assert.rejects(excessive.createService().install('1', root, '4'), MarketplaceClientIntegrityError);
    assert.equal(excessive.requests.some((pathname) => pathname.endsWith('/download')), false);
    assert.equal(excessive.records().size, 0);
    assert.equal(excessive.commits(), 0);
  });

  test(`${family} prepares every dependency before one commit and takes owner locks in canonical order`, async () => {
    const state = fixture(family);
    const result = await state.createService().install('1', root, '4');
    assert.equal(result.status, 'staged'); assert.equal(state.commits(), 1);
    assert.deepEqual([...state.records().keys()], order);
    assert.ok(state.events.indexOf(`prepare:${root}`) < state.events.indexOf(`policy:${dependency}`));
    assert.deepEqual(state.events.filter((event) => event.startsWith('lock:')),
      [`lock:${family}-reconciliation`, `lock:${family}-installation:${root}`, `lock:${family}-installation:${dependency}`]);
    const prior = structuredClone(state.records());
    // A fresh service models process restart rather than relying on in-flight
    // promise coalescing or an in-memory success receipt.
    await state.createService().install('1', root, '4');
    assert.deepEqual(state.records(), prior); assert.equal(state.commits(), 1);
  });

  test(`${family} final-owner storage failure rolls back the dependency and a fresh attempt recovers`, async () => {
    const state = fixture(family); state.options.stageFailure = true;
    await assert.rejects(state.createService().install('1', root, '4'), /storage unavailable/u);
    assert.equal(state.records().size, 0); assert.equal(state.commits(), 0);
    assert.ok(state.events.includes(`stage:${dependency}`)); assert.ok(state.events.includes('rollback'));
    state.options.stageFailure = false;
    await state.createService().install('1', root, '4');
    assert.deepEqual([...state.records().keys()], order); assert.equal(state.commits(), 1);
  });

  test(`${family} late preparation, checksum and stale-root failures leave no partial staging`, async () => {
    for (const failure of ['preparationFailure', 'putFailure', 'storedMetadataFailure', 'storedShaFailure', 'storedSizeFailure', 'invalidArtifact', 'staleRoot'] as const) {
      const state = fixture(family); state.options[failure] = true;
      await assert.rejects(state.createService().install('1', root, '4'));
      assert.equal(state.records().size, 0); assert.equal(state.commits(), 0);
      if (failure !== 'staleRoot') assert.equal(state.events.some((event) => event.startsWith('policy:')), false);
    }
  });

  test(`${family} uncertain commit retries restore the same complete plan without another write`, async () => {
    const state = fixture(family); state.options.commitUnknown = true;
    await assert.rejects(state.createService().install('1', root, '4'), /commit response lost/u);
    const committed = structuredClone(state.records()); assert.equal(committed.size, 2);
    await state.createService().install('1', root, '4');
    assert.deepEqual(state.records(), committed); assert.equal(state.commits(), 1);
  });

  test(`${family} malformed dependency manifests are rejected before any artifact or database work`, async () => {
    const state = fixture(family); state.options.invalidDependency = true;
    await assert.rejects(state.createService().install('1', root, '4'), MarketplaceClientIntegrityError);
    assert.equal(state.events.length, 0); assert.equal(state.requests.some((request) => request.endsWith('/download')), false);
  });

  test(`${family} an untrusted dependency cannot expand its graph or prepare an artifact`, async () => {
    const state = fixture(family, undefined, new Map([
      [root, [{ key: dependency, version: '1.0.0' }]], [dependency, [{ key: 'untrusted-child', version: '1.0.0' }]],
    ]));
    state.options.untrustedDependency = true;
    await assert.rejects(state.createService().install('1', root, '4'), MarketplaceClientIntegrityError);
    assert.equal(state.events.length, 0);
    assert.equal(state.requests.some((request) => request.includes('/by-key/untrusted-child/')), false);
  });

  test(`${family} offline Marketplace failure stages nothing and releases admission for recovery`, async () => {
    const state = fixture(family); state.options.offline = true; const service = state.createService();
    await assert.rejects(service.install('1', root, '4'));
    assert.equal(state.records().size, 0); assert.equal(state.events.length, 0);
    state.options.offline = false;
    assert.equal((await service.install('1', root, '4')).status, 'staged');
    assert.equal(state.commits(), 1);
  });

  test(`${family} duplicate calls coalesce while conflicting and full admission fail before download`, async () => {
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => { releaseGate = resolve; });
    const state = fixture(family, gate); const service = state.createService();
    const first = service.install('1', root, '4');
    const duplicate = service.install('1', root, '4');
    const second = service.install('1', 'another-slug', '4');
    try {
      await assert.rejects(service.install('1', root, '2'), MarketplaceInstallBusyError);
      await assert.rejects(service.install('1', 'third-slug', '4'), MarketplaceInstallBusyError);
      assert.equal(state.requests.length, 0);
    } finally { releaseGate(); }
    const [one, repeated] = await Promise.all([first, duplicate, second]);
    assert.deepEqual(one, repeated);
    assert.equal(state.requests.filter((request) => request === `/api/v1/marketplace/${family}s/${root}/releases/4`).length, 1);
  });
}

test('Plugin dependency removal and stale requested releases fail without changing another owner', async () => {
  const state = fixture('plugin'); state.options.dependencyRetiring = true;
  await assert.rejects(state.createService().install('1', root, '4'), MarketplaceInstallBusyError);
  assert.equal(state.records().size, 0);
  state.options.dependencyRetiring = false; state.options.staleRoot = true;
  await assert.rejects(state.createService().install('1', root, '4'), MarketplaceInstallationConflictError);
  assert.equal(state.records().size, 0); assert.equal(state.commits(), 0);
});

test('shared dependencies resolve and prepare once across a diamond graph', async () => {
  const graph = new Map([
    [root, [{ key: 'left', version: '1.0.0' }, { key: 'right', version: '1.0.0' }]],
    ['left', [{ key: dependency, version: '1.0.0' }]], ['right', [{ key: dependency, version: '1.0.0' }]],
  ]);
  const state = fixture('plugin', undefined, graph);
  await state.createService().install('1', root, '4');
  assert.deepEqual([...state.records().keys()], [dependency, 'left', 'right', root]);
  assert.equal(state.requests.filter((request) => request.includes(`/by-key/${dependency}/`)).length, 1);
  assert.equal(state.events.filter((event) => event === `prepare:${dependency}`).length, 1);
  assert.equal(state.commits(), 1);
});

test('cycles and conflicting exact versions are rejected before preparation or writes', async () => {
  const cycle = fixture('plugin', undefined, new Map([
    [root, [{ key: dependency, version: '1.0.0' }]], [dependency, [{ key: root, version: '1.0.0' }]],
  ]));
  await assert.rejects(cycle.createService().install('1', root, '4'), MarketplaceClientIntegrityError);
  assert.equal(cycle.events.length, 0);
  assert.equal(cycle.requests.filter((request) => request.includes('/by-key/')).length, 1);
  const conflict = fixture('plugin', undefined, new Map([
    [root, [{ key: 'left', version: '1.0.0' }, { key: 'right', version: '1.0.0' }]],
    ['left', [{ key: dependency, version: '1.0.0' }]], ['right', [{ key: dependency, version: '2.0.0' }]],
  ]));
  await assert.rejects(conflict.createService().install('1', root, '4'), MarketplaceClientIntegrityError);
  assert.equal(conflict.events.length, 0);
  assert.equal(conflict.requests.some((request) => request.endsWith('/versions/2.0.0')), false);
});

test('dependency plan capacity rejects the next owner before fetching or retaining another manifest', async () => {
  const graph = new Map<string, { key: string; version: string }[]>();
  for (let index = 0; index < MAX_EXTENSION_RUNTIME_RELEASES; index += 1) {
    graph.set(index === 0 ? root : `plan-item-${index}`, [{ key: `plan-item-${index + 1}`, version: '1.0.0' }]);
  }
  const state = fixture('plugin', undefined, graph);
  await assert.rejects(state.createService().install('1', root, '4'), MarketplaceClientIntegrityError);
  assert.equal(state.events.length, 0);
  assert.equal(state.requests.length, MAX_EXTENSION_RUNTIME_RELEASES);
  assert.equal(state.requests.some((request) => request.includes(`/by-key/plan-item-${MAX_EXTENSION_RUNTIME_RELEASES}/`)), false);
});

test('production client factories preserve live installation admission across registry refresh', async () => {
  const state = globalThis as typeof globalThis & { platformMarketplaceClients?: unknown };
  const previousState = state.platformMarketplaceClients;
  const previousURL = process.env.MARKETPLACE_URL, previousKeys = process.env.MARKETPLACE_TRUSTED_SIGNING_KEYS;
  const previousConcurrency = process.env.EXTENSION_INSTALL_CONCURRENCY;
  const previousFetch = globalThis.fetch;
  const { publicKey } = generateKeyPairSync('ed25519');
  process.env.MARKETPLACE_URL = environment.MARKETPLACE_URL;
  process.env.EXTENSION_INSTALL_CONCURRENCY = '2';
  process.env.MARKETPLACE_TRUSTED_SIGNING_KEYS = JSON.stringify({ fixture: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') });
  delete state.platformMarketplaceClients;
  let releaseGate!: () => void;
  const gate = new Promise<void>((resolve) => { releaseGate = resolve; });
  let fetches = 0;
  globalThis.fetch = async () => { fetches += 1; await gate; throw new Error('Fixture Marketplace unavailable'); };
  const running: Promise<unknown>[] = [];
  try {
    // This unit proves the production factories' shared admission lifetime.
    // Physical storage/DB authority has its own restricted integration gate.
    const artifacts: PluginArtifactStore & ThemeArtifactStore & LanguageArtifactStore = {
      put: async () => assert.fail('provider failure reached physical storage'),
      read: async () => assert.fail('provider failure reached physical storage'),
      remove: async () => assert.fail('provider failure reached physical storage'),
      prepareInstallation: async () => assert.fail('provider failure reached extraction'),
    };
    const factories = [() => createPluginMarketplaceClientService(artifacts),
      () => createThemeMarketplaceClientService(artifacts), () => createLanguageMarketplaceClientService(artifacts)];
    for (const factory of factories.slice(0, 2)) {
      const initial = factory();
      running.push(initial.install('1', 'sample', '1').catch((error: unknown) => error));
      // A refresh uses the factory again while the original request is still
      // unresolved; a conflicting release cannot open another admission lane.
      await assert.rejects(factory().install('1', 'sample', '2'), MarketplaceInstallBusyError);
      assert.equal(factory(), initial);
    }
    await assert.rejects(factories[2]!().install('1', 'sample', '1'), MarketplaceInstallBusyError);
    assert.equal(fetches, 2, 'The third family must not open a new provider lane');
    assert.equal(factories[2]!(), factories[2]!());
  } finally {
    releaseGate(); await Promise.allSettled(running);
    globalThis.fetch = previousFetch;
    if (previousState === undefined) delete state.platformMarketplaceClients; else state.platformMarketplaceClients = previousState;
    if (previousURL === undefined) delete process.env.MARKETPLACE_URL; else process.env.MARKETPLACE_URL = previousURL;
    if (previousConcurrency === undefined) delete process.env.EXTENSION_INSTALL_CONCURRENCY; else process.env.EXTENSION_INSTALL_CONCURRENCY = previousConcurrency;
    if (previousKeys === undefined) delete process.env.MARKETPLACE_TRUSTED_SIGNING_KEYS; else process.env.MARKETPLACE_TRUSTED_SIGNING_KEYS = previousKeys;
  }
});
