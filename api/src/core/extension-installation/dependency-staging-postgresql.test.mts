import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID, createHash } from 'node:crypto';
import { Client, type PoolClient } from 'pg';
import type { PluginArtifactStore, ThemeArtifactStore, LanguageArtifactStore } from '@platform/marketplace-client';
import { InstallationOperations } from './operations.ts';
import { installationResourceConfiguration, INSTALLATION_OPERATION_BOUNDS } from './configuration.ts';
import { PluginMarketplaceClientService, ThemeMarketplaceClientService, LanguageMarketplaceClientService,
  MarketplaceInstallationConflictError, MarketplaceInstallationTimeoutError } from './runtime.ts';

type Runner = NonNullable<ConstructorParameters<typeof PluginMarketplaceClientService>[3]>;
const content = Buffer.from('PK\u0003\u0004');
const sha256 = createHash('sha256').update(content).digest('hex');
const objectKey = `${sha256.slice(0, 2)}/${sha256.slice(2)}`;

for (const family of ['plugin', 'theme', 'language'] as const) {
  test(`${family} stages the complete dependency plan or rolls every owner back under restricted PostgreSQL`, {
    skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for atomic dependency staging acceptance.', timeout: 30_000,
  }, async () => {
    const client = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL,
      connectionTimeoutMillis: 5000, statement_timeout: 5000, lock_timeout: 3000, idle_in_transaction_session_timeout: 10_000 });
    let connected = false, point = 0;
    const suffix = randomUUID().replaceAll('-', '').slice(0, 20);
    const root = `a-plan-${suffix}`, dependency = `z-plan-${suffix}`;
    const identity = BigInt(`0x${randomUUID().replaceAll('-', '').slice(0, 15)}`) + 1n;
    const releaseFor = (key: string) => {
      const manifest = { key, name: 'Plan acceptance', summary: 'Transactional dependency fixture', author: 'Platform Test',
        version: '1.0.0', hostApi: 1, allowedScopes: ['platform'],
        dependencies: key === root ? [{ key: dependency, version: '1.0.0' }] : [],
        ...(family === 'plugin' ? { serverEntry: 'server.mjs' } : family === 'theme'
          ? { slotApiVersion: 4, styleEntry: 'style.css', themeConfigEntry: 'theme.json', templatesDirectory: 'templates' }
          : { locale: key === root ? 'bn' : 'en', flagEmoji: '🇧🇩', pathSegment: key === root ? 'bn' : 'en', catalogs: [] }) };
      return { release_id: (identity + (key === root ? 1n : 0n)).toString(), [`${family}_id`]: '1', [`${family}_key`]: key,
        marketplace_slug: key, version: manifest.version, artifact_sha256: sha256, artifact_size: content.length,
        attestation_key_id: 'test', attestation_signature: 'a'.repeat(86), manifest };
    };
    const requested = releaseFor(root);
    const artifacts = { put: async () => ({ object_key: objectKey, sha256, size: content.length, created: false }),
      read: async () => { throw new Error('Artifact read is not used.'); }, remove: async () => undefined,
      prepareInstallation: async (candidate: { manifest: { key: string } }) => ({ release_path: `releases/${candidate.manifest.key}` }) };
    const fetchImplementation: typeof fetch = async (input) => {
      const path = new URL(String(input)).pathname;
      return path.endsWith('/download') ? new Response(content, { headers: { 'content-length': String(content.length) } })
        : Response.json(releaseFor(path.includes('/by-key/') ? dependency : root));
    };
    let loseCommitResponse = false, expireBeforeCommit = false, clock = 0;
    const runner: Runner = async (context, operation) => {
      context.assertActive?.(); context.signal?.throwIfAborted();
      const name = `dependency_plan_${++point}`;
      await client.query(`SAVEPOINT ${name}`);
      let released = false, staging = false;
      try {
        const result = await operation({ query: async (sql: string, values?: readonly unknown[]) => {
          if (sql.includes('pg_advisory_xact_lock') && values?.[0] === `${family}-reconciliation`) staging = true;
          return client.query(sql, values ? [...values] : undefined);
        } } as unknown as PoolClient);
        if (expireBeforeCommit && staging) { expireBeforeCommit = false; clock += INSTALLATION_OPERATION_BOUNDS.timeoutMs.default; }
        context.assertActive?.(); context.signal?.throwIfAborted();
        await client.query(`RELEASE SAVEPOINT ${name}`); released = true;
        if (loseCommitResponse && staging) { loseCommitResponse = false; throw new Error('commit response lost'); }
        return result;
      } catch (error) {
        // If RELEASE completed, a lost response must not pretend the committed
        // unit rolled back. The outer transaction still owns fixture cleanup.
        if (!released) {
          await client.query(`ROLLBACK TO SAVEPOINT ${name}`); await client.query(`RELEASE SAVEPOINT ${name}`);
        }
        throw error;
      }
    };
    const createService = (operations?: InstallationOperations) => family === 'plugin'
      ? new PluginMarketplaceClientService({ MARKETPLACE_URL: 'https://marketplace.example' }, artifacts as PluginArtifactStore, fetchImplementation, runner, { verify: () => true }, operations)
      : family === 'theme' ? new ThemeMarketplaceClientService({ MARKETPLACE_URL: 'https://marketplace.example' }, artifacts as ThemeArtifactStore, fetchImplementation, runner, { verify: () => true }, operations)
        : new LanguageMarketplaceClientService({ MARKETPLACE_URL: 'https://marketplace.example' }, artifacts as LanguageArtifactStore, fetchImplementation, runner, { verify: () => true }, operations);
    try {
      await client.connect(); connected = true; await client.query('BEGIN'); await client.query('SET LOCAL ROLE app_runtime');
      await client.query("SELECT set_config('app.is_platform_admin', 'true', TRUE)");
      const userId = (await client.query<{ id: string }>(`INSERT INTO users (email, display_name) VALUES ($1, 'Plan acceptance') RETURNING id::TEXT`,
        [`plan-${family}-${suffix}@example.test`])).rows[0]!.id;
      await client.query(`INSERT INTO ${family}_installations (${family}_key, marketplace_slug) VALUES ($1, $1)`, [root]);
      const activeId = (identity + 2n).toString();
      await client.query(`INSERT INTO ${family}_installation_releases
        (${family}_key, marketplace_release_id, version, artifact_object_key, artifact_sha256, manifest, state, activated_at, installed_by_user_id)
        VALUES ($1, $2, '0.9.0', $3, $4, $5::JSONB, 'active', NOW(), $6::BIGINT)`,
      [root, activeId, `bb/${'b'.repeat(62)}`, 'b'.repeat(64), JSON.stringify({ ...requested.manifest, version: '0.9.0', dependencies: [] }), userId]);
      const activeBefore = (await client.query(`SELECT version, artifact_sha256, state, activated_at FROM ${family}_installation_releases
        WHERE marketplace_release_id=$1`, [activeId])).rows[0];
      // A historical exact Marketplace ID with different immutable artifact
      // metadata makes the final owner's guarded upsert reject after the
      // dependency has been written inside the same transaction.
      await client.query(`INSERT INTO ${family}_installation_releases
        (${family}_key, marketplace_release_id, version, artifact_object_key, artifact_sha256, manifest, state, retired_at, installed_by_user_id)
        VALUES ($1, $2, '1.0.0', $3, $4, $5::JSONB, 'retired', NOW(), $6::BIGINT)`,
      [root, requested.release_id, `aa/${'a'.repeat(62)}`, 'a'.repeat(64), JSON.stringify(requested.manifest), userId]);
      const policyBefore = (await client.query(`SELECT revision::TEXT FROM ${family}_installations WHERE ${family}_key=$1`, [root])).rows[0];
      await assert.rejects(createService().install(userId, root, requested.release_id), MarketplaceInstallationConflictError);
      assert.equal((await client.query(`SELECT 1 FROM ${family}_installations WHERE ${family}_key=$1`, [dependency])).rowCount, 0);
      assert.equal((await client.query(`SELECT 1 FROM ${family}_installation_releases WHERE ${family}_key=$1`, [dependency])).rowCount, 0);
      assert.deepEqual((await client.query(`SELECT revision::TEXT FROM ${family}_installations WHERE ${family}_key=$1`, [root])).rows[0], policyBefore);
      await client.query(`DELETE FROM ${family}_installation_releases WHERE ${family}_key=$1 AND marketplace_release_id=$2`, [root, requested.release_id]);
      const policyBeforeExpiry = (await client.query(`SELECT revision::TEXT FROM ${family}_installations WHERE ${family}_key=$1`, [root])).rows[0];
      const expiringOperations = new InstallationOperations(installationResourceConfiguration({}), { now: () => clock, onUnresponsive: () => {} });
      expireBeforeCommit = true;
      await assert.rejects(createService(expiringOperations).install(userId, root, requested.release_id), MarketplaceInstallationTimeoutError);
      assert.equal(expiringOperations.snapshot().active, 0);
      assert.equal((await client.query(`SELECT 1 FROM ${family}_installations WHERE ${family}_key=$1`, [dependency])).rowCount, 0);
      assert.equal((await client.query(`SELECT 1 FROM ${family}_installation_releases WHERE ${family}_key=ANY($1::TEXT[]) AND state='staged'`, [[root, dependency]])).rowCount, 0);
      assert.deepEqual((await client.query(`SELECT revision::TEXT FROM ${family}_installations WHERE ${family}_key=$1`, [root])).rows[0], policyBeforeExpiry);
      assert.deepEqual((await client.query(`SELECT version, artifact_sha256, state, activated_at FROM ${family}_installation_releases WHERE marketplace_release_id=$1`, [activeId])).rows[0], activeBefore);
      assert.equal((await createService().install(userId, root, requested.release_id)).status, 'staged');
      const rows = (await client.query(`SELECT ${family}_key AS key, marketplace_release_id, version, state
        FROM ${family}_installation_releases WHERE ${family}_key=ANY($1::TEXT[]) AND state='staged' ORDER BY ${family}_key`, [[root, dependency]])).rows;
      assert.deepEqual(rows, [root, dependency].map((key) => ({ key, marketplace_release_id: releaseFor(key).release_id, version: '1.0.0', state: 'staged' })));
      const revisions = (await client.query(`SELECT ${family}_key AS key, revision::TEXT FROM ${family}_installations WHERE ${family}_key=ANY($1::TEXT[]) ORDER BY ${family}_key`, [[root, dependency]])).rows;
      // Fresh host/service retries query PostgreSQL instead of a JS receipt.
      await createService().install(userId, root, requested.release_id);
      assert.deepEqual((await client.query(`SELECT ${family}_key AS key, revision::TEXT FROM ${family}_installations WHERE ${family}_key=ANY($1::TEXT[]) ORDER BY ${family}_key`, [[root, dependency]])).rows, revisions);
      await client.query(`DELETE FROM ${family}_installation_releases WHERE ${family}_key=ANY($1::TEXT[]) AND state='staged'`, [[root, dependency]]);
      loseCommitResponse = true;
      await assert.rejects(createService().install(userId, root, requested.release_id), /commit response lost/u);
      assert.deepEqual((await client.query(`SELECT ${family}_key AS key, marketplace_release_id, version, state
        FROM ${family}_installation_releases WHERE ${family}_key=ANY($1::TEXT[]) AND state='staged' ORDER BY ${family}_key`, [[root, dependency]])).rows, rows);
      await createService().install(userId, root, requested.release_id);
      assert.deepEqual((await client.query(`SELECT ${family}_key AS key, marketplace_release_id, version, state
        FROM ${family}_installation_releases WHERE ${family}_key=ANY($1::TEXT[]) AND state='staged' ORDER BY ${family}_key`, [[root, dependency]])).rows, rows);
      assert.deepEqual((await client.query(`SELECT version, artifact_sha256, state, activated_at FROM ${family}_installation_releases
        WHERE marketplace_release_id=$1`, [activeId])).rows[0], activeBefore);
    } finally { if (connected) await client.query('ROLLBACK').catch(() => {}); await client.end(); }
  });
}
