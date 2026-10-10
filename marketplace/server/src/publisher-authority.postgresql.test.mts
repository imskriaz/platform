import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { request as httpRequest } from 'node:http';
import type { Client } from 'pg';
import type { LanguageManifest, PluginManifest, ThemeManifest } from '@platform/marketplace-client';
import { openPostgreSQLTestDatabase } from '../../../api/src/database/postgresql-test-database.mts';
import { applyMigrations, requiredMigrationVersions } from '../../../tools/postgres-migrations.mjs';
import { createMarketDatabase } from './database.ts';
import { createMarketplaceServer } from './server.ts';
import { MarketplaceConflictError, MarketplaceNotFoundError } from './errors.ts';
import { PostgreSQLLanguageMarketplaceRepository, PostgreSQLPluginMarketplaceRepository, PostgreSQLThemeMarketplaceRepository } from './repository.ts';
import type { MarketplaceActor, MarketplaceTransactionContext, MarketplaceTransactionRunner } from './types.ts';

const executeFile = promisify(execFile);
const migrations = fileURLToPath(new URL('../db/migrations', import.meta.url));
const migrationOptions = { historyTable: 'marketplace_schema_migrations', lockName: 'platform.marketplace.schema-migrations' };
const databaseGate = { skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for owned disposable publisher acceptance.', timeout: 180_000 };
type Fixture = Awaited<ReturnType<typeof openPostgreSQLTestDatabase>>;

async function ownedDirectory() { return mkdtemp(path.join(tmpdir(), 'platform-publisher-acceptance-')); }
async function removeOwnedDirectory(directory: string) {
  const relative = path.relative(path.resolve(tmpdir()), path.resolve(directory));
  assert.match(relative, /^platform-publisher-acceptance-[^\\/]+$/u);
  await rm(directory, { recursive: true, force: true });
}
async function ownerChange<T>(owner: Client, operation: () => Promise<T>): Promise<T> {
  await owner.query('BEGIN');
  try { const value = await operation(); await owner.query('COMMIT'); return value; }
  catch (error) { try { await owner.query('ROLLBACK'); } catch (rollback) { throw new AggregateError([error, rollback], 'Owned fixture transaction failed.'); } throw error; }
}
async function seed(fixture: Fixture) {
  return ownerChange(fixture.owner, async () => {
    // Core's deferred definition invariant requires one active Platform
    // default before Network-specific types can commit; Networks inherit it.
    await fixture.owner.query(`INSERT INTO member_types(scope_type,member_type_key,singular_name,plural_name,description,status,is_default,directory_visibility,sort_order)
      VALUES('platform','publisher-default','Member','Members','','active',true,'hidden',0)`);
    const ids: string[] = [];
    for (const [name, admin] of [['Publisher', false], ['Other publisher', false], ['Ineligible', false], ['Reviewer', true], ['Fixture recovery reviewer', true]] as const) {
      ids.push((await fixture.owner.query<{ id: string }>('INSERT INTO users(email,display_name,is_platform_admin) VALUES($1,$2,$3) RETURNING id::TEXT',
        [`${randomUUID()}@example.invalid`, name, admin])).rows[0]!.id);
    }
    const tenants: { network_id: string; site_id: string }[] = [];
    for (const name of ['primary', 'foreign']) {
      const network = (await fixture.owner.query<{ id: string }>('INSERT INTO networks(name) VALUES($1) RETURNING id::TEXT', [`Publisher ${name}`])).rows[0]!.id;
      const site = (await fixture.owner.query<{ id: string }>("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,$2,$3,true,'public') RETURNING id::TEXT",
        [network, name, `https://${randomUUID()}.example.invalid`])).rows[0]!.id;
      tenants.push({ network_id: network, site_id: site });
      await fixture.owner.query(`INSERT INTO member_types(scope_type,network_id,member_type_key,singular_name,plural_name,description,status,directory_visibility,sort_order)
        VALUES('network',$1,'developer','Developer','Developers','','active','hidden',0)`, [network]);
    }
    for (const [index, tenant] of [[0, tenants[0]!], [1, tenants[0]!], [2, tenants[0]!], [1, tenants[1]!]] as const) {
      await fixture.owner.query(`INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at,member_type_key)
        VALUES($1,$2,$3,'member','active',NOW(),$4)`, [tenant.network_id, ids[index], `publisher-${index}`, index === 2 ? null : 'developer']);
    }
    const actor = (index = 0, tenant = tenants[0]!): MarketplaceActor => ({ user_id: ids[index]!, ...tenant, platform_admin: index >= 3, network_admin: false });
    return { ids, tenants, actor };
  });
}
const context = (actor: MarketplaceActor): MarketplaceTransactionContext => ({ networkId: actor.network_id, siteId: actor.site_id, userId: actor.user_id, platformAdmin: actor.platform_admin, networkAdmin: actor.network_admin });
const entry = (key: string) => ({ slug: key, name: key, summary: 'Owned publisher fixture', description: '' });
const artifact = (identity: string) => {
  const hash = createHash('sha256').update(identity).digest('hex');
  return { object_key: `${hash.slice(0, 2)}/${hash.slice(2)}`, sha256: hash, size: 100, created: true };
};
const attestation = { attestation_key_id: 'fixture-key', attestation_signature: 'a'.repeat(86) };
function manifests(key: string, version = '1.0.0') {
  const base = { key, version, name: key, summary: 'Owned fixture', author: 'Publisher', hostApi: 1, allowedScopes: ['platform', 'network', 'site'] as const, dependencies: [] };
  return {
    plugin: { ...base, serverEntry: 'server.mjs' } satisfies PluginManifest,
    theme: { ...base, slotApiVersion: 4, styleEntry: 'style.css', themeConfigEntry: 'theme.json', templatesDirectory: 'templates' } satisfies ThemeManifest,
    language: { ...base, locale: 'bn', flagEmoji: '🇧🇩', pathSegment: 'bn', catalogs: [] } satisfies LanguageManifest,
  };
}
function runtimeURL(fixture: Fixture) {
  const url = new URL(fixture.runtimeConnectionString);
  // The configured login may be a deployment owner. Every actual runtime
  // connection is forced to the real non-superuser/no-BYPASSRLS role.
  url.searchParams.set('options', '-c role=app_runtime');
  return url.toString();
}
async function deploy(fixture: Fixture) {
  const owner = new URL(process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL!);
  owner.pathname = new URL(fixture.runtimeConnectionString).pathname;
  const environment: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: runtimeURL(fixture), MIGRATION_DATABASE_URL: owner.toString() };
  delete environment.NODE_TEST_CONTEXT;
  const child = await executeFile(process.execPath, [fileURLToPath(new URL('../scripts/migrate.mjs', import.meta.url))], {
    env: environment,
    timeout: 90_000, maxBuffer: 64 * 1024, windowsHide: true,
  });
  assert.equal(child.stderr, '');
}
async function reservePort() {
  const server = createServer();
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return address.port;
}
function denial(error: unknown) { return !!error && typeof error === 'object' && 'code' in error && (error.code === '42501' || error.code === '23514'); }

// Node's bundled fetch deliberately removes Host overrides. The publisher's
// public HTTPS authority remains strict while this owned listener uses HTTP.
function httpResponse(url: string, options: { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number } = {}): Promise<Response> {
  return new Promise((resolve, reject) => {
    const outgoing = httpRequest(url, { agent: false, method: options.method ?? 'GET', headers: options.headers,
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000) }, incoming => {
      const chunks: Buffer[] = []; let bytes = 0;
      incoming.once('error', reject);
      incoming.once('aborted', () => reject(new Error('Publisher fixture response was interrupted.')));
      incoming.on('data', (chunk: Buffer) => {
        bytes += chunk.length;
        if (bytes > 64 * 1024) { outgoing.destroy(new Error('Publisher fixture response exceeded its byte limit.')); incoming.destroy(); }
        else chunks.push(chunk);
      });
      incoming.once('end', () => {
        try {
          const status = incoming.statusCode!;
          const body = status === 204 || status === 205 || status === 304 ? null : Buffer.concat(chunks);
          resolve(new Response(body, { status, headers: { 'content-type': String(incoming.headers['content-type'] ?? 'application/json') } }));
        } catch { reject(new Error('Publisher fixture response was invalid.')); }
      });
    });
    outgoing.once('error', reject);
    outgoing.end(options.body);
  });
}

async function bounded<T>(operation: Promise<T>, milliseconds: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Owned publisher process exceeded its deadline.')), milliseconds);
    })]);
  } finally { if (timer) clearTimeout(timer); }
}
async function cliRoundTrip(environment: NodeJS.ProcessEnv, verify: () => Promise<void>) {
  // IPC dispatch tests the real CLI's registered process handlers. Windows
  // child.kill force-terminates; it is used only for owned failure cleanup.
  const bridge = `process.on('message', (message) => {
    if (message && ['SIGINT','SIGTERM'].includes(message.signal)) process.emit(message.signal);
    if (message?.last && process.connected) process.disconnect();
  });`;
  const childEnvironment = { ...process.env, ...environment };
  delete childEnvironment.NODE_TEST_CONTEXT;
  const child = spawn(process.execPath, ['--import', `data:text/javascript,${encodeURIComponent(bridge)}`, fileURLToPath(new URL('./server.ts', import.meta.url))], {
    env: childEnvironment, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  assert.ok(child.stdout && child.stderr);
  let captured = 0; let overflow = false; let stderr = '';
  child.stdout.on('data', (data: Buffer) => { captured += data.length; if (captured > 64 * 1024) overflow = true; });
  child.stderr.on('data', (data: Buffer) => { const available = Math.max(0, 64 * 1024 - captured); stderr += data.subarray(0, available).toString(); captured += data.length; if (captured > 64 * 1024) overflow = true; });
  let childFailure: Error | undefined;
  const ended = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
    child.once('error', error => { childFailure = error; reject(error); });
    child.once('close', (code, signal) => resolve({ code, signal }));
  });
  ended.catch(() => undefined);
  const failures: unknown[] = [];
  try {
    const deadline = Date.now() + 15_000;
    let ready = false;
    while (Date.now() < deadline) {
      if (childFailure) throw childFailure;
      if (child.exitCode !== null || child.signalCode !== null || overflow) throw new Error('Owned publisher exited or exceeded output bounds before readiness.');
      try {
        const response = await httpResponse(`http://127.0.0.1:${environment.MARKETPLACE_PORT}/health`, { headers: { host: 'market.example.invalid' }, timeoutMs: 500 });
        const body: unknown = await response.json();
        if (response.status === 200 && body && typeof body === 'object' && 'status' in body && body.status === 'ok') { ready = true; break; }
      } catch { /* Listener startup is bounded by the owning readiness deadline. */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(ready, true, 'Actual publisher CLI must become ready.');
    await verify();
    for (const [index, signal] of ['SIGINT', 'SIGTERM', 'SIGINT'].entries()) {
      await bounded(new Promise<void>((resolve, reject) => child.send({ signal, last: index === 2 }, error => error ? reject(error) : resolve())), 5_000);
    }
    assert.deepEqual(await bounded(ended, 15_000), { code: 0, signal: null });
    assert.equal(overflow, false);
    let records: unknown[];
    try { records = stderr.trim().split(/\r?\n/u).map(line => JSON.parse(line) as unknown); }
    catch { throw new Error('Publisher CLI diagnostics must be fixed JSON records.'); }
    assert.equal(records.length, 1);
    assert.equal(records.every(record => record !== null && typeof record === 'object' && !Array.isArray(record)
      && Object.keys(record).sort().join(',') === 'event,level,service' && 'event' in record && record.event === 'runtime_started'
      && 'level' in record && record.level === 'info' && 'service' in record && record.service === 'platform-marketplace'), true, 'Publisher CLI diagnostic fields must remain safe and fixed.');
  } catch (error) { failures.push(error); }
  finally {
    if (child.exitCode === null && child.signalCode === null) {
      try { child.kill(); await bounded(ended, 10_000); } catch (error) { failures.push(error); }
    }
  }
  if (failures.length) throw new AggregateError(failures, 'Owned publisher CLI acceptance or cleanup failed.');
}

test('publisher schema cutover preserves entries and refuses unreviewed or ambiguous metadata', databaseGate, async (t) => {
  const fixture = await openPostgreSQLTestDatabase();
  let directory: string | undefined;
  const failures: unknown[] = [];
  try {
    directory = await ownedDirectory();
    for (const name of ['00009_plugin_theme_marketplace.sql', '00010_signed_release_attestations.sql', '00011_marketplace_directory_indexes.sql']) {
      await copyFile(path.join(migrations, name), path.join(directory, name));
    }
    await applyMigrations(fixture.owner, [directory], migrationOptions);
    const setup = await seed(fixture);
    const owner = setup.ids[0]!;
    const plugin = (await fixture.owner.query<{ id: string }>(`INSERT INTO plugin_marketplace_entries(plugin_key,slug,owner_user_id,name,summary,locale,flag_emoji)
      VALUES('legacy-plugin','legacy-plugin',$1,'Legacy Plugin','Preserve this entry','en','🇬🇧') RETURNING id::TEXT`, [owner])).rows[0]!.id;
    const language = (await fixture.owner.query<{ id: string }>(`INSERT INTO language_marketplace_entries(language_key,slug,owner_user_id,name,summary)
      VALUES('legacy-language','legacy-language',$1,'Legacy Language','Preserve this entry') RETURNING id::TEXT`, [owner])).rows[0]!.id;
    await t.test('misplaced Plugin metadata aborts the complete migration without deletion', async () => {
      await assert.rejects(applyMigrations(fixture.owner, [migrations], migrationOptions), /export and review misplaced Plugin/u);
      assert.deepEqual((await fixture.owner.query('SELECT locale,flag_emoji FROM plugin_marketplace_entries WHERE id=$1', [plugin])).rows, [{ locale: 'en', flag_emoji: '🇬🇧' }]);
      assert.equal((await fixture.owner.query('SELECT count(*)::INTEGER AS n FROM marketplace_schema_migrations')).rows[0].n, 3);
    });
    // This explicit operator repair is restricted to this disposable fixture.
    // It models reviewed removal of obsolete metadata, preserving every entry.
    await ownerChange(fixture.owner, async () => {
      await fixture.owner.query('ALTER TABLE plugin_marketplace_entries ALTER COLUMN locale DROP NOT NULL, ALTER COLUMN flag_emoji DROP NOT NULL');
      await fixture.owner.query('UPDATE plugin_marketplace_entries SET locale=NULL,flag_emoji=NULL WHERE id=$1', [plugin]);
    });
    await t.test('Language missing evidence rolls back the cutover', async () => {
      await assert.rejects(applyMigrations(fixture.owner, [migrations], migrationOptions), /Language metadata recovery required/u);
      assert.equal((await fixture.owner.query("SELECT count(*)::INTEGER AS n FROM information_schema.columns WHERE table_name='plugin_marketplace_entries' AND column_name='locale'")).rows[0].n, 1);
    });
    for (const [version, locale] of [['1.0.0', 'bn'], ['2.0.0', 'en']] as const) {
      const stored = artifact(version);
      await fixture.owner.query(`INSERT INTO language_marketplace_releases(language_marketplace_entry_id,version,artifact_object_key,artifact_sha256,artifact_size,manifest,host_api,submitted_by_user_id,status,reviewed_by_user_id,reviewed_at,attestation_key_id,attestation_signature)
        VALUES($1,$2,$3,$4,100,$5,1,$6,'approved',$7,NOW(),$8,$9)`,
      [language, version, stored.object_key, stored.sha256, JSON.stringify({ ...manifests('legacy-language', version).language, locale }), owner, setup.ids[3], attestation.attestation_key_id, attestation.attestation_signature]);
    }
    await t.test('conflicting approved metadata requires operator recovery', async () => {
      await assert.rejects(applyMigrations(fixture.owner, [migrations], migrationOptions), /Language metadata recovery required/u);
      assert.equal((await fixture.owner.query('SELECT count(*)::INTEGER AS n FROM language_marketplace_releases')).rows[0].n, 2);
    });
    await fixture.owner.query(`UPDATE language_marketplace_releases SET manifest=jsonb_set(manifest,'{locale}','"bn"') WHERE version='2.0.0'`);
    const reserved = (await fixture.owner.query<{ id: string }>("INSERT INTO theme_marketplace_entries(theme_key,slug,owner_user_id,name,summary) VALUES('legacy-theme','submissions',$1,'Legacy Theme','Preserve this entry') RETURNING id::TEXT", [owner])).rows[0]!.id;
    await t.test('reserved route identities require reviewed repair without aliases or automatic renames', async () => {
      await assert.rejects(applyMigrations(fixture.owner, [migrations], migrationOptions), /route identity recovery required/u);
      assert.equal((await fixture.owner.query('SELECT slug FROM theme_marketplace_entries WHERE id=$1', [reserved])).rows[0].slug, 'submissions');
      await fixture.owner.query("UPDATE theme_marketplace_entries SET slug='legacy-theme' WHERE id=$1", [reserved]);
    });
    await applyMigrations(fixture.owner, [migrations], migrationOptions);
    await deploy(fixture);
    assert.equal((await fixture.owner.query('SELECT name FROM plugin_marketplace_entries WHERE id=$1', [plugin])).rows[0].name, 'Legacy Plugin');
    assert.deepEqual((await fixture.owner.query('SELECT locale,flag_emoji FROM language_marketplace_entries WHERE id=$1', [language])).rows, [{ locale: 'bn', flag_emoji: '🇧🇩' }]);
    assert.equal((await fixture.owner.query("SELECT count(*)::INTEGER AS n FROM information_schema.columns WHERE table_name='plugin_marketplace_entries' AND column_name IN ('locale','flag_emoji')")).rows[0].n, 0);
  } catch (error) { failures.push(error); }
  finally {
    try { await fixture.close(); } catch (error) { failures.push(error); }
    try { if (directory) await removeOwnedDirectory(directory); } catch (error) { failures.push(error); }
  }
  if (failures.length) throw new AggregateError(failures, 'Owned metadata acceptance or cleanup failed.');
});

test('publishers use current trusted eligibility, forced RLS, bounded transactions and actual HTTP reload', databaseGate, async (t) => {
  const fixture = await openPostgreSQLTestDatabase();
  let storage: string | undefined;
  const failures: unknown[] = [];
  const database = createMarketDatabase({ DATABASE_URL: runtimeURL(fixture), MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY: 'developer' });
  const pool = database.pool();
  let poolFailure: Error | undefined;
  const onPoolError = (error: Error) => { poolFailure ??= error; };
  pool.on('error', onPoolError);
  let currentDatabase = database;
  const run: MarketplaceTransactionRunner = (scope, operation) => currentDatabase.transaction(scope, operation);
  let publisher: Awaited<ReturnType<typeof createMarketplaceServer>> | undefined;
  try {
    storage = await ownedDirectory();
    await deploy(fixture); await deploy(fixture);
    const coreInventory = await requiredMigrationVersions([fileURLToPath(new URL('../../../api/db/migrations', import.meta.url))]);
    const marketplaceInventory = await requiredMigrationVersions([migrations]);
    assert.deepEqual((await fixture.owner.query<{ version: string }>('SELECT version::TEXT AS version FROM schema_migrations ORDER BY schema_migrations.version')).rows.map(row => row.version), coreInventory);
    assert.deepEqual((await fixture.owner.query<{ version: string }>('SELECT version::TEXT AS version FROM marketplace_schema_migrations ORDER BY marketplace_schema_migrations.version')).rows.map(row => row.version), marketplaceInventory);
    const setup = await seed(fixture); const actor = setup.actor(); const scope = context(actor);
    const reviewedFixtureChange = (operation: () => Promise<unknown>, reviewerIndex = 3) => ownerChange(fixture.owner, async () => {
      const reviewer = setup.actor(reviewerIndex);
      await fixture.owner.query(`SELECT set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),set_config('app.user_id',$3,true),
        set_config('app.is_platform_admin','true',true),set_config('app.marketplace_submitter_member_type_key','developer',true)`, [reviewer.network_id, reviewer.site_id, reviewer.user_id]);
      return operation();
    });
    const plugin = new PostgreSQLPluginMarketplaceRepository(run);
    const theme = new PostgreSQLThemeMarketplaceRepository(run);
    const language = new PostgreSQLLanguageMarketplaceRepository(run);
    const ids = new Map<string, { entry: string; release: string }>();
    await t.test('all three families create drafts and attestation-shaped submissions; private state survives reload', async () => {
      await run(scope, async client => {
        const role = (await client.query<{ rolsuper: boolean; rolbypassrls: boolean }>('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0]!;
        assert.deepEqual(role, { rolsuper: false, rolbypassrls: false });
        const tables = await client.query<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>("SELECT relrowsecurity,relforcerowsecurity FROM pg_class WHERE relname IN ('plugin_marketplace_entries','plugin_marketplace_releases','plugin_marketplace_release_dependencies','theme_marketplace_entries','theme_marketplace_releases','theme_marketplace_release_dependencies','language_marketplace_entries','language_marketplace_releases','language_marketplace_release_dependencies')");
        assert.equal(tables.rows.length, 9); assert.ok(tables.rows.every(row => row.relrowsecurity && row.relforcerowsecurity));
      });
      const pluginEntry = await plugin.create(actor, { ...entry('owned-plugin'), plugin_key: 'owned-plugin' }, scope);
      const themeEntry = await theme.create(actor, { ...entry('owned-theme'), theme_key: 'owned-theme' }, scope);
      const languageEntry = await language.create(actor, { ...entry('owned-language'), language_key: 'owned-language', locale: 'bn', flag_emoji: '🇧🇩' }, scope);
      const pluginRelease = await plugin.create_release(actor, 'owned-plugin', manifests('owned-plugin').plugin, artifact('plugin-v1'), attestation, scope);
      const themeRelease = await theme.create_release(actor, 'owned-theme', manifests('owned-theme').theme, artifact('theme-v1'), attestation, scope);
      const languageRelease = await language.create_release(actor, 'owned-language', manifests('owned-language').language, artifact('language-v1'), attestation, scope);
      ids.set('plugin', { entry: pluginEntry.id, release: pluginRelease.id }); ids.set('theme', { entry: themeEntry.id, release: themeRelease.id }); ids.set('language', { entry: languageEntry.id, release: languageRelease.id });
      for (const repository of [plugin, theme, language]) {
        const result = await repository.admin_list({ limit: 20, offset: 0 }, scope);
        assert.equal(result.page.total, 1); assert.equal(result.items.length, 1);
        assert.equal(result.items[0]!.status, 'pending_review'); assert.equal(result.items[0]!.owner_name, 'Publisher');
        assert.equal((await repository.admin_list({ limit: 20, offset: 0 }, context(setup.actor(1)))).items.length, 0);
        assert.equal((await repository.public_list({ limit: 20, offset: 0 })).page.total, 0);
      }
    });
    await t.test('unauthenticated, ineligible, mismatched Site and foreign owner writes fail closed', async () => {
      for (const denied of [{}, context(setup.actor(2)), { ...scope, siteId: setup.tenants[1]!.site_id }, { ...scope, networkId: setup.tenants[1]!.network_id }]) {
        await assert.rejects(language.create(actor, { ...entry('denied-language'), language_key: 'denied-language', locale: 'bn', flag_emoji: '🇧🇩' }, denied), denial);
      }
      await assert.rejects(language.release_target(setup.actor(1), 'owned-language', context(setup.actor(1))), MarketplaceNotFoundError);
      await assert.rejects(run(context(setup.actor(1)), client => client.query("INSERT INTO language_marketplace_entries(language_key,slug,owner_user_id,name,summary,locale,flag_emoji) VALUES('foreign-write','foreign-write',$1,'Foreign','Denied','bn','🇧🇩')", [actor.user_id])), denial);
      const hidden = await run({}, client => client.query('SELECT marketplace_publisher_name($1::BIGINT) AS label', [actor.user_id]));
      assert.equal(hidden.rows[0]!.label, null);
      for (const slug of ['submissions', 'submission-access']) {
        await assert.rejects(language.create(actor, { ...entry('reserved-language'), slug, language_key: 'reserved-language', locale: 'bn', flag_emoji: '🇧🇩' }, scope), denial);
      }
      await run(scope, async client => {
        await client.query("SELECT set_config('app.marketplace_submitter_member_type_key','',true)");
        assert.equal((await client.query<{ allowed: boolean }>('SELECT marketplace_current_authority(TRUE) AS allowed')).rows[0]!.allowed, false);
      });
    });
    await t.test('configured eligibility key follows its current Core definition, without a developer exception', async () => {
      await fixture.owner.query(`INSERT INTO member_types(scope_type,network_id,member_type_key,singular_name,plural_name,description,status,directory_visibility,sort_order)
        VALUES('network',$1,'publisher.custom','Publisher','Publishers','','active','hidden',0)`, [actor.network_id]);
      const alternate = createMarketDatabase({ DATABASE_URL: runtimeURL(fixture), MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY: 'publisher.custom' });
      currentDatabase = alternate;
      const alternateFailures: unknown[] = [];
      try {
        await assert.rejects(theme.create(actor, { ...entry('custom-publisher'), theme_key: 'custom-publisher' }, scope), denial);
        await fixture.owner.query("UPDATE user_data SET member_type_key='publisher.custom' WHERE network_id=$1 AND user_id=$2", [actor.network_id, actor.user_id]);
        assert.equal((await theme.create(actor, { ...entry('custom-publisher'), theme_key: 'custom-publisher' }, scope)).status, 'draft');
      } catch (error) { alternateFailures.push(error); }
      finally {
        currentDatabase = database;
        try { await fixture.owner.query("UPDATE user_data SET member_type_key='developer' WHERE network_id=$1 AND user_id=$2", [actor.network_id, actor.user_id]); } catch (error) { alternateFailures.push(error); }
        try { await alternate.close(); } catch (error) { alternateFailures.push(error); }
      }
      if (alternateFailures.length) throw new AggregateError(alternateFailures, 'Configured publisher acceptance or cleanup failed.');
    });
    await t.test('owners cannot review, escalate, transfer, rename or submit suspended entries', async () => {
      for (const kind of ['plugin', 'theme', 'language']) {
        const saved = ids.get(kind)!;
        for (const change of ["status='published'", `owner_user_id=${setup.ids[1]}`, "name='Forged name'"]) {
          await assert.rejects(run(scope, client => client.query(`UPDATE ${kind}_marketplace_entries SET ${change} WHERE id=$1`, [saved.entry])), denial);
        }
        const result = await run({ ...scope, platformAdmin: true }, client => client.query(`UPDATE ${kind}_marketplace_releases SET status='approved',reviewed_by_user_id=$2,reviewed_at=NOW() WHERE id=$1 RETURNING id`, [saved.release, actor.user_id]));
        assert.equal(result.rows.length, 0);
        await assert.rejects(run({ ...scope, platformAdmin: true }, client => client.query(`UPDATE ${kind}_marketplace_entries SET status='published' WHERE id=$1`, [saved.entry])), denial);
        for (const table of [`${kind}_marketplace_entries`, `${kind}_marketplace_releases`]) {
          const removed = await run(scope, client => client.query(`DELETE FROM ${table} WHERE id=$1 RETURNING id`, [table.endsWith('entries') ? saved.entry : saved.release]));
          assert.equal(removed.rows.length, 0);
        }
        await assert.rejects(run(scope, client => client.query(`INSERT INTO ${kind}_marketplace_release_dependencies(${kind}_marketplace_release_id,dependency_${kind}_key,version_requirement) VALUES($1,'unsigned-dependency','1.0.0')`, [saved.release])), denial);
        const invalidArtifact = artifact(`forged-${kind}`);
        await assert.rejects(run(scope, client => client.query(`INSERT INTO ${kind}_marketplace_releases(${kind}_marketplace_entry_id,version,artifact_object_key,artifact_sha256,artifact_size,manifest,host_api,submitted_by_user_id,status,reviewed_by_user_id,reviewed_at,attestation_key_id,attestation_signature)
          VALUES($1,'2.0.0',$2,$3,100,$4,1,$5,'approved',$5,NOW(),$6,$7)`, [saved.entry, invalidArtifact.object_key, invalidArtifact.sha256, JSON.stringify(manifests(`owned-${kind}`, '2.0.0')[kind as 'plugin' | 'theme' | 'language']), actor.user_id, attestation.attestation_key_id, attestation.attestation_signature])), denial);
      }
      await reviewedFixtureChange(() => fixture.owner.query("UPDATE language_marketplace_entries SET status='suspended' WHERE id=$1", [ids.get('language')!.entry]));
      await assert.rejects(language.release_target(actor, 'owned-language', scope), MarketplaceNotFoundError);
      await reviewedFixtureChange(() => fixture.owner.query("UPDATE language_marketplace_entries SET status='pending_review' WHERE id=$1", [ids.get('language')!.entry]));
      await assert.rejects(language.create_release(actor, 'owned-language', { ...manifests('owned-language', '2.0.0').language, locale: 'en' }, artifact('language-invalid'), attestation, scope), MarketplaceConflictError);
      const stored = artifact('language-invalid-direct');
      await assert.rejects(run(scope, client => client.query(`INSERT INTO language_marketplace_releases(language_marketplace_entry_id,version,artifact_object_key,artifact_sha256,artifact_size,manifest,host_api,submitted_by_user_id,attestation_key_id,attestation_signature)
        VALUES($1,'2.0.0',$2,$3,100,$4,1,$5,$6,$7)`, [ids.get('language')!.entry, stored.object_key, stored.sha256, JSON.stringify({ ...manifests('owned-language', '2.0.0').language, locale: 'en' }), actor.user_id, attestation.attestation_key_id, attestation.attestation_signature])), denial);
    });
    await t.test('current revocation is fenced through commit and stale actors cannot resume writes', async () => {
      let acquired!: () => void; const locked = new Promise<void>(resolve => { acquired = resolve; });
      let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
      const holding = run(scope, async client => { assert.equal((await client.query<{ allowed: boolean }>('SELECT marketplace_current_authority(TRUE) AS allowed')).rows[0]!.allowed, true); acquired(); await gate; });
      // Observe the whole operation even if an assertion fails before release.
      holding.catch(() => undefined);
      await Promise.race([locked, holding.then(() => { throw new Error('Requester fence ended before acknowledgement.'); })]);
      try {
        await assert.rejects(ownerChange(fixture.owner, async () => {
          await fixture.owner.query("SET LOCAL lock_timeout='150ms'");
          await fixture.owner.query("UPDATE user_data SET status='inactive' WHERE network_id=$1 AND user_id=$2", [actor.network_id, actor.user_id]);
        }), (error: unknown) => !!error && typeof error === 'object' && 'code' in error && error.code === '55P03');
      } finally { release(); await holding; }
      await fixture.owner.query("UPDATE user_data SET status='inactive' WHERE network_id=$1 AND user_id=$2", [actor.network_id, actor.user_id]);
      await assert.rejects(plugin.create(actor, { ...entry('revoked-plugin'), plugin_key: 'revoked-plugin' }, scope), denial);
      assert.equal((await plugin.admin_list({ limit: 20, offset: 0 }, scope)).items.length, 0);
      await fixture.owner.query("UPDATE user_data SET status='active' WHERE network_id=$1 AND user_id=$2", [actor.network_id, actor.user_id]);
      // Core forbids removing an effective definition while membership still
      // references it. Model the authorized cutover through that authority.
      await fixture.owner.query("UPDATE user_data SET member_type_key=NULL WHERE network_id=$1 AND member_type_key='developer'", [actor.network_id]);
      await fixture.owner.query("UPDATE member_types SET status='inactive' WHERE network_id=$1 AND member_type_key='developer'", [actor.network_id]);
      await assert.rejects(theme.create(actor, { ...entry('inactive-type'), theme_key: 'inactive-type' }, scope), denial);
      await fixture.owner.query("UPDATE member_types SET status='active' WHERE network_id=$1 AND member_type_key='developer'", [actor.network_id]);
      await fixture.owner.query("UPDATE user_data SET member_type_key='developer' WHERE network_id=$1 AND user_id IN ($2,$3)", [actor.network_id, setup.ids[0], setup.ids[1]]);
      await fixture.owner.query("UPDATE users SET status='inactive' WHERE id=$1", [actor.user_id]);
      await assert.rejects(plugin.create(actor, { ...entry('inactive-user'), plugin_key: 'inactive-user' }, scope), denial);
      await fixture.owner.query("UPDATE users SET status='active' WHERE id=$1", [actor.user_id]);
    });
    await t.test('current reviewers publish; anonymous public list/details retain labels without users access', async () => {
      const reviewer = setup.actor(3);
      await plugin.review(reviewer, ids.get('plugin')!.release, 'approved', '', context(reviewer));
      await theme.review(reviewer, ids.get('theme')!.release, 'approved', '', context(reviewer));
      await language.review(reviewer, ids.get('language')!.release, 'approved', '', context(reviewer));
      for (const [kind, repository] of [['plugin', plugin], ['theme', theme], ['language', language]] as const) {
        const list = await repository.public_list({ limit: 20, offset: 0 });
        assert.equal(list.page.total, 1); assert.equal(list.items.length, 1); assert.equal(list.items[0]!.owner_name, 'Publisher');
        assert.equal((await repository.public_get(`owned-${kind}`))!.owner_name, 'Publisher');
        assert.equal((await repository.public_release(`owned-${kind}`))!.release_id, ids.get(kind)!.release);
        for (const hiddenState of ['suspended', 'rejected']) {
          await reviewedFixtureChange(() => fixture.owner.query(`UPDATE ${kind}_marketplace_entries SET status=$2 WHERE id=$1`, [ids.get(kind)!.entry, hiddenState]));
          assert.equal((await run({}, client => client.query(`SELECT id FROM ${kind}_marketplace_releases WHERE id=$1`, [ids.get(kind)!.release]))).rows.length, 0);
          assert.equal(await repository.public_release(`owned-${kind}`), undefined);
        }
        await reviewedFixtureChange(() => fixture.owner.query(`UPDATE ${kind}_marketplace_entries SET status='published' WHERE id=$1`, [ids.get(kind)!.entry]));
      }
      const dependent = 'dependent-plugin';
      await plugin.create(actor, { ...entry(dependent), plugin_key: dependent }, scope);
      const dependencyManifest = { ...manifests(dependent).plugin, dependencies: [{ key: 'owned-plugin', version: '1.0.0' }] };
      const dependencyRelease = await plugin.create_release(actor, dependent, dependencyManifest, artifact('dependent-plugin-v1'), attestation, scope);
      await plugin.review(reviewer, dependencyRelease.id, 'approved', '', context(reviewer));
      const publishedDependency = await plugin.public_release(dependent);
      assert.equal(publishedDependency!.plugin_key, dependent);
      assert.equal(publishedDependency!.release_id, dependencyRelease.id);
      assert.equal(publishedDependency!.version, '1.0.0');
      assert.equal((await run({}, client => client.query('SELECT id,email FROM users WHERE id=$1', [actor.user_id]))).rows.length, 0);
      await reviewedFixtureChange(() => fixture.owner.query('UPDATE users SET is_platform_admin=false WHERE id=$1', [reviewer.user_id]));
      assert.equal((await run(context(reviewer), client => client.query<{ allowed: boolean }>('SELECT marketplace_current_authority(FALSE) AS allowed'))).rows[0]!.allowed, false);
      // Restoration uses a separate still-current fixture administrator, never
      // the revoked reviewer's stale principal or an authorization exception.
      await reviewedFixtureChange(() => fixture.owner.query('UPDATE users SET is_platform_admin=true WHERE id=$1', [reviewer.user_id]), 4);
    });
    await t.test('review locks the entry before concurrent submission and explicit retry remains safe', async () => {
      const reviewer = setup.actor(3);
      const pending = await plugin.create_release(actor, 'dependent-plugin', manifests('dependent-plugin', '2.0.0').plugin, artifact('dependent-plugin-v2'), attestation, scope);
      let acknowledge!: () => void; const locked = new Promise<void>(resolve => { acknowledge = resolve; });
      let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
      let first = true;
      let reviewPid = 0;
      const reviewRunner: MarketplaceTransactionRunner = (reviewScope, operation) => database.transaction(reviewScope, client => operation({
        query: async <Row,>(sql: string, values?: readonly unknown[]) => {
          const result = await client.query<Row>(sql, values);
          // Gate after the first actual review statement, independent of its
          // spelling. It must already hold the entry lock before release work.
          if (first) {
            first = false;
            reviewPid = (await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
            acknowledge(); await gate;
          }
          return result;
        },
      }));
      const reviewRepository = new PostgreSQLPluginMarketplaceRepository(reviewRunner);
      const reviewing = reviewRepository.review(reviewer, pending.id, 'approved', '', context(reviewer));
      reviewing.catch(() => undefined);
      let submitting: ReturnType<typeof plugin.create_release> | undefined;
      const overlapFailures: unknown[] = [];
      let results: PromiseSettledResult<Awaited<ReturnType<typeof plugin.create_release>>>[] = [];
      try {
        await bounded(Promise.race([locked, reviewing.then(() => { throw new Error('Review completed before its lock acknowledgement.'); })]), 2_000);
        submitting = plugin.create_release(actor, 'dependent-plugin', manifests('dependent-plugin', '3.0.0').plugin, artifact('dependent-plugin-v3'), attestation, scope);
        submitting.catch(() => undefined);
        let waiting = false;
        for (let attempt = 0; attempt < 10; attempt++) {
          waiting = (await fixture.owner.query<{ waiting: boolean }>(`SELECT EXISTS (SELECT 1 FROM pg_stat_activity
            WHERE datname=current_database() AND application_name='platform-marketplace'
              AND cardinality(pg_blocking_pids(pid)) > 0 AND $1::INTEGER = ANY(pg_blocking_pids(pid))) AS waiting`, [reviewPid])).rows[0]!.waiting;
          if (waiting) break;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        assert.equal(waiting, true, 'Concurrent submission must wait for the review entry lock.');
      } catch (error) { overlapFailures.push(error); }
      finally {
        release();
        results = await Promise.allSettled(submitting ? [reviewing, submitting] : [reviewing]);
      }
      if (overlapFailures.length) throw new AggregateError(overlapFailures, 'Review/submission overlap acceptance failed.');
      assert.equal(results[0]!.status, 'fulfilled');
      const submission = results[1]!;
      if (submission.status === 'rejected') {
        assert.equal(submission.reason instanceof MarketplaceConflictError, true, 'Only a typed submission conflict permits explicit retry.');
        await plugin.create_release(actor, 'dependent-plugin', manifests('dependent-plugin', '3.0.0').plugin, artifact('dependent-plugin-v3'), attestation, scope);
      }
      assert.equal((await plugin.public_release('dependent-plugin'))!.version, '2.0.0');
      const persisted = await run(scope, client => client.query<{ n: number }>(`SELECT count(*)::INTEGER AS n FROM plugin_marketplace_releases AS release
        JOIN plugin_marketplace_entries AS entry ON entry.id=release.plugin_marketplace_entry_id WHERE entry.slug='dependent-plugin' AND release.version='3.0.0' AND release.status='submitted'`));
      assert.equal(persisted.rows[0]!.n, 1);
    });
    await t.test('concurrent entry/release duplicates commit once, dependencies persist, rollback permits explicit retry', async () => {
      const writes = await Promise.allSettled([plugin.create(actor, { ...entry('race-plugin'), plugin_key: 'race-plugin' }, scope), plugin.create(actor, { ...entry('race-plugin'), plugin_key: 'race-plugin' }, scope)]);
      assert.equal(writes.filter(value => value.status === 'fulfilled').length, 1);
      assert.ok(writes.some(value => value.status === 'rejected' && value.reason instanceof MarketplaceConflictError));
      const manifest = { ...manifests('owned-plugin', '2.0.0').plugin, dependencies: [{ key: 'owned-plugin', version: '1.0.0' }] };
      const releases = await Promise.allSettled([plugin.create_release(actor, 'owned-plugin', manifest, artifact('plugin-v2'), attestation, scope), plugin.create_release(actor, 'owned-plugin', manifest, artifact('plugin-v2'), attestation, scope)]);
      assert.equal(releases.filter(value => value.status === 'fulfilled').length, 1);
      assert.ok(releases.some(value => value.status === 'rejected' && value.reason instanceof MarketplaceConflictError));
      await assert.rejects(plugin.create_release(actor, 'owned-plugin', manifests('owned-plugin', '3.0.0').plugin, artifact('plugin-v3'), attestation, scope), MarketplaceConflictError);
      const count = await run(scope, client => client.query<{ n: number }>(`SELECT count(*)::INTEGER AS n FROM plugin_marketplace_release_dependencies AS dependency
        JOIN plugin_marketplace_releases AS release ON release.id=dependency.plugin_marketplace_release_id WHERE release.plugin_marketplace_entry_id=$1`, [ids.get('plugin')!.entry]));
      assert.equal(count.rows[0]!.n, 1);
      await assert.rejects(run(scope, async client => { await client.query("INSERT INTO theme_marketplace_entries(theme_key,slug,owner_user_id,name,summary) VALUES('rollback-theme','rollback-theme',$1,'Rollback','Fixture')", [actor.user_id]); throw new Error('injected transaction failure'); }), /injected transaction/u);
      assert.equal((await theme.create(actor, { ...entry('rollback-theme'), theme_key: 'rollback-theme' }, scope)).status, 'draft');
    });
    await t.test('actual publisher authenticates all submission routes, persists Language create and recovers tenant failure', async () => {
      const token = randomUUID(); const foreignToken = randomUUID();
      for (const [value, user] of [[token, actor.user_id], [foreignToken, setup.ids[1]!]]) {
        await fixture.owner.query("INSERT INTO user_session(user_id,token_hash,client_type,expires_at) VALUES($1,$2,'web',NOW()+INTERVAL '1 hour')", [user, createHash('sha256').update(value!).digest('hex')]);
      }
      const port = await reservePort(); const origin = 'https://market.example.invalid'; const listener = `http://127.0.0.1:${port}`;
      const { privateKey } = generateKeyPairSync('ed25519');
      publisher = await createMarketplaceServer({ DATABASE_URL: runtimeURL(fixture), MARKETPLACE_HOST: '127.0.0.1', MARKETPLACE_PORT: String(port), MARKETPLACE_URL: origin,
        PLATFORM_URL: 'https://platform.example.invalid', MARKETPLACE_STORAGE_ROOT: storage, MARKETPLACE_SIGNING_KEY_ID: 'fixture-key',
        MARKETPLACE_SIGNING_PRIVATE_KEY_BASE64: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') }, createMarketDatabase);
      await publisher.start();
      const get = (suffix: string, cookie?: string) => httpResponse(`${listener}${suffix}`, { headers: { host: 'market.example.invalid', ...(cookie ? { cookie: `platform_session=${cookie}` } : {}) } });
      const receipt = async (response: Response) => { const body: unknown = await response.json(); return { status: response.status, body }; };
      assert.equal((await receipt(await get('/health'))).status, 200);
      for (const family of ['plugins', 'themes', 'languages']) {
        assert.equal((await receipt(await get(`/api/v1/marketplace/${family}/submissions`))).status, 401);
        assert.equal((await receipt(await get(`/api/v1/marketplace/${family}/submissions`, token))).status, 200);
        const foreign = await receipt(await get(`/api/v1/marketplace/${family}/submissions`, foreignToken));
        assert.equal(foreign.status, 200); assert.deepEqual((foreign.body as { items: unknown[] }).items, []);
      }
      const write = () => httpResponse(`${listener}/api/v1/marketplace/languages/submissions`, { method: 'POST', headers: { host: 'market.example.invalid', cookie: `platform_session=${token}`, origin, 'content-type': 'application/json' }, body: JSON.stringify({ ...entry('http-language'), language_key: 'http-language', locale: 'bn', flag_emoji: '🇧🇩' }) });
      assert.equal((await receipt(await write())).status, 201);
      const loaded = await receipt(await get('/api/v1/marketplace/languages/submissions', token));
      assert.equal(loaded.status, 200); assert.ok((loaded.body as { items: { slug: string; locale: string; flag_emoji: string }[] }).items.some(item => item.slug === 'http-language' && item.locale === 'bn' && item.flag_emoji === '🇧🇩'));
      assert.equal((await receipt(await write())).status, 409);
      await fixture.owner.query("UPDATE networks SET status='inactive' WHERE id IN ($1,$2)", setup.tenants.map(tenant => tenant.network_id));
      assert.equal((await receipt(await get('/api/v1/marketplace/languages/submissions', token))).status, 503);
      await fixture.owner.query("UPDATE networks SET status='active' WHERE id IN ($1,$2)", setup.tenants.map(tenant => tenant.network_id));
      assert.equal((await receipt(await get('/api/v1/marketplace/languages/submissions', token))).status, 200);
      await fixture.owner.query('UPDATE user_session SET revoked_at=NOW() WHERE token_hash=$1', [createHash('sha256').update(token).digest('hex')]);
      assert.equal((await receipt(await get('/api/v1/marketplace/languages/submissions', token))).status, 401);
      await publisher.close(); publisher = undefined;
    });
    await t.test('actual publisher CLI restarts persistent state and drains repeated IPC-dispatched process signals', async () => {
      // Close the separate parent owner so any remaining publisher backend
      // after each child exits belongs to that child, not this fixture runner.
      await database.close();
      const token = randomUUID();
      await fixture.owner.query("INSERT INTO user_session(user_id,token_hash,client_type,expires_at) VALUES($1,$2,'web',NOW()+INTERVAL '1 hour')", [actor.user_id, createHash('sha256').update(token).digest('hex')]);
      const port = await reservePort(); const { privateKey } = generateKeyPairSync('ed25519');
      const environment: NodeJS.ProcessEnv = { DATABASE_URL: runtimeURL(fixture), MARKETPLACE_HOST: '127.0.0.1', MARKETPLACE_PORT: String(port), MARKETPLACE_URL: 'https://market.example.invalid',
        MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY: 'developer', PLATFORM_ENV_FILE: path.join(storage!, 'absent-fixture.env'),
        PLATFORM_URL: 'https://platform.example.invalid', MARKETPLACE_STORAGE_ROOT: storage, MARKETPLACE_SIGNING_KEY_ID: 'fixture-key',
        MARKETPLACE_SIGNING_PRIVATE_KEY_BASE64: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') };
      for (let launch = 0; launch < 2; launch++) {
        await cliRoundTrip(environment, async () => {
          const response = await httpResponse(`http://127.0.0.1:${port}/api/v1/marketplace/languages/submissions`, { headers: { host: 'market.example.invalid', cookie: `platform_session=${token}` } });
          const data = await response.json() as { items: { slug: string; locale: string; flag_emoji: string }[] };
          assert.equal(response.status, 200);
          assert.ok(data.items.some(item => item.slug === 'http-language' && item.locale === 'bn' && item.flag_emoji === '🇧🇩'));
        });
        // Socket exit can precede the PostgreSQL backend's final accounting.
        let count = -1;
        for (let attempt = 0; attempt < 50; attempt++) {
          count = (await fixture.owner.query("SELECT count(*)::INTEGER AS n FROM pg_stat_activity WHERE datname=current_database() AND application_name='platform-marketplace'")).rows[0].n;
          if (count === 0) break;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        assert.equal(count, 0, 'Exited publisher must release its database backends.');
      }
    });
    if (poolFailure) failures.push(poolFailure);
  } catch (error) { failures.push(error); }
  finally {
    try { await publisher?.close(); } catch (error) { failures.push(error); }
    try { await database.close(); } catch (error) { failures.push(error); }
    pool.removeListener('error', onPoolError);
    if (poolFailure && !failures.includes(poolFailure)) failures.push(poolFailure);
    try { await fixture.close(); } catch (error) { failures.push(error); }
    try { if (storage) await removeOwnedDirectory(storage); } catch (error) { failures.push(error); }
  }
  if (failures.length) throw new AggregateError(failures, 'Owned publisher acceptance or cleanup failed.');
});
