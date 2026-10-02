import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';

const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
const unavailable = process.env.DATABASE_URL ? false : 'DATABASE_URL is required for Setting language acceptance.';
const clientOptions = { connectionString, connectionTimeoutMillis: 5000, statement_timeout: 5000,
  lock_timeout: 3000, idle_in_transaction_session_timeout: 10_000 };

async function authority(client: Client, networkId = '', siteId = '', platformAdmin = false, siteAdmin = true) {
  await client.query(`SELECT set_config('app.is_platform_admin', $1, TRUE), set_config('app.is_network_admin', 'false', TRUE),
    set_config('app.is_site_admin', $2, TRUE), set_config('app.network_id', $3, TRUE), set_config('app.site_id', $4, TRUE)`,
  [String(platformAdmin), String(siteAdmin), networkId, siteId]);
}
async function fixture(client: Client) {
  const suffix = randomUUID().replaceAll('-', '');
  const networkId = (await client.query<{ id: string }>("INSERT INTO networks (name) VALUES ('Setting languages') RETURNING id::TEXT")).rows[0]!.id;
  const sites = (await client.query<{ id: string }>(`INSERT INTO sites (network_id, name, url, is_primary, status)
    VALUES ($1::BIGINT, 'Source', $2, TRUE, 'public'), ($1::BIGINT, 'Foreign', $3, FALSE, 'public') RETURNING id::TEXT`,
  [networkId, `https://settings-${suffix}.example.test`, `https://settings-foreign-${suffix}.example.test`])).rows;
  const siteId = sites[0]!.id;
  const settingId = (await client.query<{ id: string }>(`INSERT INTO setting (network_id, site_id, setting_key, value_kind, value_text, primary_locale)
    VALUES ($1::BIGINT, $2::BIGINT, 'plugin.language-audit.setting.greeting', 'text', 'Primary value', 'en') RETURNING id::TEXT`,
  [networkId, siteId])).rows[0]!.id;
  return { networkId, siteId, foreignSiteId: sites[1]!.id, settingId };
}

test('Setting language children retain primary identity, global revision, exact-scope RLS, replay and bounded removal', {
  skip: unavailable, timeout: 30_000,
}, async () => {
  const client = new Client(clientOptions); let connected = false;
  let point = 0;
  async function failure(operation: () => Promise<unknown>, codes: readonly string[]) {
    const name = `setting_language_${++point}`;
    await client.query(`SAVEPOINT ${name}`);
    try { await assert.rejects(operation(), (error: unknown) => codes.includes((error as { code?: string }).code ?? '')); }
    finally { await client.query(`ROLLBACK TO SAVEPOINT ${name}`); await client.query(`RELEASE SAVEPOINT ${name}`); }
  }
  try {
    await client.connect(); connected = true;
    await client.query('BEGIN'); await client.query('SET LOCAL ROLE app_runtime'); await authority(client, '', '', true);
    const item = await fixture(client); await authority(client, item.networkId, item.siteId);
    const read = async () => (await client.query<{ revision: string; value_text: string; primary_locale: string }>(
      'SELECT revision::TEXT, value_text, primary_locale FROM setting WHERE id=$1::BIGINT', [item.settingId])).rows[0]!;
    assert.equal((await read()).revision, '1');
    await client.query(`INSERT INTO setting_text_translation (setting_id, locale, value_text) VALUES ($1::BIGINT, 'bn', 'বাংলা 😀')`, [item.settingId]);
    const saved = await read(); assert.equal(saved.revision, '2'); assert.equal(saved.value_text, 'Primary value');
    await client.query(`INSERT INTO setting_text_translation (setting_id, locale, value_text) VALUES ($1::BIGINT, 'bn', 'বাংলা 😀')
      ON CONFLICT (setting_id, locale) DO UPDATE SET value_text=EXCLUDED.value_text`, [item.settingId]);
    assert.equal((await read()).revision, saved.revision, 'an exact retry does not advance the resource revision');
    await client.query(`UPDATE setting_text_translation SET value_text='' WHERE setting_id=$1::BIGINT AND locale='bn'`, [item.settingId]);
    assert.equal((await read()).revision, '3');
    assert.equal((await client.query<{ value_text: string }>('SELECT value_text FROM setting_text_translation WHERE setting_id=$1::BIGINT', [item.settingId])).rows[0]!.value_text, '');
    await failure(() => client.query(`UPDATE setting SET primary_locale='fr' WHERE id=$1::BIGINT`, [item.settingId]), ['23514']);
    await failure(() => client.query(`UPDATE setting SET primary_locale=NULL WHERE id=$1::BIGINT`, [item.settingId]), ['23514']);
    await failure(() => client.query(`UPDATE setting_text_translation SET locale='fr' WHERE setting_id=$1::BIGINT`, [item.settingId]), ['23514']);
    await failure(() => client.query(`INSERT INTO setting_text_translation VALUES ($1::BIGINT, 'en', 'Primary overwrite')`, [item.settingId]), ['23514']);
    await failure(() => client.query(`INSERT INTO setting_text_translation VALUES ($1::BIGINT, 'fr', repeat('x', 32769))`, [item.settingId]), ['23514']);
    const numeric = (await client.query<{ id: string }>(`INSERT INTO setting (network_id, site_id, setting_key, value_kind, value_integer)
      VALUES ($1::BIGINT, $2::BIGINT, 'plugin.language-audit.setting.limit', 'integer', 1) RETURNING id::TEXT`, [item.networkId, item.siteId])).rows[0]!.id;
    await failure(() => client.query(`INSERT INTO setting_text_translation VALUES ($1::BIGINT, 'fr', 'Invalid type')`, [numeric]), ['23514']);
    await failure(() => client.query(`INSERT INTO setting_text_translation VALUES (9223372036854775807, 'fr', 'Missing source')`), ['23514']);
    await authority(client, item.networkId, item.foreignSiteId);
    assert.equal((await client.query('SELECT 1 FROM setting_text_translation WHERE setting_id=$1::BIGINT', [item.settingId])).rowCount, 0);
    assert.equal((await client.query("UPDATE setting_text_translation SET value_text='Foreign' WHERE setting_id=$1::BIGINT", [item.settingId])).rowCount, 0);
    await failure(() => client.query(`INSERT INTO setting_text_translation VALUES ($1::BIGINT, 'fr', 'Foreign')`, [item.settingId]), ['23514', '42501']);
    await authority(client, item.networkId, item.siteId, false, false);
    assert.equal((await client.query('SELECT 1 FROM setting_text_translation WHERE setting_id=$1::BIGINT', [item.settingId])).rowCount, 0);
    await authority(client, item.networkId, item.siteId);
    await client.query('DELETE FROM setting_text_translation WHERE setting_id=$1::BIGINT', [item.settingId]);
    assert.equal((await read()).revision, '4');
    await client.query('DELETE FROM setting_text_translation WHERE setting_id=$1::BIGINT', [item.settingId]);
    assert.equal((await read()).revision, '4', 'repeating an already completed reset is a no-op');
    await client.query(`INSERT INTO setting_text_translation (setting_id, locale, value_text)
      SELECT $1::BIGINT, chr(97 + (item / 26)) || chr(97 + (item % 26)), 'Override' FROM generate_series(0, 99) item`, [item.settingId]);
    assert.equal((await read()).revision, '5', 'one statement advances each parent once');
    await failure(() => client.query(`INSERT INTO setting_text_translation VALUES ($1::BIGINT, 'ea', 'Full')`, [item.settingId]), ['54000']);
    await client.query(`INSERT INTO setting_text_translation VALUES ($1::BIGINT, 'aa', 'Updated')
      ON CONFLICT (setting_id, locale) DO UPDATE SET value_text=EXCLUDED.value_text`, [item.settingId]);
    assert.equal((await read()).revision, '6');
    await client.query(`UPDATE setting SET value_text='Updated primary' WHERE id=$1::BIGINT`, [item.settingId]);
    assert.equal((await read()).revision, '7');
    assert.equal((await read()).primary_locale, 'en');
    assert.equal((await client.query<{ value_text: string }>(`SELECT value_text FROM setting_text_translation WHERE setting_id=$1::BIGINT AND locale='aa'`, [item.settingId])).rows[0]!.value_text, 'Updated');
    await client.query('DELETE FROM setting WHERE id=$1::BIGINT', [item.settingId]);
    assert.equal((await client.query('SELECT 1 FROM setting_text_translation WHERE setting_id=$1::BIGINT', [item.settingId])).rowCount, 0);
    const forced = await client.query<{ relforcerowsecurity: boolean }>(`SELECT relforcerowsecurity FROM pg_class WHERE oid='setting_text_translation'::regclass`);
    assert.equal(forced.rows[0]!.relforcerowsecurity, true);
  } finally { if (connected) await client.query('ROLLBACK').catch(() => {}); await client.end(); }
});

test('simultaneous Setting locale writers serialize the final capacity slot and recover after the losing transaction', {
  skip: unavailable, timeout: 30_000,
}, async () => {
  const setup = new Client(clientOptions); const first = new Client(clientOptions); const second = new Client(clientOptions);
  let item: { networkId: string; siteId: string; settingId: string; settingKey: string } | undefined;
  const connected = new Set<Client>();
  try {
    await setup.connect(); connected.add(setup); await setup.query('BEGIN'); await setup.query('SET LOCAL ROLE app_runtime'); await authority(setup, '', '', true);
    const scope = (await setup.query<{ networkId: string; siteId: string }>(`
      SELECT network.id::TEXT AS "networkId", site.id::TEXT AS "siteId"
      FROM sites site JOIN networks network ON network.id=site.network_id
      WHERE site.status IN ('public', 'private') AND network.status='active'
      ORDER BY network.id, site.id LIMIT 1 FOR SHARE OF site, network`)).rows[0];
    assert.ok(scope, 'A seeded available Site is required for the concurrency acceptance fixture.');
    const settingKey = `plugin.language-audit.setting.concurrent_${randomUUID().replaceAll('-', '')}`;
    const settingId = (await setup.query<{ id: string }>(`
      INSERT INTO setting (network_id, site_id, setting_key, value_kind, value_text, primary_locale)
      VALUES ($1::BIGINT, $2::BIGINT, $3, 'text', 'Primary value', 'en') RETURNING id::TEXT`,
    [scope.networkId, scope.siteId, settingKey])).rows[0]!.id;
    item = { ...scope, settingId, settingKey };
    await setup.query(`INSERT INTO setting_text_translation (setting_id, locale, value_text)
      SELECT $1::BIGINT, chr(97 + (item / 26)) || chr(97 + (item % 26)), 'Override' FROM generate_series(0, 98) item`, [item.settingId]);
    await setup.query('COMMIT');
    for (const client of [first, second]) {
      await client.connect(); connected.add(client); await client.query('BEGIN'); await client.query('SET LOCAL ROLE app_runtime'); await authority(client, item.networkId, item.siteId);
    }
    await first.query(`INSERT INTO setting_text_translation VALUES ($1::BIGINT, 'ea', 'Winner')`, [item.settingId]);
    const pid = (await second.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
    const waiting = second.query(`INSERT INTO setting_text_translation VALUES ($1::BIGINT, 'eb', 'Loser')`, [item.settingId])
      .then(() => undefined, (error: unknown) => error as { code?: string });
    let locked = false;
    for (let attempt = 0; attempt < 100 && !locked; attempt += 1) {
      locked = (await setup.query(`SELECT 1 FROM pg_stat_activity WHERE pid=$1 AND wait_event_type='Lock'`, [pid])).rowCount === 1;
      if (!locked) await new Promise<void>((resolve) => setTimeout(resolve, 20));
    }
    assert.equal(locked, true, 'the second writer must wait for the canonical parent lock');
    await first.query('COMMIT'); assert.equal((await waiting)?.code, '54000'); await second.query('ROLLBACK');
    await setup.query('BEGIN'); await setup.query('SET LOCAL ROLE app_runtime'); await authority(setup, item.networkId, item.siteId);
    assert.equal((await setup.query<{ count: number }>('SELECT COUNT(*)::INTEGER AS count FROM setting_text_translation WHERE setting_id=$1::BIGINT', [item.settingId])).rows[0]!.count, 100);
    await setup.query(`DELETE FROM setting_text_translation WHERE setting_id=$1::BIGINT AND locale='aa'`, [item.settingId]);
    await setup.query(`INSERT INTO setting_text_translation VALUES ($1::BIGINT, 'eb', 'Recovered')`, [item.settingId]); await setup.query('COMMIT');
  } finally {
    await Promise.allSettled([first, second].filter((client) => connected.has(client)).map((client) => client.query('ROLLBACK')));
    await Promise.allSettled([first.end(), second.end()]);
    if (connected.has(setup)) await setup.query('ROLLBACK').catch(() => {});
    await setup.end();
    if (item) {
      const cleanup = new Client(clientOptions);
      try {
        await cleanup.connect(); await cleanup.query('BEGIN'); await cleanup.query('SET LOCAL ROLE app_runtime'); await authority(cleanup, '', '', true);
        // Primary Sites are permanent. Delete only this test's Setting, with
        // locale cleanup through its existing cascading resource identity.
        // This is also safe after an uncertain setup COMMIT or prior rollback.
        await cleanup.query('DELETE FROM setting WHERE id=$1::BIGINT AND setting_key=$2 AND network_id=$3::BIGINT AND site_id=$4::BIGINT',
          [item.settingId, item.settingKey, item.networkId, item.siteId]);
        await cleanup.query('COMMIT');
      } finally { await cleanup.end(); }
    }
  }
});
