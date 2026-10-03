import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { applyInstalledPluginSchema } from './application-persistence-schema.ts';
import { applicationManifest } from './application-test-fixture.mts';
import type { InstalledExtensionRelease } from '../extension-installation/reconciler.ts';
import type { PluginTransactionRunner } from './types.ts';

const release: InstalledExtensionRelease = { id: '9', family: 'plugin', key: applicationManifest.key,
  releaseId: 'release-9', version: applicationManifest.version, artifactObjectKey: 'plugins/text-analysis/1.0.0.zip',
  artifactSha256: 'a'.repeat(64), manifest: applicationManifest, state: 'active', installedByUserId: '3' };
test('host schema executor uses only the immutable stored release identity and validates even declaration removal', async () => {
  const calls: unknown[] = [];
  const client = { async query(sql: string, parameters: readonly unknown[]) { calls.push([sql, parameters]); return { rows: [] }; } } as unknown as PoolClient;
  const transaction: PluginTransactionRunner = async (context, operation) => { calls.push(context); return operation(client); };
  await applyInstalledPluginSchema(release, transaction);
  assert.deepEqual(calls, [{ platformAdmin: true }, ['SELECT plugin_schema_apply($1::BIGINT)', ['9']]]);
  calls.length = 0;
  await assert.rejects(() => applyInstalledPluginSchema({ ...release, id: '9;DROP TABLE post' }, transaction), TypeError);
  assert.equal(calls.length, 0);
});

test('schema execution failure preserves its cause for transient recovery but exposes a safe diagnostic', async () => {
  const failure = Object.assign(new Error('Private database detail'), { code: '53100' });
  const transaction: PluginTransactionRunner = async () => { throw failure; };
  await assert.rejects(() => applyInstalledPluginSchema(release, transaction), (error: unknown) => {
    assert.equal((error as { diagnosticCode: string }).diagnosticCode, 'schema.apply_failed');
    assert.equal((error as Error).cause, failure);
    assert.equal((error as Error).message.includes('Private database detail'), false);
    return true;
  });
});
