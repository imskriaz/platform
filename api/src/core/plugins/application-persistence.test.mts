import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { parsePluginPersistence } from '@platform/extensions';
import { PluginRecordRepository, pluginRecordInput, pluginRecordConfiguration } from './application-persistence.ts';
import { PluginApplicationConflictError, PluginApplicationUnavailableError, PluginApplicationForbiddenError } from './application-settings.ts';
import { applicationContext, applicationManifest } from './application-test-fixture.mts';

const command = 'fb5f4b3c-28d6-48b3-91ca-6bbd02c567f8';
const persistence = parsePluginPersistence({ sdkVersion: 1, migrations: [{ id: 'text-analysis.initial', changes: [{ kind: 'createTable', table: {
  key: 'entries', scope: 'site', removal: 'purge', columns: [{ key: 'title', kind: 'text', maxLength: 160, default: '', translatable: true }],
  permissions: { read: { capabilityKey: 'text-analysis.analysis', action: 'analyze' }, write: { capabilityKey: 'text-analysis.analysis', action: 'analyze' } },
} }] }] }, 'text-analysis');
const manifest = { ...applicationManifest, persistence };

test('receipt witnesses lock only the declared tenant record and retain tombstone or missing state', async () => {
  let row: { revision: string; deleted: boolean } | undefined = { revision: '2', deleted: false };
  const client = { async query(sql: string, parameters: unknown[]) {
    if (sql.includes('plugin_schema_name')) return { rows: [{ schema_name: `plugin_${'a'.repeat(56)}` }] };
    assert.ok(sql.includes('FOR SHARE'));
    assert.deepEqual(parameters, ['1', '2', command]);
    assert.equal(sql.includes('values'), false);
    return { rows: row ? [row] : [] };
  } } as unknown as PoolClient;
  const repository = new PluginRecordRepository();
  const witness = () => repository.witness(client, manifest, applicationContext, 'entries', command);
  assert.deepEqual(await witness(), { tableKey: 'entries', id: command, revision: '2', deleted: false });
  row = { revision: '3', deleted: true };
  assert.deepEqual(await witness(), { tableKey: 'entries', id: command, revision: '3', deleted: true });
  row = undefined;
  assert.deepEqual(await witness(), { tableKey: 'entries', id: command, revision: null, deleted: true });
});

test('record creation accepts only host identity and bounded declared inputs', () => {
  assert.deepEqual(pluginRecordInput('plugin.records.create', { tableKey: 'entries', values: { title: 'Saved' } }, command),
    { tableKey: 'entries', values: { title: 'Saved' }, id: command });
  for (const input of [{ tableKey: 'entries', id: command, values: {} }, { tableKey: 'entries', userId: '1', values: {} },
    { tableKey: 'entries', sql: 'SELECT 1', values: {} }]) assert.throws(() => pluginRecordInput('plugin.records.create', input, command), TypeError);
  assert.throws(() => pluginRecordInput('plugin.records.create', { tableKey: 'entries', values: {} }), TypeError);
  assert.throws(() => pluginRecordInput('plugin.records.list', { tableKey: 'entries', limit: 101 }), TypeError);
  assert.throws(() => pluginRecordInput('plugin.records.list', { tableKey: 'entries', fields: ['title', 'title'] }), TypeError);
  assert.throws(() => pluginRecordInput('plugin.records.delete', { tableKey: 'entries', id: command, revision: '9007199254740992' }), TypeError);
  for (const capacity of ['0', '-1', '1000001', '1.5', 'NaN', '']) assert.throws(() => pluginRecordConfiguration({ PLUGIN_RECORD_CAPACITY: capacity }), TypeError);
});

test('record replay cannot resurrect an erased row; delete replay remains safe', async () => {
  let mutations = 0;
  const client = { async query(sql: string) {
    if (sql.includes('plugin_schema_name')) return { rows: [{ schema_name: `plugin_${'a'.repeat(56)}` }] };
    if (sql.includes('SELECT record.id')) return { rows: [{ id: command, revision: '2', primary_locale: 'en',
      deleted_at: new Date(), values: { title: '' }, translated: null }] };
    if (sql.startsWith('UPDATE') || sql.startsWith('INSERT') || sql.startsWith('DELETE')) mutations += 1;
    return { rows: [] };
  } } as unknown as PoolClient;
  const repository = new PluginRecordRepository();
  await assert.rejects(() => repository.execute(client, manifest, applicationContext, 'plugin.records.create',
    pluginRecordInput('plugin.records.create', { tableKey: 'entries', values: { title: 'Old content' } }, command), []), PluginApplicationConflictError);
  assert.deepEqual(await repository.execute(client, manifest, applicationContext, 'plugin.records.delete',
    pluginRecordInput('plugin.records.delete', { tableKey: 'entries', id: command, revision: '1' }), []), { deleted: true });
  assert.equal(mutations, 0);
});

test('missing owner table, unauthenticated user scope and cancellation stop before database access', async () => {
  let queries = 0;
  const client = { async query() { queries += 1; throw new Error('Unexpected database access'); } } as unknown as PoolClient;
  const repository = new PluginRecordRepository();
  await assert.rejects(() => repository.execute(client, manifest, applicationContext, 'plugin.records.get', { tableKey: 'missing', id: command }, []), PluginApplicationUnavailableError);
  const userPersistence = structuredClone(persistence); (userPersistence.migrations[0]!.changes[0] as { table: { scope: string } }).table.scope = 'user';
  await assert.rejects(() => repository.execute(client, { ...manifest, persistence: userPersistence },
    { ...applicationContext, actor: { userId: '' } }, 'plugin.records.get', { tableKey: 'entries', id: command }, []), PluginApplicationForbiddenError);
  const abort = new AbortController(); abort.abort(new Error('Stopped'));
  await assert.rejects(() => repository.execute(client, manifest, applicationContext, 'plugin.records.get', { tableKey: 'entries', id: command }, [], abort.signal), /Stopped/u);
  assert.equal(queries, 0);
});
