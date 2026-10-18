import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import { parseBlockMetadata } from '@platform/extensions/block-metadata';

const enabled = Boolean(process.env.DATABASE_URL) && process.env.PLATFORM_BLOCK_METADATA_TEST_DISPOSABLE === '1';

test('block metadata upgrades retained snapshots atomically and keeps forced tenant isolation', {
  skip: enabled ? false : 'DATABASE_URL and PLATFORM_BLOCK_METADATA_TEST_DISPOSABLE=1 are required for a fresh disposable database.',
  timeout: 120_000,
}, async () => {
  const fixture = await openPostgreSQLTestDatabase();
  const { owner, runtime } = fixture;
  const failures: Error[] = [];
  owner.on('error', error => failures.push(error)); runtime.on('error', error => failures.push(error));
  try {
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.is_platform_admin','true',true)");
    // Reconstruct the pre-104 shape only inside this disposable transaction.
    await owner.query(`DROP FUNCTION IF EXISTS block_condition_source(BIGINT,TEXT[]);
      DROP FUNCTION IF EXISTS published_block_patterns(BIGINT,UUID[]);
      DROP TABLE IF EXISTS block_note, block_authoring_command, block_pattern_revision, block_pattern CASCADE;
      ALTER TABLE page_block DROP CONSTRAINT IF EXISTS page_block_pattern_reference, DROP CONSTRAINT IF EXISTS page_block_pattern_required;
      ALTER TABLE page_block DROP COLUMN IF EXISTS pattern_id;
      ALTER TABLE post_revision DROP CONSTRAINT post_revision_block_metadata_valid;
      ALTER TABLE post_autosave DROP CONSTRAINT post_autosave_block_metadata_valid;
      ALTER TABLE page_block DROP CONSTRAINT page_block_metadata_valid, DROP COLUMN metadata_json;
      DROP FUNCTION app_post_snapshot_block_metadata_valid(JSONB);
      DROP FUNCTION app_snapshot_block_valid(JSONB);
      DROP FUNCTION app_block_metadata_valid(JSONB)`);
    const suffix = randomUUID().replaceAll('-', '');
    const networks = (await owner.query<{ id: string }>("INSERT INTO networks(name) VALUES('Metadata owner'),('Metadata foreign') RETURNING id::TEXT")).rows;
    const sites = (await owner.query<{ id: string; network_id: string }>(`INSERT INTO sites(network_id,name,url,is_primary,status)
      VALUES($1,'Metadata owner',$2,true,'public'),($3,'Metadata foreign',$4,true,'public') RETURNING id::TEXT,network_id::TEXT`,
    [networks[0]!.id, `https://metadata-${suffix}.test`, networks[1]!.id, `https://metadata-foreign-${suffix}.test`])).rows;
    const user = (await owner.query<{ id: string }>("INSERT INTO users(email,display_name) VALUES($1,'Metadata author') RETURNING id::TEXT", [`metadata-${suffix}@example.test`])).rows[0]!.id;
    const posts: string[] = [];
    for (const site of sites) posts.push((await owner.query<{ id: string }>(`INSERT INTO post(network_id,site_id,author_user_id,post_type,locale,title,slug)
      VALUES($1,$2,$3,'page','en','Retained Page','retained') RETURNING id::TEXT`, [site.network_id, site.id, user])).rows[0]!.id);
    const revision = 'A'.repeat(43), baseRevision = 'B'.repeat(43);
    const oldNodes = [
      { client_id: 'child', parent_client_id: 'parent', block_type: 'missing.plugin', sort_order: 0, content: { opaque: { retained: true } } },
      { client_id: 'parent', parent_client_id: null, block_type: 'core.group', sort_order: 1, content: { title: 'Original' }, metadata: { name: 'Retained group' } },
    ];
    const oldSnapshot = { title: 'Original', revision: baseRevision, blocks: { revision, blocks: oldNodes } };
    const date = '2026-01-02T03:04:05.000Z';
    for (let index = 0; index < sites.length; index++) {
      const site = sites[index]!;
      for (const snapshot of [oldSnapshot, { title: 'Markdown only', revision: baseRevision }, { ...oldSnapshot, blocks: { revision, blocks: [] } }]) {
        await owner.query(`INSERT INTO post_revision(network_id,site_id,post_id,author_user_id,snapshot,created_at)
          VALUES($1,$2,$3,$4,$5::JSONB,$6)`, [site.network_id, site.id, posts[index], user, JSON.stringify(snapshot), date]);
      }
      await owner.query(`INSERT INTO post_autosave(network_id,site_id,post_id,author_user_id,base_revision,snapshot,updated_at)
        VALUES($1,$2,$3,$4,$5,$6::JSONB,$7)`, [site.network_id, site.id, posts[index], user, baseRevision, JSON.stringify(oldSnapshot), date]);
      await owner.query(`INSERT INTO page_block(network_id,site_id,post_id,client_id,block_type,sort_order,content_json,updated_at)
        VALUES($1,$2,$3,'live','core.text',0,'{"text":"Retained"}',$4)`, [site.network_id, site.id, posts[index], date]);
    }
    const beforeRevisions = (await owner.query('SELECT id::TEXT,network_id::TEXT,site_id::TEXT,post_id::TEXT,author_user_id::TEXT,snapshot,created_at FROM post_revision ORDER BY id')).rows;
    const beforeAutosaves = (await owner.query('SELECT post_id::TEXT,network_id::TEXT,site_id::TEXT,author_user_id::TEXT,base_revision,snapshot,updated_at FROM post_autosave ORDER BY post_id')).rows;
    const beforeBlocks = (await owner.query('SELECT id::TEXT,content_json,updated_at FROM page_block ORDER BY id')).rows;
    const migration = (await readFile(new URL('../../../db/migrations/00104_block_metadata.sql', import.meta.url), 'utf8')).split('-- +migrate Down')[0]!;
    const bad = { ...oldSnapshot, blocks: { revision, blocks: [{ ...oldNodes[0]!, metadata: { lock: { move: true } } }] } };
    const badId = (await owner.query<{ id: string }>(`INSERT INTO post_revision(network_id,site_id,post_id,author_user_id,snapshot)
      VALUES($1,$2,$3,$4,$5::JSONB) RETURNING id::TEXT`, [sites[0]!.network_id, sites[0]!.id, posts[0], user, JSON.stringify(bad)])).rows[0]!.id;
    const { parent_client_id: _parent, ...missingParent } = oldNodes[0]!;
    const malformedNodes = [bad.blocks.blocks[0], missingParent, { ...oldNodes[0], notes: 'Unowned data' },
      { ...oldNodes[0], content: [] }, { ...oldNodes[0], sort_order: '0' }, { ...oldNodes[0], client_id: 'invalid id' }, { ...oldNodes[0], block_type: '<script>' }];
    for (const node of malformedNodes) {
      await owner.query('UPDATE post_revision SET snapshot=$1::JSONB WHERE id=$2', [JSON.stringify({ ...oldSnapshot, blocks: { revision, blocks: [node] } }), badId]);
      await owner.query('SAVEPOINT malformed_upgrade');
      await assert.rejects(owner.query(migration), /malformed block or metadata.*repair the retained snapshot/u);
      await owner.query('ROLLBACK TO SAVEPOINT malformed_upgrade');
      await owner.query('RELEASE SAVEPOINT malformed_upgrade');
      assert.equal((await owner.query("SELECT 1 FROM information_schema.columns WHERE table_name='page_block' AND column_name='metadata_json'")).rowCount, 0);
    }
    await owner.query('DELETE FROM post_revision WHERE id=$1', [badId]);
    await owner.query("SELECT set_config('app.is_platform_admin','false',true)");
    await owner.query(migration);
    assert.equal((await owner.query("SELECT current_setting('app.is_platform_admin') AS value")).rows[0]!.value, 'false');
    await owner.query("SELECT set_config('app.is_platform_admin','true',true)");
    const upgraded = (snapshot: Record<string, unknown>) => !Object.hasOwn(snapshot, 'blocks') ? snapshot : {
      ...snapshot, blocks: { ...(snapshot.blocks as { revision: string }), blocks: ((snapshot.blocks as { blocks: Record<string, unknown>[] }).blocks).map(node => Object.hasOwn(node, 'metadata') ? node : ({ ...node, metadata: {} })) },
    };
    const afterRevisions = (await owner.query('SELECT id::TEXT,network_id::TEXT,site_id::TEXT,post_id::TEXT,author_user_id::TEXT,snapshot,created_at FROM post_revision ORDER BY id')).rows;
    assert.deepEqual(afterRevisions, beforeRevisions.map(row => ({ ...row, snapshot: upgraded(row.snapshot) })));
    const afterAutosaves = (await owner.query('SELECT post_id::TEXT,network_id::TEXT,site_id::TEXT,author_user_id::TEXT,base_revision,snapshot,updated_at FROM post_autosave ORDER BY post_id')).rows;
    assert.deepEqual(afterAutosaves, beforeAutosaves.map(row => ({ ...row, snapshot: upgraded(row.snapshot) })));
    assert.deepEqual((await owner.query('SELECT id::TEXT,content_json,updated_at,metadata_json FROM page_block ORDER BY id')).rows, beforeBlocks.map(row => ({ ...row, metadata_json: {} })));
    const rls = (await owner.query<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(`SELECT relname,relrowsecurity,relforcerowsecurity
      FROM pg_class WHERE relname=ANY($1::TEXT[]) ORDER BY relname`, [['page_block', 'post_revision', 'post_autosave']])).rows;
    assert.equal(rls.length, 3);
    for (const row of rls) assert.equal(row.relrowsecurity && row.relforcerowsecurity, true);
    for (const metadata of [{}, { name: '😀'.repeat(80) }, { name: 'বাংলা' }, { name: 'inside\u0085allowed' },
      { lock: { move: false, remove: true }, visibility: { mobile: false, tablet: true, desktop: true } },
      null, [], 'scalar', { name: ' spaced' }, { name: '\u00a0spaced' }, { name: 'spaced\ufeff' }, { name: 'x'.repeat(81) },
      { name: 'bad\u0001' }, { name: 'bad\u007f' }, { lock: { move: false } }, { visibility: { mobile: true, tablet: true } }]) {
      let valid = true; try { parseBlockMetadata(metadata); } catch { valid = false; }
      assert.equal((await owner.query<{ valid: boolean }>('SELECT app_block_metadata_valid($1::JSONB) AS valid', [JSON.stringify(metadata)])).rows[0]!.valid, valid);
    }
    for (const sql of [
      "UPDATE page_block SET metadata_json='{\"lock\":{\"move\":true}}'::JSONB",
      "UPDATE post_revision SET snapshot=jsonb_set(snapshot,'{blocks}', '{\"blocks\":[{\"metadata\":null}]}'::JSONB)",
      "UPDATE post_autosave SET snapshot=jsonb_set(snapshot,'{blocks}', '{}'::JSONB)",
    ]) {
      await owner.query('SAVEPOINT invalid_metadata');
      await assert.rejects(owner.query(sql), (error: unknown) => (error as { code?: string }).code === '23514');
      await owner.query('ROLLBACK TO SAVEPOINT invalid_metadata');
    }
    for (const size of [500, 501]) {
      const snapshot = { blocks: { revision, blocks: Array.from({ length: size }, (_, index) => ({ ...oldNodes[1], client_id: `node-${index}`, sort_order: index, metadata: {} })) } };
      assert.equal((await owner.query<{ valid: boolean }>('SELECT app_post_snapshot_block_metadata_valid($1::JSONB) AS valid', [JSON.stringify(snapshot)])).rows[0]!.valid, size === 500);
    }
    await owner.query('COMMIT');
    await runtime.query('BEGIN'); await runtime.query('SET LOCAL ROLE app_runtime');
    const role = (await runtime.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user')).rows[0]!;
    assert.equal(role.rolsuper || role.rolbypassrls, false);
    for (const scope of [{ network: '', site: '' }, { network: sites[1]!.network_id, site: sites[1]!.id }, { network: sites[0]!.network_id, site: sites[0]!.id }]) {
      await runtime.query("SELECT set_config('app.is_platform_admin','false',true),set_config('app.network_id',$1,true),set_config('app.site_id',$2,true)", [scope.network, scope.site]);
      const expected = scope.site === sites[0]!.id;
      assert.equal((await runtime.query('SELECT metadata_json FROM page_block WHERE post_id=$1', [posts[0]])).rowCount, expected ? 1 : 0);
      assert.equal((await runtime.query('SELECT snapshot FROM post_revision WHERE post_id=$1', [posts[0]])).rowCount, expected ? 3 : 0);
      assert.equal((await runtime.query('SELECT snapshot FROM post_autosave WHERE post_id=$1', [posts[0]])).rowCount, expected ? 1 : 0);
      assert.equal((await runtime.query("UPDATE page_block SET metadata_json='{\"name\":\"Owned\"}' WHERE post_id=$1", [posts[0]])).rowCount, expected ? 1 : 0);
    }
    await runtime.query('ROLLBACK');
    assert.deepEqual(failures, []);
  } finally {
    await Promise.allSettled([owner.query('ROLLBACK'), runtime.query('ROLLBACK')]);
    await fixture.close();
  }
});
