import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { migrationSQL } from '../../../../tools/postgres-migrations.mjs';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import type { Block } from '@platform/api-client';
import type { ConditionRule, FieldValue } from '@platform/field';
import { evaluateBlockConditions, publicConditionBlocks } from './conditions.ts';

test('published pattern projection preserves Site-only mutation RLS and exact published source references', {
  skip: process.env.PLATFORM_BLOCK_PROJECTION_TEST !== '1' || !process.env.DATABASE_URL || !process.env.MIGRATION_DATABASE_URL,
  timeout: 120_000,
}, async () => {
  const fixture = await openPostgreSQLTestDatabase(); const { owner, runtime } = fixture;
  try {
    await owner.query('BEGIN');
    await owner.query("SELECT set_config('app.is_platform_admin','true',true)");
    const network = (await owner.query("INSERT INTO networks(name) VALUES('Projection acceptance') RETURNING id::TEXT")).rows[0]!.id;
    const sites = (await owner.query(`INSERT INTO sites(network_id,name,url,is_primary,status) VALUES
      ($1,'Source','https://projection-source.test',true,'public'),
      ($1,'Reader','https://projection-reader.test',false,'public'),
      ($1,'Unrelated','https://projection-unrelated.test',false,'public') RETURNING id::TEXT`, [network])).rows.map(row => row.id);
    const user = (await owner.query("INSERT INTO users(email,display_name) VALUES('projection-author@example.test','Author') RETURNING id::TEXT")).rows[0]!.id;
    const posts = (await owner.query(`INSERT INTO post(network_id,site_id,author_user_id,post_type,locale,title,slug,status,visibility,published_at)
      VALUES($1,$2,$3,'page','en','Published','published','published','public',NOW()),
            ($1,$2,$3,'page','en','Private','private','published','private',NOW()) RETURNING id::TEXT`, [network, sites[0], user])).rows.map(row => row.id);
    await owner.query('INSERT INTO post_distribution(network_id,site_id,post_id,target_site_id) VALUES($1,$2,$3,$4)', [network, sites[0], posts[0], sites[1]]);
    const ids = Array.from({ length: 4 }, () => randomUUID()); const published = 'B'.repeat(43), current = 'C'.repeat(43);
    const blocks = (text: string) => JSON.stringify([{ client_id: 'text', parent_client_id: null, block_type: 'core.text', sort_order: 0, content: { text }, metadata: {} }]);
    for (const [index, id] of ids.entries()) {
      await owner.query(`INSERT INTO block_pattern(id,network_id,site_id,creator_user_id,updater_user_id,translation_group_id,locale,name,description,mode,revision,published_revision)
        VALUES($1,$2,$3,$4,$4,$1,'en','Pattern','','${index === 3 ? 'copied' : 'synced'}',$5,$6)`, [id, network, sites[0], user, current, index === 2 ? null : published]);
      for (const [revision, text] of [[published, 'Published pattern'], [current, 'Private draft']]) await owner.query(
        'INSERT INTO block_pattern_revision(network_id,site_id,pattern_id,revision,blocks) VALUES($1,$2,$3,$4,$5)', [network, sites[0], id, revision, blocks(text!)]);
      if (index !== 1) await owner.query(`INSERT INTO page_block(network_id,site_id,post_id,client_id,block_type,sort_order,content_json,metadata_json)
        VALUES($1,$2,$3,$4,'core.pattern',$5,$6,'{}')`, [network, sites[0], posts[0], `reference-${index}`, index, JSON.stringify({ pattern_id: id })]);
    }
    const root = (await owner.query(`INSERT INTO field_groups(network_id,site_id,context_key,schema_key,group_key,label)
      VALUES($1,$2,'post','page','settings','Settings') RETURNING id::TEXT`, [network, sites[0]])).rows[0]!.id;
    const field = (await owner.query(`INSERT INTO fields(field_group_id,root_group_id,field_key,label,field_type,value_kind)
      VALUES($1,$1,'score','Score','number','integer') RETURNING id::TEXT`, [root])).rows[0]!.id;
    await owner.query(`INSERT INTO post_field_value(network_id,site_id,post_id,field_id,value_kind,value_integer) VALUES($1,$2,$3,$4,'integer',10)`, [network, sites[0], posts[0], field]);
    const numericFields = [
      { key: 'score.bigint_low', kind: 'integer', column: 'value_integer', value: '9007199254740992' },
      { key: 'score.bigint_high', kind: 'integer', column: 'value_integer', value: '9007199254740993' },
      { key: 'score.bigint_min', kind: 'integer', column: 'value_integer', value: '-9223372036854775808' },
      { key: 'score.bigint_max', kind: 'integer', column: 'value_integer', value: '9223372036854775807' },
      { key: 'score.decimal_low', kind: 'decimal', column: 'value_decimal', value: '9007199254740992.000000000001' },
      { key: 'score.decimal_high', kind: 'decimal', column: 'value_decimal', value: '9007199254740992.000000000002' },
    ] as const;
    for (const numeric of numericFields) {
      const numericField = (await owner.query(`INSERT INTO fields(field_group_id,root_group_id,field_key,label,field_type,value_kind)
        VALUES($1,$1,$2,'Exact numeric source','number',$3) RETURNING id::TEXT`, [root, numeric.key, numeric.kind])).rows[0]!.id;
      await owner.query(`INSERT INTO post_field_value(network_id,site_id,post_id,field_id,value_kind,${numeric.column})
        VALUES($1,$2,$3,$4,$5,$6)`, [network, sites[0], posts[0], numericField, numeric.kind, numeric.value]);
    }
    const ancestors: string[] = [];
    for (let depth = 1; depth <= 5; depth++) {
      const group = (await owner.query(`INSERT INTO field_groups(network_id,site_id,parent_group_id,context_key,schema_key,group_key,label)
        VALUES($1,$2,$3,'post','page',$4,'Nested') RETURNING id::TEXT`, [network, sites[0], ancestors.at(-1) ?? root, `depth-${depth}`])).rows[0]!.id;
      ancestors.push(group);
      const nestedField = (await owner.query(`INSERT INTO fields(field_group_id,root_group_id,field_key,label,field_type,value_kind)
        VALUES($1,$2,$3,'Nested score','number','integer') RETURNING id::TEXT`, [group, root, `score.depth${depth}`])).rows[0]!.id;
      await owner.query(`INSERT INTO post_field_value(network_id,site_id,post_id,field_id,value_kind,value_integer)
        VALUES($1,$2,$3,$4,'integer',$5)`, [network, sites[0], posts[0], nestedField, depth]);
    }
    const detached = (await owner.query(`INSERT INTO field_groups(network_id,site_id,context_key,schema_key,group_key,label)
      VALUES($1,$2,'post','page','detached','Detached root') RETURNING id::TEXT`, [network, sites[0]])).rows[0]!.id;
    await owner.query(`INSERT INTO fields(field_group_id,root_group_id,field_key,label,field_type,value_kind)
      VALUES($1,$2,'score.detached','Detached score','number','integer')`, [detached, root]);
    await owner.query('COMMIT');

    await runtime.query('BEGIN'); await runtime.query('SET LOCAL ROLE app_runtime');
    const scope = (site: string) => runtime.query("SELECT set_config('app.network_id',$1,true),set_config('app.site_id',$2,true),set_config('app.user_id','',true),set_config('app.is_platform_admin','false',true)", [network, site]);
    await scope(sites[1]!);
    assert.equal((await runtime.query('SELECT id FROM block_pattern')).rowCount, 0);
    assert.equal((await runtime.query('SELECT blocks FROM block_pattern_revision')).rowCount, 0);
    assert.equal((await runtime.query("UPDATE block_pattern SET name='Foreign edit' WHERE id=$1", [ids[0]])).rowCount, 0);
    assert.equal((await runtime.query('DELETE FROM block_pattern_revision WHERE pattern_id=$1 AND revision=$2', [ids[0], current])).rowCount, 0);
    const projected = (await runtime.query('SELECT * FROM published_block_patterns($1,$2::UUID[])', [posts[0], ids])).rows;
    assert.deepEqual(projected.map(row => row.id), [ids[0]]);
    assert.equal(projected[0]!.revision, published); assert.equal(projected[0]!.blocks[0].content.text, 'Published pattern');
    const source = (await runtime.query('SELECT block_condition_source($1,$2::TEXT[]) AS source', [posts[0], ['score']])).rows[0]!.source;
    assert.equal(source.fields[0].answers[0].value, '10', 'Numeric sources must retain exact digits through JSON.');
    assert.equal((await runtime.query('SELECT * FROM post_field_value')).rowCount, 0, 'Private source values stay inaccessible as table rows.');
    const nestedKeys = ['score', ...ancestors.map((_, index) => `score.depth${index + 1}`), 'score.detached'];
    const activeKeys = nestedKeys.slice(0, 5).sort();
    async function conditionKeys() {
      const result = (await runtime.query('SELECT block_condition_source($1,$2::TEXT[]) AS source', [posts[0], nestedKeys])).rows[0]!.source;
      return result.fields.map((item: { field_key: string }) => item.field_key);
    }
    async function mutateGroups(sql: string, values: unknown[]) {
      await fixture.ownerFixture(async (client) => {
        await client.query("SELECT set_config('app.is_platform_admin','true',true)");
        await client.query(sql, values);
      });
      await scope(sites[1]!);
    }
    assert.deepEqual(await conditionKeys(), activeKeys, 'Depths zero through four remain available; excessive depth and detached roots do not.');
    await mutateGroups("UPDATE field_groups SET status='inactive' WHERE id=$1", [root]);
    assert.deepEqual(await conditionKeys(), [], 'An inactive schema root suppresses every source field.');
    await mutateGroups("UPDATE field_groups SET status='active' WHERE id=$1", [root]);
    assert.deepEqual(await conditionKeys(), activeKeys, 'Reactivating the root restores valid source fields.');
    await mutateGroups("UPDATE field_groups SET status='inactive' WHERE id=$1", [ancestors[3]]);
    assert.deepEqual(await conditionKeys(), activeKeys.filter(key => key !== 'score.depth4'), 'An inactive immediate group suppresses its field.');
    await mutateGroups("UPDATE field_groups SET status='active' WHERE id=$1", [ancestors[3]]);
    await mutateGroups("UPDATE field_groups SET status='inactive' WHERE id=$1", [ancestors[1]]);
    assert.deepEqual(await conditionKeys(), ['score', 'score.depth1'], 'An inactive intermediate ancestor suppresses active descendants and their saved answers.');
    const migration = await readFile(new URL('../../../db/migrations/00110_block_condition_ancestry.sql', import.meta.url), 'utf8');
    const down = migration.split('-- +migrate Down')[1]; assert.ok(down?.trim());
    // Replace function bodies only inside this disposable fixture; retain migration history.
    await mutateGroups(down, []);
    assert.deepEqual(await conditionKeys(), nestedKeys.filter(key => key !== 'score.depth2').sort(), 'Down restores the preceding root/immediate-group admission.');
    await mutateGroups(migrationSQL(migration), []);
    assert.deepEqual(await conditionKeys(), ['score', 'score.depth1'], 'Up restores fail-closed ancestor, depth and exact-root admission.');
    await mutateGroups("UPDATE field_groups SET status='active' WHERE id=$1", [ancestors[1]]);
    assert.deepEqual(await conditionKeys(), activeKeys, 'Ancestor reactivation restores valid descendants.');
    await mutateGroups('UPDATE field_groups SET parent_group_id=$2 WHERE id=$1', [ancestors[0], ancestors[1]]);
    assert.deepEqual(await conditionKeys(), ['score'], 'A cycle cannot project fields disconnected from their exact root.');
    await mutateGroups('UPDATE field_groups SET parent_group_id=$2 WHERE id=$1', [ancestors[0], root]);
    assert.deepEqual(await conditionKeys(), activeKeys, 'Repairing the chain restores valid source fields.');
    const numericMigration = await readFile(new URL('../../../db/migrations/00111_block_condition_numeric_values.sql', import.meta.url), 'utf8');
    const numericDown = numericMigration.split('-- +migrate Down')[1]; assert.ok(numericDown?.trim());
    await mutateGroups(migrationSQL(numericMigration), []);
    const beforeNumericDown = (await runtime.query('SELECT block_condition_source($1,$2::TEXT[]) AS source', [posts[0], ['score']])).rows[0]!.source;
    assert.equal(beforeNumericDown.fields[0].answers[0].value, '10', 'Down starts from the exact numeric111 projection.');
    await mutateGroups(numericDown, []);
    const previousNumeric = (await runtime.query('SELECT block_condition_source($1,$2::TEXT[]) AS source', [posts[0], ['score']])).rows[0]!.source;
    assert.equal(previousNumeric.fields[0].answers[0].value, 10, 'Numeric migration Down restores110 numeric JSON.');
    assert.deepEqual(await conditionKeys(), activeKeys, 'Numeric Down retains110 exact-root and ancestor checks.');
    await mutateGroups(migrationSQL(numericMigration), []);
    await mutateGroups("UPDATE field_groups SET status='inactive' WHERE id=$1", [ancestors[1]]);
    assert.deepEqual(await conditionKeys(), ['score', 'score.depth1'], 'Numeric Up preserves fail-closed intermediate ancestor admission.');
    await mutateGroups("UPDATE field_groups SET status='active' WHERE id=$1", [ancestors[1]]);
    const numericKeys = ['score', ...numericFields.map(({ key }) => key)];
    const exactSource = (await runtime.query('SELECT block_condition_source($1,$2::TEXT[]) AS source', [posts[0], numericKeys])).rows[0]!.source;
    const numericValues = new Map(exactSource.fields.map((item: { field_key: string; answers: Array<{ value: unknown }> }) => [item.field_key, item.answers[0]?.value]));
    assert.equal(numericValues.get('score'), '10');
    for (const numeric of numericFields) assert.equal(numericValues.get(numeric.key), numeric.value, `${numeric.key} retains every stored digit.`);
    assert.deepEqual(await conditionKeys(), activeKeys, 'Numeric Up retains110 exact-root and ancestor checks.');
    const numericCases: Array<[field_key: string, operator: ConditionRule['operator'], value: FieldValue, visible: boolean]> = [
      ['score', 'equals', 10, true],
      ['score.bigint_high', 'equals', '9007199254740993', true],
      ['score.bigint_high', 'equals', '9007199254740992', false],
      ['score.bigint_high', 'greater_than', '9007199254740992', true],
      ['score.bigint_low', 'less_than', '9007199254740993', true],
      ['score.bigint_high', 'in', ['9007199254740992', '9007199254740993'], true],
      ['score.bigint_high', 'not_in', ['9007199254740992'], true],
      ['score.bigint_min', 'equals', '-9223372036854775808', true],
      ['score.bigint_max', 'less_than_or_equal', '9223372036854775807', true],
      ['score.decimal_high', 'equals', '9007199254740992.000000000002', true],
      ['score.decimal_high', 'equals', '9007199254740992.000000000001', false],
      ['score.decimal_high', 'greater_than', '9007199254740992.000000000001', true],
      ['score.decimal_low', 'less_than', '9007199254740992.000000000002', true],
      ['score.decimal_high', 'in', ['9007199254740992.000000000001', '9007199254740992.000000000002'], true],
      ['score.decimal_high', 'not_in', ['9007199254740992.000000000002'], false],
    ];
    const conditionalBlocks: Block[] = numericCases.map(([field_key, operator, value], index) => ({
      client_id: `condition-${index}`, parent_client_id: null, block_type: 'core.text', sort_order: index, metadata: {},
      content: { text: `Visible ${index}`, conditions: [{ match: 'all', visible: true, rules: [{ field_key, operator, value }] }] },
    }));
    const numericDecisions = evaluateBlockConditions(conditionalBlocks, exactSource);
    assert.deepEqual([...numericDecisions.visible], numericCases.flatMap(([, , , visible], index) => visible ? [`condition-${index}`] : []));
    assert.equal(numericDecisions.unavailable.size, 0);
    assert.doesNotMatch(JSON.stringify(publicConditionBlocks(conditionalBlocks, numericDecisions)), /900719925474099[23]|conditions|score/u, 'Public output retains no private numeric sources or rules.');
    async function rejects(sql: string, values: unknown[], code: string) {
      await runtime.query('SAVEPOINT rejected_projection');
      await assert.rejects(runtime.query(sql, values), (error: unknown) => (error as { code?: string }).code === code);
      await runtime.query('ROLLBACK TO SAVEPOINT rejected_projection');
    }
    await rejects('SELECT * FROM published_block_patterns($1,$2::UUID[])', [posts[1], [ids[0]]], '42501');
    await rejects('SELECT * FROM published_block_patterns($1,$2::UUID[])', [posts[0], Array(501).fill(ids[0])], '42501');
    await rejects('SELECT * FROM published_block_patterns($1,$2::UUID[])', [posts[0], [null]], '42501');
    await scope(sites[2]!);
    await rejects('SELECT * FROM published_block_patterns($1,$2::UUID[])', [posts[0], [ids[0]]], '42501');
    await scope(sites[0]!);
    assert.equal((await runtime.query('SELECT id FROM block_pattern')).rowCount, 4);
    assert.equal((await runtime.query("UPDATE block_pattern SET name='Owned edit' WHERE id=$1", [ids[0]])).rowCount, 1);
    await runtime.query('ROLLBACK');
    await owner.query('BEGIN');
    await owner.query("UPDATE post SET status='draft' WHERE id=$1", [posts[0]]); await owner.query('COMMIT');
    await runtime.query('BEGIN'); await runtime.query('SET LOCAL ROLE app_runtime'); await scope(sites[1]!);
    await rejects('SELECT * FROM published_block_patterns($1,$2::UUID[])', [posts[0], [ids[0]]], '42501');
    await runtime.query('ROLLBACK');
  } finally {
    await Promise.allSettled([owner.query('ROLLBACK'), runtime.query('ROLLBACK')]); await fixture.close();
  }
});
