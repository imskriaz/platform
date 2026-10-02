import assert from 'node:assert/strict';
import test from 'node:test';
import { Client, type PoolClient } from 'pg';
import { parseLanguageManifest, type LanguageManifest } from '@platform/extensions';
import { reconcileExtensionReleases, type ExtensionReconciliationTransactionRunner } from './reconciler.ts';
import type { TransactionContext } from '../../database/pool.ts';

const connectionString = process.env.DATABASE_URL;

test('reconciles staged Language releases with PostgreSQL row locks and state constraints', {
  skip: connectionString ? false : 'DATABASE_URL is not configured for PostgreSQL integration testing.',
  timeout: 30_000,
}, async () => {
  const client = new Client({ connectionString, connectionTimeoutMillis: 5_000 });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await client.query(`
      SELECT set_config('app.is_platform_admin', 'true', true),
             set_config('app.user_id', '', true)`);
    const suffix = `${Date.now()}-${process.pid}`;
    const email = `reconcile-${suffix}@example.test`;
    const user = await client.query<{ id: string }>(`
      INSERT INTO users (email, display_name, is_platform_admin)
      VALUES ($1, 'Extension Reconciler', true)
      RETURNING id::TEXT`, [email]);
    const userId = user.rows[0]!.id;
    const key = `language-${suffix}`;
    const manifest = languageManifest(key);
    await client.query(`
      INSERT INTO language_installations (language_key, marketplace_slug, auto_update, update_channel)
      VALUES ($1, $1, false, 'stable')`, [key]);
    await client.query(`
      INSERT INTO language_installation_releases (
        language_key, marketplace_release_id, version, artifact_object_key, artifact_sha256,
        manifest, state, installed_by_user_id
      ) VALUES ($1, $2, $3, $4, $5, $6::JSONB, 'staged', $7::BIGINT)`, [
      key, String(Number(userId) + 1), manifest.version, `aa/${'a'.repeat(62)}`, 'a'.repeat(64), JSON.stringify(manifest), userId,
    ]);

    const runTransaction: ExtensionReconciliationTransactionRunner = async <T,>(
      context: TransactionContext,
      operation: (transactionClient: PoolClient) => Promise<T>,
    ) => {
      assert.equal(context.platformAdmin, true, 'Reconciliation is a trusted host Platform operation.');
      await client.query("SELECT set_config('app.is_platform_admin', $1, TRUE), set_config('app.user_id', $2, TRUE)",
        [String(context.platformAdmin), context.userId ?? '']);
      return operation(client as unknown as PoolClient);
    };
    const reconciled = await reconcileExtensionReleases({
      family: 'language',
      baseManifests: [],
      load: async ({ manifest: loaded }) => loaded,
      runTransaction,
    });

    assert.deepEqual(reconciled.map(({ release }) => release.key), [key]);
    const state = await client.query<{ state: string; activated: boolean }>(`
      SELECT state, activated_at IS NOT NULL AS activated
      FROM language_installation_releases
      WHERE language_key = $1`, [key]);
    assert.deepEqual(state.rows, [{ state: 'active', activated: true }]);
    await client.query('ROLLBACK');
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch {}
    throw error;
  } finally {
    await client.end();
  }
});

function languageManifest(key: string): LanguageManifest {
  return parseLanguageManifest({
    key,
    name: 'Reconciler Language',
    summary: 'A PostgreSQL reconciliation fixture.',
    author: 'Platform Test',
    version: '1.0.0',
    hostApi: 1,
    allowedScopes: ['platform'],
    dependencies: [],
    locale: 'zz',
    flagEmoji: '\u{1F1FF}\u{1F1FF}',
    pathSegment: 'zz',
    catalogs: [],
  });
}
