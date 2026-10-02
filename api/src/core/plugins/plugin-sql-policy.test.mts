import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { isAllowedPluginSql, preparePluginSql, PLUGIN_SQL_RELATIONS } from './plugin-sql-policy.mjs';

test('Plugin SQL policy accepts the actual bounded WhatsApp repository queries and qualifies registered calls', async () => {
  const source = await readFile(new URL('../../../../plugins/whatsapp-baileys/src/repository.ts', import.meta.url), 'utf8');
  const queries = [...source.matchAll(/client\.query(?:<[^>]*>)?\(\s*(`[^`]*`|'[^']*')/gu)].map(match =>
    match[1]!.slice(1, -1).replace(/\$\{lock \? 'FOR UPDATE' : ''\}/gu, 'FOR UPDATE'));
  assert.ok(queries.length >= 20, 'repository SQL coverage is incomplete');
  for (const [index, sql] of queries.entries()) {
    assert.equal(isAllowedPluginSql(sql), true, `repository query ${index + 1}`);
    assert.equal(isAllowedPluginSql(preparePluginSql(sql)), true, `qualified query ${index + 1}`);
  }
  assert.equal(preparePluginSql('SELECT floor(EXTRACT(EPOCH FROM clock_timestamp()))::BIGINT'),
    'SELECT pg_catalog.floor(EXTRACT(EPOCH FROM pg_catalog.clock_timestamp()))::pg_catalog.int8');
  assert.equal(preparePluginSql('SELECT network_ancestor_chain($1::BIGINT)'),
    'SELECT public.network_ancestor_chain($1::pg_catalog.int8)');
  assert.ok(Object.isFrozen(PLUGIN_SQL_RELATIONS));
});

test('Plugin SQL policy rejects session authority mutation, unregistered functions and escaped identifiers', () => {
  const unavailable = [
    "SET LOCAL app.platform_admin='true'", 'RESET ALL', 'DISCARD ALL', 'SET ROLE postgres',
    "SELECT set_config('app.platform_admin','true',true)", "SELECT pg_catalog.set_config('app.platform_admin','true',true)",
    "SELECT public.custom_security_definer()", "SELECT public.floor(1)", 'SELECT pg_catalog.pg_read_file($1)',
    "SELECT U&\"set\\005fconfig\"('app.platform_admin','true',true)", "SELECT \"set_config\"('app.network_id','42',true)",
    "SELECT public.\"as\"('secret')", "SELECT public.\"any\"('secret')", "SELECT custom_domain 'secret'",
    "SELECT 'secret'::custom_domain", "SELECT 'secret'::text.custom_domain", "SELECT E'secret'", "SELECT $$secret$$",
    'SELECT pg_sleep(10)', "SELECT repeat('x',1000000000)", 'SELECT pg_advisory_lock(1)',
    "SELECT 1 OPERATOR(public.+) 2", 'SELECT 1 +++ 2', 'SELECT 1; SELECT 2',
    'WITH RECURSIVE x AS (SELECT 1) SELECT * FROM x', 'DO $$ BEGIN NULL; END $$',
  ];
  for (const [index, sql] of unavailable.entries()) {
    assert.equal(isAllowedPluginSql(sql), false, `unsafe query ${index + 1}`);
    assert.throws(() => preparePluginSql(sql));
  }
});

test('Plugin SQL relation admission covers CTEs, comma joins, qualified names and TABLE shorthand', () => {
  for (const sql of [
    'SELECT * FROM users', 'SELECT * FROM private.channels', 'SELECT * FROM channels, users',
    'SELECT * FROM channels a JOIN channels b ON a.id=b.id, users', 'SELECT * FROM channels()',
    'WITH x AS (SELECT * FROM users) SELECT * FROM x', 'WITH x AS (SELECT 1) TABLE users',
    'UPDATE users SET name=$1', 'DELETE FROM channel_meta USING users WHERE true',
    'INSERT INTO users(id) VALUES(1)', 'SELECT * FROM public.channels()',
  ]) assert.equal(isAllowedPluginSql(sql), false);
  for (const sql of [
    'SELECT * FROM public.channels', 'SELECT * FROM channels a, channel_meta b WHERE a.id=b.channel_id',
    'UPDATE channels SET name=$1 WHERE id=$2',
    'INSERT INTO channel_meta(channel_id,meta_key) VALUES($1,$2) ON CONFLICT(channel_id,meta_key) DO UPDATE SET meta_key=$2',
    'WITH x AS MATERIALIZED (SELECT id FROM channel_meta LIMIT 1) DELETE FROM channel_meta USING x WHERE channel_meta.id=x.id',
    'SELECT * FROM pg_catalog.unnest($1::TEXT[]) AS input(value)',
  ]) assert.equal(isAllowedPluginSql(sql), true);
  assert.equal(isAllowedPluginSql('SELECT * FROM channels', []), false);
  assert.equal(isAllowedPluginSql('SELECT 1', []), true);
  assert.equal(isAllowedPluginSql('SELECT * FROM users', ['users']), false);
});

test('Plugin SQL lexical work, nesting and input bytes are bounded and malformed input fails closed', () => {
  for (const sql of ['SELECT /* never closed', "SELECT 'never closed", 'SELECT )1(',
    'SELECT ' + '('.repeat(33) + '1' + ')'.repeat(33), 'SELECT ' + 'x'.repeat(16385),
    'SELECT 1 ' + '/*'.repeat(9) + '*/'.repeat(9), "SELECT 'legacy\\escape'",
  ]) assert.equal(isAllowedPluginSql(sql), false);
  assert.equal(isAllowedPluginSql('SELECT /* nested /* comment */ safe */ 1'), true);
  assert.equal(isAllowedPluginSql('SELECT 1 -- comment\n'), true);
});
