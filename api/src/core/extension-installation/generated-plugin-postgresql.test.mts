import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { createMarketplaceReleaseSigner, createMarketplaceReleaseVerifier, FilePluginArtifactStore,
  inspectPluginArchive, type PluginInstallCandidate } from '@platform/marketplace-client';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import { assertTransactionContext } from '../../database/pool.ts';
import type { AdminRequestContext, AdminScope } from '../admin-control/types.ts';
import { AdminPolicyConflictError, AdminPolicyForbiddenError } from '../admin-control/errors.ts';
import { AdminPluginService } from '../plugins/admin-service.ts';
import { PostgreSQLPluginActivationRepository } from '../plugins/activation.ts';
import { PostgreSQLPluginLifecycleLedger } from '../plugins/lifecycle-ledger.ts';
import { PostgreSQLPluginRepository } from '../plugins/repository.ts';
import { reconciledPluginRegistry } from '../plugins/registry.ts';
import { IsolatedPluginSupervisor, isolatedPluginResourceSnapshot } from '../plugins/supervisor.ts';
import type { PluginTransactionRunner } from '../plugins/types.ts';
import { installationResourceConfiguration } from './configuration.ts';
import { InstallationOperations } from './operations.ts';
import { PluginMarketplaceClientService, MarketplaceClientInputError, MarketplaceClientIntegrityError,
  MarketplaceClientUnavailableError, MarketplaceInstallationTimeoutError } from './runtime.ts';

type Release = Omit<PluginInstallCandidate, 'artifact_object_key'> & { marketplace_slug: string; status: 'approved' };
type TransportMode = 'valid' | 'untrusted' | 'malformed' | 'corrupt' | 'truncated' | 'offline' | 'expired';

test('generated signed Plugin installs, invokes, upgrades, restarts and changes revisioned Site activation in PostgreSQL', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for disposable generated Plugin acceptance.',
  timeout: 120_000,
}, async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-generated-plugin-'));
  const resourcesBefore = isolatedPluginResourceSnapshot();
  let database: Awaited<ReturnType<typeof openPostgreSQLTestDatabase>> | undefined;
  let supervisor: IsolatedPluginSupervisor | undefined;
  let failure: unknown;
  try {
    // Dynamic URL keeps the native .mjs tool at its owning runtime boundary.
    const extensionTool: unknown = (await import(new URL('../../../../tools/extension.mjs', import.meta.url).href)).runExtensionTool;
    if (typeof extensionTool !== 'function') throw new Error('The owning extension generator is unavailable.');
    const key = `generated-${randomUUID().replaceAll('-', '').slice(0, 20)}`;
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const keyId = 'generated-acceptance';
    const signer = createMarketplaceReleaseSigner({ MARKETPLACE_SIGNING_KEY_ID: keyId,
      MARKETPLACE_SIGNING_PRIVATE_KEY_BASE64: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') });
    const verifier = createMarketplaceReleaseVerifier({ MARKETPLACE_TRUSTED_SIGNING_KEYS: JSON.stringify({
      [keyId]: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    }) });
    const releases = new Map<string, { release: Release; content: Buffer }>();
    for (const [releaseId, version] of [['1', '1.0.0'], ['2', '1.1.0']] as const) {
      const root = path.join(directory, `source-${version}`);
      await extensionTool(['create', '--family', 'plugin', '--root', root, '--key', key,
        '--name', 'Generated acceptance', '--author', 'Platform Test', '--license', 'MIT', '--version', version]);
      await extensionTool(['pack', '--family', 'plugin', '--root', root]);
      const content = await readFile(path.join(root, 'dist', `${key}-${version}.zip`));
      const manifest = await inspectPluginArchive(content);
      assert.equal(manifest.key, key); assert.equal(manifest.version, version);
      const statement = { authority: 'plugin' as const, extension_key: key, version, manifest,
        artifact_sha256: createHash('sha256').update(content).digest('hex'), artifact_size: content.byteLength };
      const attestation = signer.sign(statement);
      assert.equal(verifier.verify(statement, attestation), true);
      releases.set(releaseId, { content, release: { release_id: releaseId, plugin_id: '1', plugin_key: key,
        marketplace_slug: key, status: 'approved', version, manifest, artifact_sha256: statement.artifact_sha256,
        artifact_size: statement.artifact_size, ...attestation } });
    }
    database = await openPostgreSQLTestDatabase();
    const fixture = database;
    // Every transaction is on the disposable connection, never the global pool.
    const runTransaction: PluginTransactionRunner = async (context, operation) => {
      assertTransactionContext(context);
      const active = () => { context.assertActive?.(); context.signal?.throwIfAborted(); };
      active();
      await fixture.runtime.query('BEGIN');
      try {
        await fixture.runtime.query('SET LOCAL ROLE app_runtime');
        await fixture.runtime.query(`SELECT set_config('app.network_id',$1,true), set_config('app.site_id',$2,true),
          set_config('app.user_id',$3,true), set_config('app.is_platform_admin',$4,true),
          set_config('app.is_network_admin',$5,true), set_config('app.is_site_admin',$6,true)`,
        [context.networkId ?? '', context.siteId ?? '', context.userId ?? '', String(context.platformAdmin ?? false),
          String(context.networkAdmin ?? false), String(context.siteAdmin ?? false)]);
        active();
        const result = await operation(fixture.runtime as unknown as PoolClient);
        active(); await fixture.runtime.query('COMMIT');
        return result;
      } catch (error) { await fixture.runtime.query('ROLLBACK'); throw error; }
    };
    const identities = await runTransaction({ platformAdmin: true }, async (client) => {
      const userId = (await client.query<{ id: string }>(`INSERT INTO users(email,display_name,is_platform_admin)
        VALUES($1,'Generated Plugin owner',true) RETURNING id::TEXT`, [`${key}@example.invalid`])).rows[0]!.id;
      const networkId = (await client.query<{ id: string }>("INSERT INTO networks(name) VALUES('Generated Plugin fixture') RETURNING id::TEXT")).rows[0]!.id;
      const sites = await client.query<{ id: string }>(`INSERT INTO sites(network_id,name,url,is_primary,status)
        VALUES($1,'Generated Site',$2,true,'public'),($1,'Sibling Site',$3,false,'public') RETURNING id::TEXT`,
      [networkId, `https://${key}.example.invalid`, `https://sibling-${key}.example.invalid`]);
      return { userId, networkId, siteId: sites.rows[0]!.id, siblingSiteId: sites.rows[1]!.id };
    });
    const { userId, networkId, siteId, siblingSiteId } = identities;
    const scope: AdminScope = { scopeType: 'site', networkId, siteId };
    const context: AdminRequestContext = { actor: { userId, platformAdmin: true, networkId }, tenant: {
      network_id: networkId, network_name: 'Generated fixture', site_id: siteId, site_name: 'Generated Site',
      site_icon_url: null, url: `https://${key}.example.invalid`, origin: `https://${key}.example.invalid`,
      path_prefix: '/', scope: 'site', status: 'public',
    } };
    const artifactRoot = path.join(directory, 'artifacts'); await mkdir(artifactRoot);
    const artifacts = new FilePluginArtifactStore(artifactRoot);
    const configuration = installationResourceConfiguration({});
    let clock = 0;
    const operations = new InstallationOperations(configuration, { now: () => clock,
      onUnresponsive: () => assert.fail('The cooperative fixture must settle without global fail-stop.') });
    let mode: TransportMode = 'valid'; let downloads = 0;
    const fetchImplementation: typeof fetch = async (input, init) => {
      init?.signal?.throwIfAborted();
      const target = new URL(String(input));
      assert.equal(target.origin, 'https://marketplace.example.invalid');
      const match = new RegExp(`^/api/v1/marketplace/plugins/${key}/releases/([12])(/download)?$`, 'u').exec(target.pathname);
      assert.ok(match, 'Only fixture-owned approved release/download requests are supported.');
      const { release, content } = releases.get(match[1]!)!;
      if (mode === 'offline') return new Response(null, { status: 503 });
      if (match[2]) {
        downloads++;
        const bytes = mode === 'truncated' ? content.subarray(0, content.length - 1) : Buffer.from(content);
        if (mode === 'corrupt') bytes[bytes.length - 1] = bytes[bytes.length - 1]! ^ 1;
        return new Response(new Uint8Array(bytes), { headers: { 'content-length': String(bytes.length), 'content-type': 'application/zip' } });
      }
      if (mode === 'expired') clock += configuration.timeoutMs;
      return Response.json(mode === 'untrusted' ? { ...release, attestation_key_id: 'unknown-signer' }
        : mode === 'malformed' ? { ...release, artifact_size: -1 } : release);
    };
    const service = new PluginMarketplaceClientService({ MARKETPLACE_URL: 'https://marketplace.example.invalid' },
      artifacts, fetchImplementation, runTransaction, verifier, operations);
    const installed = () => runTransaction({ platformAdmin: true }, async (client) => (await client.query<{
      version: string; state: string; marketplace_release_id: string; artifact_sha256: string;
    }>('SELECT version,state,marketplace_release_id::TEXT,artifact_sha256 FROM plugin_installation_releases WHERE plugin_key=$1 ORDER BY version', [key])).rows);
    await assert.rejects(service.install(userId, '../foreign', '1'), MarketplaceClientInputError);
    for (const rejected of ['untrusted', 'malformed'] as const) {
      mode = rejected;
      await assert.rejects(service.install(userId, key, '1'), MarketplaceClientIntegrityError);
      assert.equal(downloads, 0); assert.deepEqual(await installed(), []);
      assert.equal(operations.snapshot().active, 0);
    }
    mode = 'valid';
    assert.deepEqual(await service.install(userId, key, '1'), { plugin_key: key, version: '1.0.0', status: 'staged', activation_pending: true });
    await service.install(userId, key, '1'); // PostgreSQL replay, not a JS receipt.
    assert.equal((await installed()).length, 1);
    supervisor = new IsolatedPluginSupervisor({ runTransaction });
    const lifecycleLedger = new PostgreSQLPluginLifecycleLedger(runTransaction);
    let registry = await reconciledPluginRegistry({ artifacts, runTransaction, supervisor, lifecycleLedger });
    const manifestFor = () => { const manifest = registry.manifests().find((candidate) => candidate.key === key); assert.ok(manifest); return manifest; };
    assert.equal(manifestFor().version, '1.0.0');
    assert.equal(registry.contracts().has(`${key}.health`, 1), true);
    const call = () => registry.contracts().invoke(key, `${key}.health`, 1, {}, { networkId, siteId });
    assert.deepEqual(await call(), { ok: true });
    await assert.rejects(registry.contracts().invoke(key, `${key}.health`, 1, {}, { signal: AbortSignal.abort() }), { name: 'AbortError' });
    assert.deepEqual(await call(), { ok: true });
    let admin = new AdminPluginService(registry, new PostgreSQLPluginRepository(runTransaction));
    let activation = new PostgreSQLPluginActivationRepository(registry.manifests(), runTransaction);
    let state = await admin.get(context, scope, key);
    assert.equal(state.effective_state, 'disabled');
    assert.equal(await activation.enabled(scope, manifestFor()), false);
    const staleRevision = state.revision;
    state = await admin.updateState(context, scope, key, { scope: { scope_type: 'site' }, desired_state: 'enabled', revision: state.revision });
    assert.equal(state.effective_state, 'enabled'); assert.equal(await activation.enabled(scope, manifestFor()), true);
    assert.equal(await activation.enabled({ ...scope, siteId: siblingSiteId }, manifestFor()), false);
    await assert.rejects(admin.updateState(context, scope, key, { scope: { scope_type: 'site' }, desired_state: 'disabled', revision: staleRevision }), AdminPolicyConflictError);
    await assert.rejects(admin.updateState({ ...context, actor: { userId, networkId } }, scope, key,
      { scope: { scope_type: 'site' }, desired_state: 'disabled', revision: state.revision }), AdminPolicyForbiddenError);
    for (const rejected of ['corrupt', 'truncated', 'offline', 'expired'] as const) {
      mode = rejected;
      await assert.rejects(service.install(userId, key, '2'), rejected === 'offline' ? MarketplaceClientUnavailableError
        : rejected === 'expired' ? MarketplaceInstallationTimeoutError : MarketplaceClientIntegrityError);
      clock = 0;
      assert.deepEqual((await installed()).map(({ version, state }) => ({ version, state })), [{ version: '1.0.0', state: 'active' }]);
      assert.equal(operations.snapshot().active, 0); assert.deepEqual(await call(), { ok: true });
      assert.equal(await activation.enabled(scope, manifestFor()), true);
    }
    mode = 'valid';
    await service.install(userId, key, '2');
    registry = await reconciledPluginRegistry({ artifacts, runTransaction, supervisor, lifecycleLedger });
    assert.equal(manifestFor().version, '1.1.0'); assert.deepEqual(await call(), { ok: true });
    assert.deepEqual((await installed()).map(({ version, state }) => ({ version, state })),
      [{ version: '1.0.0', state: 'retired' }, { version: '1.1.0', state: 'active' }]);
    assert.equal((await installed()).find(({ state }) => state === 'active')!.artifact_sha256, releases.get('2')!.release.artifact_sha256);
    // A fresh supervisor/registry reloads the persisted active release and Site state.
    await supervisor.close(); supervisor = new IsolatedPluginSupervisor({ runTransaction });
    registry = await reconciledPluginRegistry({ artifacts, runTransaction, supervisor, lifecycleLedger });
    admin = new AdminPluginService(registry, new PostgreSQLPluginRepository(runTransaction));
    activation = new PostgreSQLPluginActivationRepository(registry.manifests(), runTransaction);
    assert.equal(manifestFor().version, '1.1.0'); assert.deepEqual(await call(), { ok: true });
    state = await admin.get(context, scope, key); assert.equal(state.effective_state, 'enabled');
    state = await admin.updateState(context, scope, key, { scope: { scope_type: 'site' }, desired_state: 'disabled', revision: state.revision });
    assert.equal(state.exact_state, 'disabled'); assert.equal(state.effective_state, 'disabled');
    assert.equal(await activation.enabled(scope, manifestFor()), false);
    assert.equal((await new AdminPluginService(registry, new PostgreSQLPluginRepository(runTransaction)).get(context, scope, key)).effective_state, 'disabled');
    // Global contracts stay global: disabling a Site does not uninstall its release.
    assert.equal((await installed()).find(({ state }) => state === 'active')!.version, '1.1.0');
    assert.equal(operations.snapshot().active, 0);
  } catch (error) { failure = error; }
  const cleanupFailures: unknown[] = [];
  for (const cleanup of [async () => { await supervisor?.close(); assert.deepEqual(isolatedPluginResourceSnapshot(), resourcesBefore); },
    async () => database?.close(), async () => {
      const actual = await realpath(directory); const parent = await realpath(tmpdir());
      if (path.dirname(actual) !== parent || !path.basename(actual).startsWith('platform-generated-plugin-')) throw new Error('Fixture cleanup escaped its owned temporary directory.');
      await rm(actual, { recursive: true, force: true });
    }]) {
    try { await cleanup(); } catch (error) { cleanupFailures.push(error); }
  }
  if (cleanupFailures.length) throw new AggregateError([...(failure ? [failure] : []), ...cleanupFailures], 'Generated Plugin fixture failed or did not dispose.');
  if (failure) throw failure;
});
