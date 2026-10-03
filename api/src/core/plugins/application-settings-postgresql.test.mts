import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Client, type PoolClient } from 'pg';
import { parsePluginManifest, parseLanguageManifest } from '@platform/extensions';
import { applicationManifest } from './application-test-fixture.mts';
import { readPluginApplicationSettings, PluginApplicationUnavailableError, PluginApplicationConflictError, PostgreSQLPluginApplicationSettings, PluginSettingCapacityError } from './application-settings.ts';
import type { PluginTransactionRunner } from './types.ts';
import type { AdminRequestContext } from '../admin-control/types.ts';

test('restricted Setting source resolution honors signed keys, scope, source precedence, history and release retirement', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for Plugin Setting source acceptance.', timeout: 30_000,
}, async () => {
  const client = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000, statement_timeout: 5000, lock_timeout: 1000, idle_in_transaction_session_timeout: 10_000 });
  const suffix = randomUUID().replaceAll('-', '').slice(0, 20);
  const owner = `settings-read-${suffix}`;
  const manifest = parsePluginManifest(JSON.parse(JSON.stringify(applicationManifest).replaceAll('text-analysis', owner)));
  let connected = false; let point = 0;
  async function authority(platformAdmin: boolean, networkId = '', siteId = '', siteAdmin = false) {
    await client.query(`SELECT set_config('app.is_platform_admin', $1, TRUE), set_config('app.is_network_admin', 'false', TRUE),
      set_config('app.is_site_admin', $2, TRUE), set_config('app.network_id', $3, TRUE), set_config('app.site_id', $4, TRUE)`,
    [String(platformAdmin), String(siteAdmin), networkId, siteId]);
  }
  async function reject(sql: string, values: readonly unknown[], codes: readonly string[]) {
    const name = `settings_source_${++point}`; await client.query(`SAVEPOINT ${name}`);
    try { await assert.rejects(client.query(sql, [...values]), (error: unknown) => codes.includes((error as { code?: string }).code ?? '')); }
    finally { await client.query(`ROLLBACK TO SAVEPOINT ${name}`); await client.query(`RELEASE SAVEPOINT ${name}`); }
  }
  try {
    await client.connect(); connected = true; await client.query('BEGIN'); await client.query('SET LOCAL ROLE app_runtime'); await authority(true);
    const userId = (await client.query<{ id: string }>(`INSERT INTO users (email, display_name) VALUES ($1, 'Settings source') RETURNING id::TEXT`,
      [`settings-read-${suffix}@example.test`])).rows[0]!.id;
    const parentId = (await client.query<{ id: string }>(`INSERT INTO networks (name) VALUES ('Settings parent') RETURNING id::TEXT`)).rows[0]!.id;
    await client.query(`INSERT INTO sites (network_id, name, url, is_primary, status)
      VALUES ($1::BIGINT, 'Parent', $2, TRUE, 'public')`, [parentId, `https://settings-parent-${suffix}.example.test`]);
    const networkId = (await client.query<{ id: string }>(`INSERT INTO networks (name, parent_network_id)
      VALUES ('Settings child', $1::BIGINT) RETURNING id::TEXT`, [parentId])).rows[0]!.id;
    const sites = (await client.query<{ id: string }>(`INSERT INTO sites (network_id, name, url, is_primary, status)
      VALUES ($1::BIGINT, 'Own', $2, TRUE, 'public'), ($1::BIGINT, 'Other', $3, FALSE, 'public') RETURNING id::TEXT`,
    [networkId, `https://settings-own-${suffix}.example.test`, `https://settings-other-${suffix}.example.test`])).rows;
    const siteId = sites[0]!.id; const otherSiteId = sites[1]!.id;
    const releaseIdentity = BigInt(`0x${randomUUID().replaceAll('-', '').slice(0, 30)}`).toString();
    const artifactKey = `aa/${'a'.repeat(62)}`;
    await client.query('INSERT INTO plugin_installations (plugin_key, marketplace_slug) VALUES ($1, $1)', [owner]);
    await client.query(`INSERT INTO plugin_installation_releases (plugin_key, marketplace_release_id, version, artifact_object_key, artifact_sha256, manifest, state, installed_by_user_id, activated_at)
      VALUES ($1, $2, $3, $4, $5, $6::JSONB, 'active', $7::BIGINT, NOW())`, [owner, releaseIdentity, manifest.version, artifactKey, 'a'.repeat(64), JSON.stringify(manifest), userId]);
    const key = `plugin.${owner}.setting.word_limit`;
    await client.query(`INSERT INTO setting (network_id, site_id, setting_key, value_kind, value_integer)
      VALUES (NULL, NULL, $1, 'integer', 10), ($2::BIGINT, NULL, $1, 'integer', 20),
      ($3::BIGINT, NULL, $1, 'integer', 30), ($3::BIGINT, $4::BIGINT, $1, 'integer', 999)`, [key, parentId, networkId, otherSiteId]);
    const context = { tenant: { network_id: networkId, site_id: siteId }, actor: { userId } } as AdminRequestContext;
    const read = () => readPluginApplicationSettings(client as unknown as PoolClient, manifest, context);
    await authority(false, networkId, siteId, true);
    const nearest = await read(); assert.equal(nearest.values.word_limit, 30);
    await authority(true);
    await client.query(`INSERT INTO setting (network_id, site_id, setting_key, value_kind, value_integer)
      VALUES ($1::BIGINT, $2::BIGINT, $3, 'integer', 40)`, [networkId, siteId, key]);
    await authority(false, networkId, siteId, true);
    const own = await read(); assert.equal(own.values.word_limit, 40); assert.notEqual(own.revision, nearest.revision);
    await client.query(`UPDATE setting SET value_integer=41 WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND setting_key=$3`, [networkId, siteId, key]);
    await client.query(`UPDATE setting SET value_integer=40 WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND setting_key=$3`, [networkId, siteId, key]);
    const restored = await read(); assert.deepEqual(restored.values, own.values); assert.notEqual(restored.revision, own.revision);
    // The locale projection is exercised separately from the incomplete
    // language-specific HTTP/editor write and reset workflow.
    await authority(true);
    const headingKey = `plugin.${owner}.setting.heading`;
    await client.query(`UPDATE plugin_installation_releases SET manifest =
      jsonb_set(jsonb_set(manifest, '{application,settings}', manifest#>'{application,settings}' ||
        jsonb_build_array(jsonb_build_object('key', 'heading', 'label', 'Heading', 'kind', 'text', 'maxLength', 160, 'default', ''))),
        '{application,messages}', manifest#>'{application,messages}' || jsonb_build_array('Heading')) WHERE plugin_key = $1`, [owner]);
    const textSources = (await client.query<{ id: string; value_text: string }>(`
      INSERT INTO setting (network_id, site_id, setting_key, value_kind, value_text, primary_locale)
      VALUES (NULL, NULL, $1, 'text', 'Platform primary', 'en'),
        ($2::BIGINT, NULL, $1, 'text', 'Parent primary', 'en'),
        ($3::BIGINT, NULL, $1, 'text', 'Network primary', 'en'),
        ($3::BIGINT, $4::BIGINT, $1, 'text', 'Foreign primary', 'en') RETURNING id::TEXT, value_text`,
    [headingKey, parentId, networkId, otherSiteId])).rows;
    for (const row of textSources) await client.query(
      'INSERT INTO setting_text_translation (setting_id, locale, value_text) VALUES ($1::BIGINT, $2, $3)',
      [row.id, 'bn', row.value_text === 'Network primary' ? '' : row.value_text.replace('primary', 'saved')]);
    await client.query('SAVEPOINT primary_text_settings');
    try {
      const textManifest = parsePluginManifest({ ...manifest, application: { ...manifest.application!,
        settings: [...manifest.application!.settings, { key: 'heading', label: 'Heading', kind: 'text', maxLength: 160, default: '' }],
        messages: [...manifest.application!.messages, 'Heading'] } });
      const languageManifests = await Promise.all(['english', 'bangla'].map(async (key) => parseLanguageManifest(JSON.parse(
        await readFile(new URL(`../../../../languages/${key}/manifest.json`, import.meta.url), 'utf8')))));
      await client.query(`INSERT INTO languages (network_id, site_id, language_key, status)
        SELECT $1::BIGINT, $2::BIGINT, language_key, 'enabled' FROM unnest($3::TEXT[]) language_key
        ON CONFLICT (network_id, site_id, language_key) DO UPDATE SET status = 'enabled'`, [networkId, siteId, languageManifests.map(({ key }) => key)]);
      await client.query('DELETE FROM setting WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND setting_key=$3', [networkId, siteId, key]);
      let failHeading = false;
      let translationFailure: Error | undefined;
      const guarded = new Proxy(client as unknown as PoolClient, { get(target, property) {
        if (property !== 'query') return Reflect.get(target, property);
        return async (sql: string, values?: readonly unknown[]) => {
          if (failHeading && sql.includes('INSERT INTO setting') && values?.[2] === headingKey) throw new Error('controlled Setting storage failure');
          if (translationFailure && sql.includes('INSERT INTO setting_text_translation')) throw translationFailure;
          return client.query(sql, values ? [...values] : undefined);
        };
      } });
      const run: PluginTransactionRunner = async (scope, operation) => {
        const name = `setting_write_${++point}`;
        await client.query(`SAVEPOINT ${name}`);
        try {
          scope.signal?.throwIfAborted(); scope.assertActive?.();
          await authority(scope.platformAdmin === true, scope.networkId, scope.siteId, scope.siteAdmin === true);
          const result = await operation(guarded);
          scope.signal?.throwIfAborted(); scope.assertActive?.();
          await client.query(`RELEASE SAVEPOINT ${name}`); return result;
        } catch (error) { await client.query(`ROLLBACK TO SAVEPOINT ${name}`); await client.query(`RELEASE SAVEPOINT ${name}`); throw error; }
      };
      const activation = { enabled: async () => true, enabledKeys: async () => [owner] };
      const store = new PostgreSQLPluginApplicationSettings(activation, run, () => languageManifests);
      const initialText = await store.read(textManifest, context);
      assert.deepEqual(initialText.values, { word_limit: 30, heading: 'Network primary' });
      assert.deepEqual(initialText.fields.heading, { source: 'network', primary_locale: 'en', translation_state: 'primary' });
      const inheritedLocale = await store.read(textManifest, context, undefined, 'bn');
      assert.equal(inheritedLocale.values.heading, ''); assert.equal(inheritedLocale.fields.heading!.translation_state, 'saved');
      assert.equal(inheritedLocale.locale, 'bn'); assert.notEqual(inheritedLocale.revision, initialText.revision);
      await assert.rejects(store.read(textManifest, context, undefined, 'fr'), PluginApplicationUnavailableError);
      const savedText = await store.replace(textManifest, context, initialText.revision, { word_limit: 30, heading: 'Site authored 😀' });
      assert.equal(savedText.values.heading, 'Site authored 😀');
      const missingLocale = await store.read(textManifest, context, undefined, 'bn');
      assert.equal(missingLocale.values.heading, savedText.values.heading);
      assert.deepEqual(missingLocale.fields.heading, { source: 'site', primary_locale: 'en', translation_state: 'missing' });
      assert.equal((await client.query('SELECT id FROM setting WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND setting_key=$3', [networkId, siteId, key])).rowCount, 0);
      assert.deepEqual(await store.replace(textManifest, context, initialText.revision, savedText.values), savedText);
      const emptyText = await store.replace(textManifest, context, savedText.revision, { ...savedText.values, heading: '' });
      assert.equal(emptyText.values.heading, '');
      const textRow = async () => (await client.query<{ revision: string; primary_locale: string; value_text: string }>(
        'SELECT revision::TEXT, primary_locale, value_text FROM setting WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND setting_key=$3',
        [networkId, siteId, headingKey])).rows[0]!;
      const beforeNumberEdit = await textRow();
      const changedNumber = await store.replace(textManifest, context, emptyText.revision, { ...emptyText.values, word_limit: 31 });
      assert.deepEqual(await textRow(), beforeNumberEdit);
      await assert.rejects(store.replace(textManifest, context, initialText.revision, { ...changedNumber.values, heading: 'Stale' }), PluginApplicationConflictError);
      await authority(true);
      await client.query("UPDATE sites SET default_locale='bn' WHERE id=$1::BIGINT", [siteId]);
      const changedSiteLanguage = await store.read(textManifest, context);
      assert.equal(changedSiteLanguage.primary_locale, 'bn'); assert.notEqual(changedSiteLanguage.revision, changedNumber.revision);
      await assert.rejects(store.replace(textManifest, context, changedSiteLanguage.revision, { ...changedNumber.values, heading: 'Wrong primary identity' }), PluginApplicationConflictError);
      assert.deepEqual(await textRow(), beforeNumberEdit);
      await client.query('SAVEPOINT resource_primary_edit');
      try {
        const resourceEdit = await store.mutateField(textManifest, context, 'heading', { revision: changedSiteLanguage.revision, locale: null, action: 'override', value: 'Edited resource primary' });
        assert.equal(resourceEdit.primary_locale, 'bn'); assert.equal(resourceEdit.fields.heading!.primary_locale, 'en');
        assert.equal(resourceEdit.values.heading, 'Edited resource primary');
        assert.equal((await textRow()).primary_locale, 'en');
      } finally { await client.query('ROLLBACK TO SAVEPOINT resource_primary_edit'); await client.query('RELEASE SAVEPOINT resource_primary_edit'); }
      await client.query("UPDATE sites SET default_locale='en' WHERE id=$1::BIGINT", [siteId]);
      await client.query("UPDATE languages SET status='disabled' WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND language_key='english'", [networkId, siteId]);
      await assert.rejects(store.read(textManifest, context, undefined, 'en'), PluginApplicationUnavailableError);
      await assert.rejects(store.replace(textManifest, context, changedNumber.revision, { ...changedNumber.values, heading: 'Inactive language' }), PluginApplicationUnavailableError);
      await client.query("UPDATE languages SET status='enabled' WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND language_key='english'", [networkId, siteId]);
      const noLanguages = new PostgreSQLPluginApplicationSettings(activation, run);
      await assert.rejects(noLanguages.replace(textManifest, context, changedNumber.revision, { ...changedNumber.values, heading: 'Missing declaration' }), PluginApplicationUnavailableError);
      failHeading = true;
      await assert.rejects(store.replace(textManifest, context, changedNumber.revision, { word_limit: 32, heading: 'Retry' }), /controlled Setting storage failure/u);
      failHeading = false; assert.deepEqual((await store.read(textManifest, context)).values, changedNumber.values);
      const recoveredText = await store.replace(textManifest, context, changedNumber.revision, { word_limit: 32, heading: 'Retry' });
      assert.deepEqual(recoveredText.values, { word_limit: 32, heading: 'Retry' });
      const cancelled = new AbortController(); cancelled.abort(new Error('cancelled'));
      assert.throws(() => store.replace(textManifest, context, recoveredText.revision, { word_limit: 33, heading: 'Cancelled' }, cancelled.signal), /cancelled/u);
      assert.deepEqual((await store.read(textManifest, context)).values, recoveredText.values);
      const resetPrimary = await store.mutateField(textManifest, context, 'heading', { revision: recoveredText.revision, locale: null, action: 'reset', value: null });
      assert.equal(resetPrimary.values.heading, 'Network primary'); assert.equal(resetPrimary.values.word_limit, 32);
      assert.equal(resetPrimary.fields.heading!.source, 'network');
      const inheritedAgain = await store.read(textManifest, context, undefined, 'bn');
      await assert.rejects(store.mutateField(textManifest, context, 'heading', { revision: inheritedAgain.revision, locale: 'bn', action: 'override', value: 'Do not modify ancestor' }), PluginApplicationConflictError);
      assert.equal((await store.read(textManifest, context, undefined, 'bn')).revision, inheritedAgain.revision);
      const explicitLocal = await store.mutateField(textManifest, context, 'heading', { revision: resetPrimary.revision, locale: null, action: 'override', value: 'Network primary' });
      assert.equal(explicitLocal.values.heading, resetPrimary.values.heading); assert.equal(explicitLocal.fields.heading!.source, 'site');
      assert.notEqual(explicitLocal.revision, resetPrimary.revision);
      const localMissing = await store.read(textManifest, context, undefined, 'bn');
      assert.equal(localMissing.fields.heading!.translation_state, 'missing');
      for (const code of ['54000', '53100']) {
        translationFailure = Object.assign(new Error('controlled translation storage failure'), { code });
        await assert.rejects(store.mutateField(textManifest, context, 'heading', { revision: localMissing.revision, locale: 'bn', action: 'override', value: 'Not saved' }),
          code === '54000' ? PluginSettingCapacityError : /controlled translation storage failure/u);
        translationFailure = undefined;
        assert.equal((await store.read(textManifest, context, undefined, 'bn')).revision, localMissing.revision);
      }
      const translated = await store.mutateField(textManifest, context, 'heading', { revision: localMissing.revision, locale: 'bn', action: 'override', value: '' });
      assert.equal(translated.values.heading, ''); assert.equal(translated.fields.heading!.translation_state, 'saved');
      assert.notEqual(translated.revision, localMissing.revision);
      await assert.rejects(store.mutateField(textManifest, context, 'heading', { revision: localMissing.revision, locale: 'bn', action: 'override', value: '' }), PluginApplicationConflictError);
      const unchangedChild = await store.mutateField(textManifest, context, 'heading', { revision: translated.revision, locale: 'bn', action: 'override', value: '' });
      assert.equal(unchangedChild.revision, translated.revision);
      const childReset = await store.mutateField(textManifest, context, 'heading', { revision: unchangedChild.revision, locale: 'bn', action: 'reset', value: null });
      assert.equal(childReset.values.heading, 'Network primary'); assert.equal(childReset.fields.heading!.source, 'site');
      assert.equal(childReset.fields.heading!.translation_state, 'missing');
      const unchangedReset = await store.mutateField(textManifest, context, 'heading', { revision: childReset.revision, locale: 'bn', action: 'reset', value: null });
      assert.equal(unchangedReset.revision, childReset.revision);
      assert.throws(() => store.mutateField(textManifest, context, 'heading', { revision: childReset.revision, locale: 'bn', action: 'override', value: 'Cancelled' }, cancelled.signal), /cancelled/u);
      assert.throws(() => store.mutateField(textManifest, context, 'word_limit', { revision: childReset.revision, locale: 'bn', action: 'override', value: 20 }), TypeError);
      await assert.rejects(store.mutateField(textManifest, context, 'heading', { revision: childReset.revision, locale: 'fr', action: 'override', value: 'Inactive' }), PluginApplicationUnavailableError);
      const savedChild = await store.mutateField(textManifest, context, 'heading', { revision: childReset.revision, locale: 'bn', action: 'override', value: 'বাংলা' });
      assert.equal(savedChild.values.heading, 'বাংলা');
      const finalPrimary = await store.read(textManifest, context);
      await store.mutateField(textManifest, context, 'heading', { revision: finalPrimary.revision, locale: null, action: 'reset', value: null });
      const cascadeReset = await store.read(textManifest, context, undefined, 'bn');
      assert.equal(cascadeReset.fields.heading!.source, 'network'); assert.equal(cascadeReset.values.heading, '');
      assert.equal(cascadeReset.fields.heading!.translation_state, 'saved');
    } finally { await client.query('ROLLBACK TO SAVEPOINT primary_text_settings'); await client.query('RELEASE SAVEPOINT primary_text_settings'); }
    const localizedSql = 'SELECT * FROM effective_plugin_setting_sources($1::BIGINT, $2::BIGINT, $3, $4, $5::TEXT[], $6)';
    const localized = async (locale: string | null) => (await client.query<{ setting_id: string; setting_revision: string;
      source_network_id: string | null; source_site_id: string | null; primary_locale: string;
      value_text: string; translation_locale: string | null; translation_value_text: string | null }>(
      localizedSql, [networkId, siteId, owner, manifest.version, ['heading'], locale])).rows[0]!;
    await authority(false, networkId, siteId, true);
    const inheritedEmpty = await localized('bn');
    assert.equal(inheritedEmpty.value_text, 'Network primary'); assert.equal(inheritedEmpty.primary_locale, 'en');
    assert.equal(inheritedEmpty.translation_locale, 'bn'); assert.equal(inheritedEmpty.translation_value_text, '');
    assert.equal(inheritedEmpty.source_network_id, networkId); assert.equal(inheritedEmpty.source_site_id, null);
    const missingText = await localized('fr');
    assert.equal(missingText.value_text, 'Network primary'); assert.equal(missingText.translation_locale, null);
    assert.equal(missingText.translation_value_text, null);
    assert.equal((await localized('en')).translation_locale, null);
    assert.equal((await localized(null)).translation_value_text, null);
    assert.equal((await client.query('SELECT locale FROM setting_text_translation WHERE setting_id=$1::BIGINT', [inheritedEmpty.setting_id])).rowCount, 0);
    const ownTextId = (await client.query<{ id: string }>(`INSERT INTO setting
      (network_id, site_id, setting_key, value_kind, value_text, primary_locale)
      VALUES ($1::BIGINT, $2::BIGINT, $3, 'text', 'Site primary', 'en') RETURNING id::TEXT`, [networkId, siteId, headingKey])).rows[0]!.id;
    await client.query("INSERT INTO setting_text_translation (setting_id, locale, value_text) VALUES ($1::BIGINT, 'bn', 'Site saved')", [ownTextId]);
    const ownText = await localized('bn'); assert.equal(ownText.setting_id, ownTextId);
    assert.equal(ownText.translation_value_text, 'Site saved'); assert.equal(ownText.value_text, 'Site primary');
    await client.query("DELETE FROM setting_text_translation WHERE setting_id=$1::BIGINT AND locale='bn'", [ownTextId]);
    const resetText = await localized('bn'); assert.equal(resetText.translation_value_text, null);
    assert.equal(resetText.value_text, 'Site primary'); assert.notEqual(resetText.setting_revision, ownText.setting_revision);
    await client.query('DELETE FROM setting WHERE id=$1::BIGINT', [ownTextId]);
    assert.equal((await localized('bn')).translation_value_text, '');
    await authority(true);
    await client.query("DELETE FROM setting_text_translation WHERE setting_id=$1::BIGINT AND locale='bn'", [inheritedEmpty.setting_id]);
    await authority(false, networkId, siteId, true);
    const noAncestorCopy = await localized('bn'); assert.equal(noAncestorCopy.value_text, 'Network primary');
    assert.equal(noAncestorCopy.translation_value_text, null);
    await authority(true); await client.query('DELETE FROM setting WHERE id=$1::BIGINT', [inheritedEmpty.setting_id]);
    await authority(false, networkId, siteId, true);
    assert.equal((await localized('bn')).translation_value_text, 'Parent saved');
    await authority(true); await client.query('DELETE FROM setting WHERE network_id=$1::BIGINT AND site_id IS NULL AND setting_key=$2', [parentId, headingKey]);
    await authority(false, networkId, siteId, true);
    assert.equal((await localized('bn')).translation_value_text, 'Platform saved');
    const sourceSql = 'SELECT setting_key FROM effective_plugin_setting_sources($1::BIGINT, $2::BIGINT, $3, $4, $5::TEXT[], $6)';
    await reject(sourceSql, [networkId, otherSiteId, owner, manifest.version, ['word_limit'], null], ['42501']);
    await reject(sourceSql, [networkId, siteId, owner, manifest.version, ['undeclared'], null], ['23514']);
    await reject(sourceSql, [networkId, siteId, owner, '0.9.0', ['word_limit'], null], ['23514']);
    await reject(sourceSql, [networkId, siteId, owner, manifest.version, ['word_limit', 'word_limit'], null], ['23514']);
    for (const locale of ['bn\n', 'EN', 'bn-BD-extra', 'a'.repeat(1000)]) await reject(sourceSql,
      [networkId, siteId, owner, manifest.version, ['word_limit'], locale], ['23514']);
    await authority(false, networkId, siteId, false);
    await reject(sourceSql, [networkId, siteId, owner, manifest.version, ['word_limit'], null], ['42501']);
    await authority(true);
    await client.query('DELETE FROM setting WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND setting_key=$3', [networkId, siteId, key]);
    await client.query('DELETE FROM setting WHERE network_id=$1::BIGINT AND site_id IS NULL AND setting_key=$2', [networkId, key]);
    await authority(false, networkId, siteId, true); assert.equal((await read()).values.word_limit, 20);
    await authority(true); await client.query('DELETE FROM setting WHERE network_id=$1::BIGINT AND setting_key=$2', [parentId, key]);
    await authority(false, networkId, siteId, true); assert.equal((await read()).values.word_limit, 10);
    await authority(true); await client.query('UPDATE plugin_installation_releases SET state=\'retired\', retired_at=NOW() WHERE plugin_key=$1', [owner]);
    await authority(false, networkId, siteId, true);
    await reject(sourceSql, [networkId, siteId, owner, manifest.version, ['word_limit'], null], ['23514']);
    await authority(true);
    await client.query(`UPDATE plugin_installation_releases SET state='active', activated_at=NOW(), retired_at=NULL WHERE plugin_key=$1`, [owner]);
    // Use default-only values to prove release history matters even without
    // any Setting identity or source revision to change.
    await client.query('DELETE FROM setting WHERE setting_key=$1', [key]);
    await authority(false, networkId, siteId, true);
    const beforeReactivation = await read();
    const generationSql = 'SELECT plugin_application_generation($1, $2) AS generation';
    const generation = async () => (await client.query<{ generation: string | null }>(generationSql, [owner, manifest.version])).rows[0]!.generation;
    const originalGeneration = await generation(); assert.match(originalGeneration!, /^[1-9]\d*$/u);
    await authority(true);
    await client.query('UPDATE plugin_installation_releases SET updated_at=NOW() WHERE plugin_key=$1', [owner]);
    assert.equal(await generation(), originalGeneration);
    await reject('UPDATE plugin_installation_releases SET activation_generation=activation_generation+1 WHERE plugin_key=$1', [owner], ['23514']);
    await reject("SELECT nextval('plugin_activation_generation_seq')", [], ['42501']);
    await client.query("UPDATE plugin_installation_releases SET state='retired', retired_at=NOW() WHERE plugin_key=$1", [owner]);
    assert.equal(await generation(), null);
    await client.query('SAVEPOINT abandoned_activation');
    await client.query("UPDATE plugin_installation_releases SET state='active', activated_at=NOW(), retired_at=NULL WHERE plugin_key=$1", [owner]);
    const abandonedGeneration = await generation();
    await client.query('ROLLBACK TO SAVEPOINT abandoned_activation'); await client.query('RELEASE SAVEPOINT abandoned_activation');
    assert.equal(await generation(), null);
    await client.query("UPDATE plugin_installation_releases SET state='active', activated_at=NOW(), retired_at=NULL WHERE plugin_key=$1", [owner]);
    const newGeneration = await generation();
    assert.notEqual(newGeneration, originalGeneration); assert.notEqual(newGeneration, abandonedGeneration);
    assert.ok(BigInt(newGeneration!) > BigInt(abandonedGeneration!));
    await authority(false, networkId, siteId, true);
    const afterReactivation = await read();
    assert.deepEqual(afterReactivation.values, beforeReactivation.values); assert.notEqual(afterReactivation.revision, beforeReactivation.revision);
    assert.equal((await read()).revision, afterReactivation.revision);
    await authority(true);
    await client.query('UPDATE plugin_installations SET removal_requested_at=NOW() WHERE plugin_key=$1', [owner]);
    assert.equal(await generation(), null);
    await authority(false, networkId, siteId, true);
    await assert.rejects(read(), PluginApplicationUnavailableError);
  } finally { if (connected) await client.query('ROLLBACK').catch(() => {}); await client.end(); }
});
