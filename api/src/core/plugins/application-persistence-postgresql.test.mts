import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Client, type PoolClient } from 'pg';
import { parseLanguageManifest, parsePluginManifest, type PluginRecordSnapshot } from '@platform/extensions';
import { PluginRecordRepository, pluginRecordInput, PluginRecordCapacityError, type PluginRecordOperation } from './application-persistence.ts';
import { PluginApplicationConflictError, PluginApplicationUnavailableError } from './application-settings.ts';
import { applicationManifest } from './application-test-fixture.mts';
import type { AdminRequestContext } from '../admin-control/types.ts';
import { PluginApplicationBroker, PluginTaskRetiredError } from './application-broker.ts';

test('Plugin-owned PostgreSQL schema enforces tenancy, user scope, translations, replay, capacity and append-only migrations', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for Plugin record acceptance.', timeout: 30_000,
}, async () => {
  const client = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL,
    connectionTimeoutMillis: 5_000, statement_timeout: 5_000, lock_timeout: 1_000 });
  const suffix = randomUUID().replaceAll('-', '').slice(0, 20);
  const owner = `records-${suffix}`;
  const declaration = JSON.parse(JSON.stringify(applicationManifest).replaceAll('text-analysis', owner));
  const initialTable = declaration.persistence.migrations[0].changes[0].table;
  initialTable.key = 'entries';
  initialTable.columns = [{ key: 'note', kind: 'text', maxLength: 160, default: '', translatable: true },
    { key: 'count', kind: 'integer', minimum: 0, maximum: 100, default: 0 }];
  declaration.persistence.migrations[0].changes.push({ kind: 'createTable', table: { ...initialTable, key: 'private_entries', scope: 'user' } },
    { kind: 'createTable', table: { ...initialTable, key: 'retained_entries', removal: 'retain' } });
  const manifest = parsePluginManifest(declaration);
  const languages = await Promise.all(['english', 'bangla'].map(async (key) => parseLanguageManifest(JSON.parse(
    await readFile(new URL(`../../../../languages/${key}/manifest.json`, import.meta.url), 'utf8')))));
  await client.connect();
  let savepoint = 0;
  async function scoped<T>(context: AdminRequestContext | undefined, operation: () => Promise<T>): Promise<T> {
    const name = `record_case_${++savepoint}`;
    await client.query(`SAVEPOINT ${name}`);
    try {
      await client.query(`SELECT set_config('app.is_platform_admin', $1, true), set_config('app.is_network_admin', 'false', true),
        set_config('app.is_site_admin', 'false', true), set_config('app.task_worker', 'false', true),
        set_config('app.network_id', $2, true), set_config('app.site_id', $3, true), set_config('app.user_id', $4, true)`,
      [String(context === undefined), context?.tenant.network_id ?? '', context?.tenant.site_id ?? '', context?.actor.userId ?? '']);
      const result = await operation();
      await client.query(`RELEASE SAVEPOINT ${name}`); return result;
    } catch (error) { await client.query(`ROLLBACK TO SAVEPOINT ${name}`); await client.query(`RELEASE SAVEPOINT ${name}`); throw error; }
  }
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    const fixture = await scoped(undefined, async () => {
      const users = await client.query<{ id: string }>(`INSERT INTO users (email, display_name) VALUES ($1, 'Record audit'), ($2, 'Other actor') RETURNING id::TEXT`,
        [`records-${suffix}@example.test`, `records-other-${suffix}@example.test`]);
      const network = (await client.query<{ id: string }>(`INSERT INTO networks (name) VALUES ('Record audit') RETURNING id::TEXT`)).rows[0]!.id;
      const sites = await client.query<{ id: string }>(`INSERT INTO sites (network_id, name, url, is_primary, status) VALUES
        ($1::BIGINT, 'Record audit', $2, true, 'public'), ($1::BIGINT, 'Other Site', $3, false, 'public') RETURNING id::TEXT`,
      [network, `https://records-${suffix}.example.test`, `https://records-other-${suffix}.example.test`]);
      await client.query(`INSERT INTO languages (network_id, site_id, language_key, status)
        SELECT $1::BIGINT, site_id, language_key, 'enabled' FROM unnest($2::BIGINT[]) AS site_id CROSS JOIN unnest($3::TEXT[]) AS language_key`,
      [network, sites.rows.map(({ id }) => id), languages.map(({ key }) => key)]);
      const marketplace = BigInt(`0x${randomUUID().replaceAll('-', '').slice(0, 30)}`).toString();
      await client.query('INSERT INTO plugin_installations (plugin_key, marketplace_slug) VALUES ($1, $1)', [owner]);
      const release = (await client.query<{ id: string }>(`INSERT INTO plugin_installation_releases
        (plugin_key, marketplace_release_id, version, artifact_object_key, artifact_sha256, manifest, state, installed_by_user_id)
        VALUES ($1, $2, $3, $4, $5, $6::JSONB, 'staged', $7::BIGINT) RETURNING id::TEXT`,
      [owner, marketplace, manifest.version, `aa/${'a'.repeat(62)}`, 'a'.repeat(64), JSON.stringify(manifest), users.rows[0]!.id])).rows[0]!.id;
      await client.query('SELECT plugin_schema_apply($1::BIGINT)', [release]);
      await client.query('SELECT plugin_schema_apply($1::BIGINT)', [release]);
      const schema = (await client.query<{ name: string }>('SELECT plugin_schema_name($1) AS name', [owner])).rows[0]!.name;
      assert.match(schema, /^plugin_[a-f0-9]{56}$/u);
      return { network, site: sites.rows[0]!.id, otherSite: sites.rows[1]!.id, user: users.rows[0]!.id, otherUser: users.rows[1]!.id, release, schema };
    });
    const context = { tenant: { network_id: fixture.network, site_id: fixture.site }, actor: { userId: fixture.user } } as AdminRequestContext;
    const repository = new PluginRecordRepository({ PLUGIN_RECORD_CAPACITY: '2' });
    const command = randomUUID();
    const call = (service: PluginRecordOperation, input: unknown, identity?: string, scope = context, signal?: AbortSignal) =>
      scoped(scope, () => repository.execute(client as unknown as PoolClient, manifest, scope, service,
        pluginRecordInput(service, input, identity), languages, signal));
    const created = await call('plugin.records.create', { tableKey: 'entries', values: { note: 'Primary', count: 1 } }, command) as PluginRecordSnapshot;
    assert.deepEqual(created.translation_state, { note: 'primary' });
    assert.deepEqual(await call('plugin.records.create', { tableKey: 'entries', values: { note: 'Primary', count: 1 } }, command), created);
    await assert.rejects(() => call('plugin.records.create', { tableKey: 'entries', values: { note: 'Changed', count: 1 } }, command), PluginApplicationConflictError);
    const missing = await call('plugin.records.get', { tableKey: 'entries', id: created.id, locale: 'bn' }) as PluginRecordSnapshot;
    assert.deepEqual(missing.values, created.values); assert.deepEqual(missing.translation_state, { note: 'missing' });
    const translated = await call('plugin.records.translate', { tableKey: 'entries', id: created.id, revision: created.revision, locale: 'bn', fieldKey: 'note', value: 'বাংলা 😀' }) as PluginRecordSnapshot;
    assert.equal(translated.values.note, 'বাংলা 😀'); assert.equal(translated.translation_state.note, 'saved');
    assert.deepEqual(await call('plugin.records.translate', { tableKey: 'entries', id: created.id, revision: created.revision, locale: 'bn', fieldKey: 'note', value: 'বাংলা 😀' }), translated);
    await assert.rejects(() => call('plugin.records.translate', { tableKey: 'entries', id: created.id, revision: created.revision, locale: 'bn', fieldKey: 'note', value: 'Other' }), PluginApplicationConflictError);
    const reset = await call('plugin.records.reset', { tableKey: 'entries', id: created.id, revision: translated.revision, locale: 'bn', fieldKey: 'note' }) as PluginRecordSnapshot;
    assert.equal(reset.values.note, 'Primary'); assert.equal(reset.translation_state.note, 'missing');
    const replaced = await call('plugin.records.replace', { tableKey: 'entries', id: created.id, revision: reset.revision, values: { note: 'Edited', count: 2 } }) as PluginRecordSnapshot;
    assert.deepEqual(await call('plugin.records.replace', { tableKey: 'entries', id: created.id, revision: reset.revision, values: { note: 'Edited', count: 2 } }), replaced);
    await assert.rejects(() => call('plugin.records.get', { tableKey: 'entries', id: created.id }, undefined,
      { ...context, tenant: { ...context.tenant, site_id: fixture.otherSite } }), PluginApplicationUnavailableError);
    const userRecord = await call('plugin.records.create', { tableKey: 'private_entries', values: { note: 'Private', count: 1 } }, command) as PluginRecordSnapshot;
    await assert.rejects(() => call('plugin.records.get', { tableKey: 'private_entries', id: userRecord.id }, undefined,
      { ...context, actor: { userId: fixture.otherUser } }), PluginApplicationUnavailableError);
    const foreign = await call('plugin.records.create', { tableKey: 'entries', values: { note: 'Other Site', count: 1 } }, command,
      { ...context, tenant: { ...context.tenant, site_id: fixture.otherSite } }) as PluginRecordSnapshot;
    assert.notEqual(foreign.id, created.id);
    await call('plugin.records.create', { tableKey: 'entries', values: { note: 'Second', count: 2 } }, randomUUID());
    await assert.rejects(() => call('plugin.records.create', { tableKey: 'entries', values: { note: 'Full', count: 3 } }, randomUUID()), PluginRecordCapacityError);
    await call('plugin.records.delete', { tableKey: 'entries', id: created.id, revision: replaced.revision });
    assert.deepEqual(await call('plugin.records.delete', { tableKey: 'entries', id: created.id, revision: replaced.revision }), { deleted: true });
    await assert.rejects(() => call('plugin.records.create', { tableKey: 'entries', values: { note: 'Primary', count: 1 } }, command), PluginApplicationConflictError);
    const projected = await call('plugin.records.list', { tableKey: 'entries', fields: [], limit: 1 }) as { items: PluginRecordSnapshot[] };
    assert.equal(projected.items.length, 1); assert.deepEqual(projected.items[0]!.values, {});
    const aborted = new AbortController(); aborted.abort(new Error('Cancelled'));
    await assert.rejects(() => call('plugin.records.replace', { tableKey: 'private_entries', id: userRecord.id, revision: userRecord.revision, values: { note: 'Cancelled', count: 2 } }, undefined, context, aborted.signal), /Cancelled/u);
    const unchanged = await call('plugin.records.get', { tableKey: 'private_entries', id: userRecord.id }) as PluginRecordSnapshot;
    assert.equal(unchanged.values.note, 'Private');
    const retained = await call('plugin.records.create', { tableKey: 'retained_entries', values: { note: 'Retained', count: 1 } }, randomUUID()) as PluginRecordSnapshot;
    await scoped(undefined, async () => {
      const upgrade = parsePluginManifest({ ...declaration, version: '1.1.0', persistence: {
        ...declaration.persistence, migrations: [...declaration.persistence.migrations,
          { id: `${owner}.upgrade`, changes: [{ kind: 'addColumns', tableKey: 'entries', columns: [
            { key: 'level', kind: 'integer', minimum: 0, maximum: 10, default: 1 } ] }] }] } });
      const releaseFor = async (candidate: typeof manifest) => {
        await client.query("UPDATE plugin_installation_releases SET state = 'retired', retired_at = NOW() WHERE plugin_key = $1 AND state = 'staged'", [owner]);
        return (await client.query<{ id: string }>(`INSERT INTO plugin_installation_releases
          (plugin_key, marketplace_release_id, version, artifact_object_key, artifact_sha256, manifest, state, installed_by_user_id)
          VALUES ($1, $2, $3, $4, $5, $6::JSONB, 'staged', $7::BIGINT) RETURNING id::TEXT`,
        [owner, BigInt(`0x${randomUUID().replaceAll('-', '').slice(0, 30)}`).toString(), candidate.version,
          `aa/${'a'.repeat(62)}`, 'a'.repeat(64), JSON.stringify(candidate), fixture.user])).rows[0]!.id;
      };
      const upgraded = await releaseFor(upgrade);
      await client.query('SELECT plugin_schema_apply($1::BIGINT)', [upgraded]);
      assert.equal((await client.query(`SELECT level FROM "${fixture.schema}"."entries" LIMIT 1`)).rows[0]!.level, '1');
      await client.query('SELECT plugin_schema_apply($1::BIGINT)', [fixture.release]);
      assert.equal((await client.query('SELECT migration_id FROM plugin_schema_migrations WHERE plugin_key = $1', [owner])).rowCount, 2);
      // Append-only rollback keeps additive columns. Removing or mutating the
      // applied prefix fails transactionally, including staged release writes.
      const drifted = JSON.parse(JSON.stringify(upgrade));
      drifted.version = '1.2.0'; drifted.persistence.migrations[0].changes[0].table.columns[0].maxLength = 161;
      await assert.rejects(() => scoped(undefined, async () => {
        const drift = await releaseFor(parsePluginManifest(drifted));
        await client.query('SELECT plugin_schema_apply($1::BIGINT)', [drift]);
      }), /declaration drift/u);
      const removed = { ...declaration, version: '1.3.0' }; delete removed.persistence;
      removed.runtime = { ...removed.runtime, services: removed.runtime.services.filter((service: string) => !service.startsWith('plugin.records.')) };
      await assert.rejects(() => scoped(undefined, async () => {
        const missing = await releaseFor(parsePluginManifest(removed));
        await client.query('SELECT plugin_schema_apply($1::BIGINT)', [missing]);
      }), /prefix was removed/u);
    });
    // Exercise forced RLS and physical constraints directly under ordinary
    // runtime authority; helper validation cannot stand in for database proof.
    const relation = `"${fixture.schema}"."private_entries"`;
    await scoped({ ...context, actor: { userId: fixture.otherUser } }, async () => {
      assert.equal((await client.query(`SELECT id FROM ${relation} WHERE id = $1::UUID`, [userRecord.id])).rowCount, 0);
    });
    await assert.rejects(() => scoped(context, async () => { await client.query(`UPDATE ${relation} SET site_id = $1::BIGINT WHERE id = $2::UUID`, [fixture.otherSite, userRecord.id]); }),
      (error: unknown) => ['23514', '42501'].includes((error as { code: string }).code));
    await assert.rejects(() => scoped(context, async () => { await client.query(`UPDATE ${relation} SET count = 101 WHERE id = $1::UUID`, [userRecord.id]); }),
      (error: unknown) => (error as { code: string }).code === '23514');
    let beforeRemovalGeneration: string | null = null;
    await scoped(undefined, async () => {
      const policies = await client.query<{ forced: boolean }>(`SELECT relforcerowsecurity AS forced FROM pg_class JOIN pg_namespace ON pg_namespace.oid = relnamespace
        WHERE nspname = $1 AND relname IN ('entries', 'private_entries', 'entries_translations', 'private_entries_translations')`, [fixture.schema]);
      assert.equal(policies.rows.length, 4); assert.ok(policies.rows.every(({ forced }) => forced));
      const ledger = await client.query('SELECT migration_id FROM plugin_schema_migrations WHERE plugin_key = $1', [owner]);
      assert.equal(ledger.rowCount, 2);
      await client.query("UPDATE plugin_installation_releases SET state = 'active', activated_at = NOW(), retired_at = NULL WHERE id = $1::BIGINT", [fixture.release]);
      beforeRemovalGeneration = (await client.query<{ generation: string }>(
        'SELECT plugin_application_generation($1, $2) AS generation', [owner, manifest.version])).rows[0]!.generation;
      assert.match(beforeRemovalGeneration, /^[1-9]\d*$/u);
      await client.query('UPDATE plugin_installations SET removal_requested_at = NOW() WHERE plugin_key = $1', [owner]);
      assert.equal((await client.query<{ complete: boolean }>('SELECT plugin_schema_cleanup($1, 1) AS complete', [owner])).rows[0]!.complete, false);
      for (let batch = 0; batch < 8; batch += 1) if ((await client.query<{ complete: boolean }>('SELECT plugin_schema_cleanup($1, 1) AS complete', [owner])).rows[0]!.complete) break;
      assert.equal((await client.query(`SELECT id FROM "${fixture.schema}"."entries"`)).rowCount, 0);
      assert.equal((await client.query(`SELECT id FROM "${fixture.schema}"."retained_entries" WHERE id = $1::UUID`, [retained.id])).rowCount, 1);
    });
    const makeBroker = () => new PluginApplicationBroker({ enabled: async () => true, enabledKeys: async () => [owner] },
      async (transaction, operation) => scoped(context, async () => {
        transaction.signal?.throwIfAborted(); transaction.assertActive?.();
        const result = await operation(client as unknown as PoolClient);
        transaction.signal?.throwIfAborted(); transaction.assertActive?.(); return result;
      }), { PLUGIN_RECORD_CAPACITY: '2' }, {
        authorization: { allowed: async () => true }, languageManifests: () => languages,
      });
    const broker = makeBroker();
    const replayInput = { tableKey: 'entries', values: { note: 'Primary', count: 1 } };
    await assert.rejects(broker.call(manifest, context, 'plugin.records.create', replayInput, undefined, beforeRemovalGeneration!, command), PluginTaskRetiredError);
    const afterReactivation = await scoped(undefined, async () => {
      await client.query('UPDATE plugin_installations SET removal_requested_at = NULL WHERE plugin_key = $1', [owner]);
      await client.query("UPDATE plugin_installation_releases SET state = 'retired', activated_at = NULL, retired_at = NOW() WHERE id = $1::BIGINT", [fixture.release]);
      await client.query("UPDATE plugin_installation_releases SET state = 'active', activated_at = NOW(), retired_at = NULL WHERE id = $1::BIGINT", [fixture.release]);
      return (await client.query<{ generation: string }>('SELECT plugin_application_generation($1, $2) AS generation', [owner, manifest.version])).rows[0]!.generation;
    });
    assert.notEqual(afterReactivation, beforeRemovalGeneration);
    assert.equal((await broker.recordDescriptor(manifest, context, 'entries')).activation_generation, afterReactivation);
    await assert.rejects(broker.call(manifest, context, 'plugin.records.create', replayInput, undefined, beforeRemovalGeneration!, command), PluginTaskRetiredError);
    assert.equal((await call('plugin.records.list', { tableKey: 'entries' }) as { items: unknown[] }).items.length, 0);
    const recovered = await broker.call(manifest, context, 'plugin.records.create', replayInput, undefined, afterReactivation, command);
    assert.deepEqual(await makeBroker().call(manifest, context, 'plugin.records.create', replayInput, undefined, afterReactivation, command), recovered);
    await assert.rejects(broker.call(manifest, context, 'plugin.records.get', { tableKey: 'retained_entries', id: retained.id },
      undefined, beforeRemovalGeneration!), PluginTaskRetiredError);
    assert.equal((await broker.call(manifest, context, 'plugin.records.get', { tableKey: 'retained_entries', id: retained.id },
      undefined, afterReactivation) as PluginRecordSnapshot).id, retained.id);
  } finally {
    await client.query('ROLLBACK').catch(() => undefined); await client.end();
  }
});
