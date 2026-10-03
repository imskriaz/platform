import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { parsePluginManifest } from '@platform/extensions';
import { readPluginApplicationSettings, PluginApplicationUnavailableError, PostgreSQLPluginApplicationSettings } from './application-settings.ts';
import type { MutatePluginApplicationSettingInput } from '@platform/api-client';
import { applicationManifest as manifest, applicationContext as context } from './application-test-fixture.mts';

const stored = { setting_key: 'plugin.text-analysis.setting.word_limit', setting_id: '8', setting_revision: '1',
  source_network_id: '1', source_site_id: '2', primary_locale: null, value_kind: 'integer', value_text: null,
  value_integer: '20', value_boolean: null, translation_locale: null, translation_value_text: null };
test('field commands reject malformed or undeclared writes before acquiring a transaction', () => {
  let transactions = 0;
  const store = new PostgreSQLPluginApplicationSettings({ enabled: async () => true, enabledKeys: async () => ['text-analysis'] },
    async () => { transactions += 1; throw new Error('Invalid input must not acquire a transaction.'); });
  const command = { revision: 'a'.repeat(64), locale: null, action: 'override', value: 20 };
  for (const input of [null, [], {}, { ...command, revision: 'A'.repeat(64) }, { ...command, locale: undefined },
    { ...command, action: 'unknown' }, { ...command, locale: 'bn' }, { ...command, extra: true },
    { ...command, action: 'reset', value: 20 }, { ...command, value: '20' }, { ...command, value: 1e20 }]) {
    assert.throws(() => store.mutateField(manifest, context, 'word_limit', input as MutatePluginApplicationSettingInput), TypeError);
  }
  assert.throws(() => store.mutateField(manifest, context, 'unregistered', command as MutatePluginApplicationSettingInput), PluginApplicationUnavailableError);
  assert.equal(transactions, 0);
});
function sourceClient(rows: readonly unknown[], failure?: Error, generation: unknown = '9') {
  const calls: { sql: string; values: readonly unknown[] }[] = [];
  const client = { query: async (sql: string, values: readonly unknown[]) => {
    calls.push({ sql, values }); if (failure) throw failure;
    if (sql.includes('plugin_application_generation')) return { rows: [{ generation }], rowCount: 1 };
    if (sql.includes('site.default_locale AS locale')) return { rows: [{ locale: 'en' }], rowCount: 1 };
    if (sql.includes('lock_active_site(')) return { rows: [{ active: true }], rowCount: 1 };
    return { rows, rowCount: rows.length };
  } } as unknown as PoolClient;
  return { client, calls };
}

test('Settings reads use one bounded signed source lookup and bind revisions to trusted scope and source history', async () => {
  const source = sourceClient([stored]);
  const first = await readPluginApplicationSettings(source.client, manifest, context);
  assert.deepEqual(first.values, { word_limit: 20 }); assert.equal(source.calls.length, 2);
  assert.deepEqual(source.calls[0]!.values, ['text-analysis', '1.0.0']);
  assert.deepEqual(source.calls[1]!.values, ['1', '2', 'text-analysis', '1.0.0', ['word_limit'], null, 2]);
  assert.match(source.calls[1]!.sql, /effective_plugin_setting_sources/u);
  assert.ok(Object.isFrozen(first)); assert.ok(Object.isFrozen(first.values));
  for (const changed of [{ ...stored, setting_revision: '3' }, { ...stored, setting_id: '9' },
    { ...stored, source_site_id: null }, { ...stored, source_network_id: null, source_site_id: null }]) {
    const latest = await readPluginApplicationSettings(sourceClient([changed]).client, manifest, context);
    assert.deepEqual(latest.values, first.values); assert.notEqual(latest.revision, first.revision);
  }
  const repeated = await readPluginApplicationSettings(source.client, manifest, context);
  assert.equal(repeated.revision, first.revision);
});

test('missing settings use signed defaults, with independent scope-bound revisions', async () => {
  const absent = sourceClient([]); const own = await readPluginApplicationSettings(absent.client, manifest, context);
  assert.deepEqual(own.values, { word_limit: 1000 });
  const other = await readPluginApplicationSettings(sourceClient([]).client, manifest,
    { ...context, tenant: { ...context.tenant, site_id: '3' } });
  assert.equal(other.values.word_limit, own.values.word_limit); assert.notEqual(other.revision, own.revision);
  const reactivated = await readPluginApplicationSettings(sourceClient([], undefined, '10').client, manifest, context);
  assert.deepEqual(reactivated.values, own.values); assert.notEqual(reactivated.revision, own.revision);
  for (const generation of [null, undefined, '0', '9\n', 9, '9223372036854775808']) {
    const value = generation === undefined ? { query: async () => ({ rows: [] }) } as unknown as PoolClient : sourceClient([], undefined, generation).client;
    await assert.rejects(readPluginApplicationSettings(value, manifest, context), PluginApplicationUnavailableError);
  }
});

test('partial source identities, unexpected keys, wrong scopes, corrupt values and excess rows fail closed', async () => {
  for (const invalid of [{ ...stored, setting_key: 'plugin.other.setting.word_limit' }, { ...stored, setting_id: '0' },
    { ...stored, setting_revision: undefined }, { ...stored, source_network_id: undefined }, { ...stored, source_site_id: '3' },
    { ...stored, value_integer: null }, { ...stored, value_integer: '' }, { ...stored, value_integer: 'NaN' },
    { ...stored, value_integer: '32769' }, { ...stored, value_kind: 'boolean' }, { ...stored, primary_locale: 'en' },
    { ...stored, translation_locale: undefined }, { ...stored, translation_value_text: undefined },
    { ...stored, translation_locale: 'bn', translation_value_text: '' }]) {
    await assert.rejects(readPluginApplicationSettings(sourceClient([invalid]).client, manifest, context), PluginApplicationUnavailableError);
  }
  await assert.rejects(readPluginApplicationSettings(sourceClient([stored, stored]).client, manifest, context), PluginApplicationUnavailableError);
  await assert.rejects(readPluginApplicationSettings(sourceClient([]).client, { ...manifest, application: undefined }, context), PluginApplicationUnavailableError);
});

test('storage failure preserves the last caller snapshot and a fresh source read recovers without replaying writes', async () => {
  const stable = await readPluginApplicationSettings(sourceClient([stored]).client, manifest, context);
  await assert.rejects(readPluginApplicationSettings(sourceClient([], new Error('storage unavailable')).client, manifest, context), /storage unavailable/u);
  const recovered = await readPluginApplicationSettings(sourceClient([stored]).client, manifest, context);
  assert.equal(recovered.revision, stable.revision);
});

test('empty declarations remain generation-bound and require no source lookup', async () => {
  const application = manifest.application!;
  const empty = parsePluginManifest({ ...manifest, application: { ...application, settings: [],
    messages: application.messages.filter((message) => message !== application.settings[0]!.label) } });
  const first = sourceClient([]); const second = sourceClient([], undefined, '10');
  const initial = await readPluginApplicationSettings(first.client, empty, context);
  const reactivated = await readPluginApplicationSettings(second.client, empty, context);
  assert.deepEqual(initial.values, {}); assert.deepEqual(reactivated.values, {});
  assert.notEqual(initial.revision, reactivated.revision);
  assert.equal(first.calls.length, 1); assert.equal(second.calls.length, 1);
});

test('explicit false overrides a true signed default and malformed Boolean sources fail closed', async () => {
  const definition = manifest.application!.settings[0]!;
  const boolean = parsePluginManifest({ ...manifest, application: { ...manifest.application!,
    settings: [{ key: definition.key, label: definition.label, kind: 'boolean', default: true }] } });
  const row = { ...stored, value_kind: 'boolean', value_integer: null, value_boolean: false };
  const saved = await readPluginApplicationSettings(sourceClient([row]).client, boolean, context);
  assert.deepEqual(saved.values, { word_limit: false });
  assert.deepEqual((await readPluginApplicationSettings(sourceClient([]).client, boolean, context)).values, { word_limit: true });
  for (const value of [null, 'false', 0, undefined]) {
    await assert.rejects(readPluginApplicationSettings(sourceClient([{ ...row, value_boolean: value }]).client, boolean, context), PluginApplicationUnavailableError);
  }
});

test('primary text reads preserve its own language identity, empty data and source-bound revisions', async () => {
  const textManifest = parsePluginManifest({ ...manifest, application: { ...manifest.application!,
    settings: [...manifest.application!.settings, { key: 'heading', label: 'Heading', kind: 'text', maxLength: 160, default: '' }],
    messages: [...manifest.application!.messages, 'Heading'] } });
  assert.deepEqual((await readPluginApplicationSettings(sourceClient([]).client, textManifest, context)).values,
    { word_limit: 1000, heading: '' });
  const textSource = { ...stored, setting_key: 'plugin.text-analysis.setting.heading', primary_locale: 'en',
    value_kind: 'text', value_integer: null, value_text: 'বাংলা 😀' };
  const first = await readPluginApplicationSettings(sourceClient([textSource]).client, textManifest, context);
  assert.deepEqual(first.values, { word_limit: 1000, heading: 'বাংলা 😀' });
  const empty = await readPluginApplicationSettings(sourceClient([{ ...textSource, value_text: '' }]).client, textManifest, context);
  assert.equal(empty.values.heading, ''); assert.notEqual(empty.revision, first.revision);
  const otherLanguage = await readPluginApplicationSettings(sourceClient([{ ...textSource, primary_locale: 'bn' }]).client, textManifest, context);
  assert.equal(otherLanguage.values.heading, first.values.heading); assert.notEqual(otherLanguage.revision, first.revision);
  for (const invalid of [{ ...textSource, primary_locale: null }, { ...textSource, primary_locale: 'en\n' },
    { ...textSource, value_text: null }, { ...textSource, value_text: '\uD800' }, { ...textSource, value_text: 'a'.repeat(161) },
    { ...textSource, translation_locale: 'bn', translation_value_text: 'Saved' }]) {
    await assert.rejects(readPluginApplicationSettings(sourceClient([invalid]).client, textManifest, context), PluginApplicationUnavailableError);
  }
});

test('localized reads identify the owning source and never present a missing fallback as saved locale data', async () => {
  const textManifest = parsePluginManifest({ ...manifest, application: { ...manifest.application!,
    settings: [...manifest.application!.settings, { key: 'heading', label: 'Heading', kind: 'text', maxLength: 160, default: '' }],
    messages: [...manifest.application!.messages, 'Heading'] } });
  const textSource = { ...stored, setting_key: 'plugin.text-analysis.setting.heading', source_site_id: null,
    primary_locale: 'en', value_kind: 'text', value_integer: null, value_text: 'Primary' };
  const missing = await readPluginApplicationSettings(sourceClient([textSource]).client, textManifest, context, 'bn');
  assert.equal(missing.values.heading, 'Primary'); assert.equal(missing.locale, 'bn'); assert.equal(missing.primary_locale, 'en');
  assert.deepEqual(missing.fields.heading, { source: 'network', primary_locale: 'en', translation_state: 'missing' });
  assert.deepEqual(missing.fields.word_limit, { source: 'default', primary_locale: null, translation_state: 'none' });
  const saved = await readPluginApplicationSettings(sourceClient([{ ...textSource, translation_locale: 'bn', translation_value_text: '' }]).client,
    textManifest, context, 'bn');
  assert.equal(saved.values.heading, ''); assert.equal(saved.fields.heading!.translation_state, 'saved');
  assert.notEqual(saved.revision, missing.revision);
  const savedSamePrimary = await readPluginApplicationSettings(sourceClient([{ ...textSource, translation_locale: 'bn', translation_value_text: 'Primary' }]).client,
    textManifest, context, 'bn');
  assert.equal(savedSamePrimary.values.heading, missing.values.heading); assert.notEqual(savedSamePrimary.revision, missing.revision);
  const primary = await readPluginApplicationSettings(sourceClient([textSource]).client, textManifest, context, 'en');
  assert.equal(primary.values.heading, missing.values.heading); assert.equal(primary.fields.heading!.translation_state, 'primary');
  assert.notEqual(primary.revision, missing.revision);
  const repeat = await readPluginApplicationSettings(sourceClient([textSource]).client, textManifest, context, 'bn');
  assert.equal(repeat.revision, missing.revision);
  assert.ok(Object.isFrozen(missing.fields)); assert.ok(Object.isFrozen(missing.fields.heading));
  for (const invalid of [{ ...textSource, translation_locale: 'fr', translation_value_text: 'Wrong locale' },
    { ...textSource, translation_locale: 'bn', translation_value_text: null },
    { ...textSource, translation_locale: null, translation_value_text: 'Orphaned value' }]) {
    await assert.rejects(readPluginApplicationSettings(sourceClient([invalid]).client, textManifest, context, 'bn'), PluginApplicationUnavailableError);
  }
  await assert.rejects(readPluginApplicationSettings(sourceClient([textSource]).client, textManifest, context, 'bn\n'), TypeError);
});
