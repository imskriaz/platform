import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import test from 'node:test';
import type { Client, PoolClient } from 'pg';
import { createFieldDefinition, createFieldGroupDefinition } from '@platform/field';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import { PostgreSQLFormsRepository } from '@platform/forms/server/repository';
import { FormExportCapacityError, formExportPolicy } from '@platform/forms/server/export';
import { FormsForbiddenError, FormNotFoundError } from '@platform/forms/server/errors';
import { redactSubmission } from '@platform/forms/server/lifecycle';
import type { FormsRequestContext, FormsTransactionRunner } from '@platform/forms/server/types';
import { SiteFieldSchemaRepository } from '../../core/field/schema-repository.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import type { TransactionContext } from '../../database/pool.ts';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';

test('PostgreSQL export bounds payload work and preserves snapshot, authorization, privacy and cursor cleanup', {
  skip: process.env.DATABASE_URL ? false : 'PostgreSQL is required for Forms export acceptance.', timeout: 120_000,
}, async () => {
  const fixture = await openPostgreSQLTestDatabase();
  const { owner, runtime } = fixture;
  let context: TransactionContext = { platformAdmin: true };
  let afterFetch: ((batch: number) => Promise<void>) | undefined;
  let fetched: number[] = [];
  let captureBeforePlan = false;
  let cursor: { sql: string; values: unknown[] } | undefined;
  const client = { async query(sql: string, values?: unknown[]) {
    if (sql.startsWith('DECLARE')) cursor = { sql: sql.replace(/^DECLARE form_export NO SCROLL CURSOR FOR\s*/u, ''), values: values! };
    if (sql.startsWith('DECLARE') && captureBeforePlan) {
      captureBeforePlan = false;
      const plan = (await runtime.query(`EXPLAIN (VERBOSE, FORMAT JSON) ${sql}`, values)).rows[0]['QUERY PLAN'];
      const relations = (await owner.query(`SELECT stats.relname,n_live_tup,last_analyze,last_autoanalyze,class.reltuples,class.relpages
        FROM pg_stat_user_tables AS stats JOIN pg_class AS class ON class.oid=stats.relid
        WHERE stats.relname IN ('form_data','form_submission_receipt','form_submission_lifecycle','fields','field_groups') ORDER BY stats.relname`)).rows;
      const directory = new URL('../../../../output/forms/checks/', import.meta.url);
      await mkdir(directory, { recursive: true });
      await writeFile(new URL('export-before-plan.json', directory), JSON.stringify({ diagnosticOnly: true,
        database: new URL(fixture.runtimeConnectionString).pathname.slice(1), capturedAt: new Date().toISOString(),
        cursorTupleFraction: (await runtime.query('SHOW cursor_tuple_fraction')).rows[0].cursor_tuple_fraction, relations, plan }, null, 2));
      assertLifecycleProbes(plan[0].Plan as Plan);
    }
    const result = await runtime.query(sql, values);
    if (sql.startsWith('FETCH')) { fetched.push(result.rows.length); await afterFetch?.(fetched.length); }
    return result;
  } } as unknown as PoolClient;
  const transact: FormsTransactionRunner = async (scope, operation) => {
    await runtime.query('BEGIN');
    try {
      await runtime.query('SET LOCAL ROLE app_runtime');
      await authority(runtime, scope);
      const result = await operation(client);
      await runtime.query('COMMIT'); return result;
    } catch (error) { await runtime.query('ROLLBACK'); throw error; }
  };
  const schemas = new SiteFieldSchemaRepository('form');
  const repository = new PostgreSQLFormsRepository(schemas, transact);
  const closed = async () => assert.equal((await runtime.query("SELECT name FROM pg_cursors WHERE name='form_export'")).rowCount, 0);
  const seed = async (operation: () => Promise<void>) => {
    await owner.query('BEGIN');
    try { await authority(owner, context); await operation(); await owner.query('COMMIT'); }
    catch (error) { await owner.query('ROLLBACK'); throw error; }
  };
  try {
    const suffix = randomUUID();
    let network = '', site = '', user = '', normal = '', headers = '', large = '';
    const fields: Record<string, string> = {};
    await seed(async () => {
      network = (await owner.query("INSERT INTO networks(name) VALUES('Export acceptance') RETURNING id::TEXT")).rows[0].id;
      site = (await owner.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Export acceptance',$2,true,'public') RETURNING id::TEXT", [network, `https://export-${suffix}.example.test`])).rows[0].id;
      user = (await owner.query("INSERT INTO users(email,display_name) VALUES($1,'Export owner') RETURNING id::TEXT", [`export-${suffix}@example.test`])).rows[0].id;
      await owner.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,$2::BIGINT::TEXT,'network_admin','active',NOW())", [network, user]);
      context = { networkId: network, siteId: site, userId: user, networkAdmin: true };
      await authority(owner, context);
      const schema = await schemas.create(owner as unknown as PoolClient, { networkId: network, siteId: site }, 'export-acceptance', [createFieldGroupDefinition({ key: 'page', label: 'Page', fields: [
        createFieldDefinition({ key: 'note', label: 'Note' }),
        createFieldDefinition({ key: 'zero', label: 'Zero', field_type: 'number', value_kind: 'integer' }),
        createFieldDefinition({ key: 'decimal', label: 'Decimal', field_type: 'number' }),
        createFieldDefinition({ key: 'false', label: 'False', field_type: 'toggle' }),
        createFieldDefinition({ key: 'time', label: 'Time', field_type: 'datetime' }),
        createFieldDefinition({ key: 'choices', label: 'Choices', field_type: 'checkbox', options: { type: 'entries', entries: [{ value: 'one', label: 'One' }] } }),
        createFieldDefinition({ key: 'repeat', label: 'Repeat', repeat: { minimum_items: 0, initial_items: 1, maximum_items: 2 } }),
        createFieldDefinition({ key: 'file', label: 'File', field_type: 'file' }),
      ] })]);
      for (const field of schema.schema.groups[0]!.fields) fields[field.key] = field.id!;
      const form = async (name: string) => (await owner.query("INSERT INTO form(network_id,site_id,field_group_id,created_by_user_id,name,status) VALUES($1,$2,$3,$4,$5,'published') RETURNING id::TEXT", [network, site, schema.rootGroupId, user, name])).rows[0].id as string;
      normal = await form('Export normal'); headers = await form('Export headers'); large = await form('Export large');
    });
    const tenant = { network_id: network, site_id: site } as TenantContext;
    const request: FormsRequestContext = { transactionContext: context };
    const authorize = async (connection: PoolClient) => {
      const current = await connection.query<{ role: string }>("SELECT role FROM user_data WHERE network_id=$1::BIGINT AND membership_user_id=$2::BIGINT AND record_type='membership' AND status='active'", [network, user]);
      if (current.rows[0]?.role !== 'network_admin') throw new FormsForbiddenError();
    };
    const answerRows = async (form: string, prefix: string, start: number, end: number, text: string) => {
      await owner.query(`INSERT INTO form_data(network_id,site_id,form_id,submission_key,field_id,submitted_by_user_id,value_kind,value_text,submitted_at)
        SELECT $1::BIGINT,$2::BIGINT,$3::BIGINT,md5($5::TEXT||n::TEXT)::UUID,$8::BIGINT,$4::BIGINT,'text',$9::TEXT||n::TEXT,'2026-10-01T12:00:00Z'::TIMESTAMPTZ
        FROM generate_series($6::INTEGER,$7::INTEGER)n`, [network, site, form, user, prefix, start, end, fields.note, text]);
    };
    const receipts = async (form: string, prefix: string, count: number, text?: string) => {
      // Bound advisory locks while seeding the response-limit workload.
      for (let start = 1; start <= count; start += 250) await seed(async () => {
        const end = Math.min(count, start + 249);
        await owner.query(`INSERT INTO form_submission_receipt(network_id,site_id,form_id,submission_key,owner_user_id,submitted_revision,request_fingerprint,confirmation,submitted_at)
          SELECT $1::BIGINT,$2::BIGINT,$3::BIGINT,md5($5::TEXT||n::TEXT)::UUID,$4::BIGINT,$8,$9,'{"type":"message","message":"Accepted"}'::JSONB,'2026-10-01T12:00:00Z'::TIMESTAMPTZ
          FROM generate_series($6::INTEGER,$7::INTEGER)n`, [network, site, form, user, prefix, start, end, 'A'.repeat(43), 'a'.repeat(64)]);
        if (text !== undefined) await answerRows(form, prefix, start, end, text);
      });
    };
    const prefix = `export-${suffix}-normal-`;
    await receipts(normal, prefix, 300, 'Snapshot ');
    await receipts(normal, `export-${suffix}-special-`, 1);
    const special = key(`export-${suffix}-special-1`);
    const repeatA = randomUUID(), repeatB = randomUUID(), attachment = createFormCreationCommandKey();
    await seed(async () => {
      const add = async (field: string, kind: string, column: string, value: unknown, path: string[] = []) => {
        assert.ok(['value_text', 'value_integer', 'value_decimal', 'value_boolean', 'value_timestamp', 'value_json'].includes(column));
        await owner.query(`INSERT INTO form_data(network_id,site_id,form_id,submission_key,field_id,submitted_by_user_id,occurrence_path,value_kind,${column},submitted_at)
          VALUES($1::BIGINT,$2::BIGINT,$3::BIGINT,$4::UUID,$5::BIGINT,$6::BIGINT,$7::UUID[],$8,$9,'2026-10-01T12:00:00Z'::TIMESTAMPTZ)`, [network, site, normal, special, fields[field], user, path, kind, value]);
      };
      await add('note', 'text', 'value_text', 'বাংলা, "name"\n=SUM(1,2)');
      await add('zero', 'integer', 'value_integer', '0'); await add('decimal', 'decimal', 'value_decimal', '12.50');
      await add('false', 'boolean', 'value_boolean', false); await add('time', 'timestamp', 'value_timestamp', '2026-10-04T09:00:00Z');
      await add('choices', 'json', 'value_json', JSON.stringify(['one']));
      await add('repeat', 'text', 'value_text', '=SUM(1,2)', [repeatA]); await add('repeat', 'text', 'value_text', 'Second', [repeatB]);
      const timestamp = Number.parseInt(attachment.slice(0, 13).replace('-', ''), 16);
      await owner.query(`INSERT INTO form_attachment(id,network_id,site_id,form_id,owner_user_id,field_id,field_key,schema_revision,request_fingerprint,object_key,file_name,mime_type,size_bytes,checksum_sha256,expires_at)
        VALUES($1::UUID,$2::BIGINT,$3::BIGINT,$4::BIGINT,$5::BIGINT,$6::BIGINT,'file',$7,$8,$9,'=résumé.csv','text/csv',1,$8,$10)`,
      [attachment, network, site, normal, user, fields.file, 'A'.repeat(43), 'b'.repeat(64), `${network}/${site}/2026/10/${randomUUID()}`, new Date(timestamp + 30 * 86_400_000)]);
      await owner.query("UPDATE form_attachment SET state='ready' WHERE id=$1::UUID", [attachment]);
      await owner.query("UPDATE form_attachment SET state='claimed',submission_key=$2::UUID WHERE id=$1::UUID", [attachment, special]);
      await add('file', 'json', 'value_json', JSON.stringify([attachment]));
    });
    fetched = [];
    const result = await repository.exportSubmissions(tenant, request, normal, undefined, authorize);
    assert.equal(result.submission_count, 301); assert.ok(fetched.length >= 3); assert.ok(fetched.every(count => count <= formExportPolicy.batchSize));
    assert.ok(result.csv.includes('বাংলা, ""name""')); assert.ok(result.csv.includes("'=SUM(1,2)"));
    assert.ok(result.csv.includes(`repeat,${repeatA},`)); assert.ok(result.csv.includes(`repeat,${repeatB},Second`));
    assert.ok(result.csv.includes('zero,,0')); assert.ok(result.csv.includes('false,,false')); assert.ok(result.csv.includes('decimal,,12.50'));
    assert.ok(result.csv.includes('time,,2026-10-04T09:00:00.000Z')); assert.ok(result.csv.includes('choices,,"[""one""]"'));
    assert.ok(result.csv.includes("file,,'=résumé.csv")); assert.equal(result.csv.includes(attachment), false); assert.doesNotMatch(result.csv, /content_url|object_key/u);
    await closed();

    assert.ok(cursor);
    await transact(context, async () => {
      const explain = await runtime.query(`EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT JSON) ${cursor!.sql} LIMIT 256`, cursor!.values);
      const plan = explain.rows[0]['QUERY PLAN'][0].Plan as Plan;
      const nodes = walk(plan), sorts = nodes.filter(node => /Sort/u.test(node['Node Type']));
      assertLifecycleProbes(plan);
      assert.ok(sorts.length > 0);
      for (const sort of sorts) {
        assert.doesNotMatch(JSON.stringify(sort.Output), /payload\.|answer_value|SubPlan/u, 'Large answer payloads must be projected after metadata sorting');
        assert.ok((sort['Plan Width'] ?? 0) < 2048, 'Export sort rows must contain bounded metadata');
      }
      const payload = nodes.filter(node => node.Alias === 'payload');
      assert.ok(payload.length > 0); assert.ok(payload.every(node => (node['Actual Loops'] ?? 0) <= 256));
      assert.ok(nodes.every(node => node['Node Type'] !== 'Seq Scan' || node.Alias !== 'payload'), 'Late payload reads must use their primary identity');
    });
    const target = (await owner.query<{ submission_key: string; value_text: string }>("SELECT submission_key::TEXT,value_text FROM form_data WHERE form_id=$1::BIGINT AND field_id=$2::BIGINT AND value_text LIKE 'Snapshot %' ORDER BY submitted_at,submission_key LIMIT 1", [normal, fields.note])).rows[0]!;
    afterFetch = async batch => { if (batch === 1) await seed(async () => { assert.equal(await redactSubmission(owner as unknown as PoolClient, tenant, normal, target.submission_key, user, 'manual'), 'redacted'); }); };
    fetched = [];
    const snapshot = await repository.exportSubmissions(tenant, request, normal, undefined, authorize);
    assert.ok(snapshot.csv.includes(target.value_text), 'A committed redaction during fetch cannot mix cursor snapshots');
    afterFetch = undefined;
    const redacted = await repository.exportSubmissions(tenant, request, normal, target.submission_key, authorize);
    assert.equal(redacted.submission_count, 1); assert.equal(redacted.csv.includes(target.value_text), false); assert.equal(redacted.csv.trimEnd().split('\r\n').length, 2);
    await closed();

    const historicalPrefix = `export-${suffix}-historical-`, historicalKey = key(historicalPrefix + '1');
    await seed(() => answerRows(normal, historicalPrefix, 1, 1, 'Historical secret '));
    assert.equal((await repository.exportSubmissions(tenant, request, normal, historicalKey, authorize)).csv.includes('Historical secret 1'), true);
    await seed(async () => { assert.equal(await redactSubmission(owner as unknown as PoolClient, tenant, normal, historicalKey, user, 'manual'), 'redacted'); });
    const historical = await repository.exportSubmissions(tenant, request, normal, historicalKey, authorize);
    assert.equal(historical.submission_count, 1); assert.equal(historical.csv.includes('Historical secret'), false);
    assert.equal(historical.csv.trimEnd().split('\r\n').length, 2);
    assert.equal((await owner.query('SELECT submission_key FROM form_submission_receipt WHERE form_id=$1::BIGINT AND submission_key=$2::UUID', [normal, historicalKey])).rowCount, 0);
    await closed();

    const headerPrefix = `export-${suffix}-header-`;
    await receipts(headers, headerPrefix, formExportPolicy.maximumSubmissions);
    captureBeforePlan = true;
    const headerOnly = await repository.exportSubmissions(tenant, request, headers, undefined, authorize);
    assert.equal(headerOnly.submission_count, 5000); assert.equal(headerOnly.csv.trimEnd().split('\r\n').length, 5001);
    for (let start = 1; start <= formExportPolicy.maximumSubmissions; start += 250) {
      await seed(() => answerRows(headers, headerPrefix, start, Math.min(formExportPolicy.maximumSubmissions, start + 249), 'Answered '));
    }
    captureBeforePlan = true;
    const answered = await repository.exportSubmissions(tenant, request, headers, undefined, authorize);
    assert.equal(answered.submission_count, 5000); assert.equal(answered.csv.trimEnd().split('\r\n').length, 5001);
    assert.ok(answered.csv.includes('note,,Answered 5000'));
    await closed();
    await receipts(headers, `export-${suffix}-extra-`, 1);
    await assert.rejects(repository.exportSubmissions(tenant, request, headers, undefined, authorize), FormExportCapacityError); await closed();
    await receipts(large, `export-${suffix}-large-`, 110, '界'.repeat(32760));
    await assert.rejects(repository.exportSubmissions(tenant, request, large, undefined, authorize), FormExportCapacityError); await closed();

    const cancelled = new AbortController(); fetched = [];
    afterFetch = async batch => { if (batch === 1) cancelled.abort(new Error('Export cancelled')); };
    await assert.rejects(repository.exportSubmissions(tenant, { transactionContext: { ...context, signal: cancelled.signal } }, normal, undefined, authorize), /Export cancelled/u); await closed();
    fetched = []; afterFetch = async batch => { if (batch === 1) await seed(async () => { await owner.query("UPDATE user_data SET role='member' WHERE network_id=$1::BIGINT AND membership_user_id=$2::BIGINT", [network, user]); }); };
    await assert.rejects(repository.exportSubmissions(tenant, request, normal, undefined, authorize), FormsForbiddenError); await closed();
    afterFetch = undefined;
    await seed(async () => { await owner.query("UPDATE user_data SET role='network_admin' WHERE network_id=$1::BIGINT AND membership_user_id=$2::BIGINT", [network, user]); });
    await assert.rejects(repository.exportSubmissions({ ...tenant, site_id: String(BigInt(site) + 1n) }, request, normal, undefined, authorize), FormNotFoundError); await closed();
    assert.equal((await repository.exportSubmissions(tenant, request, normal, '%', authorize)).submission_count, 0, 'Search metacharacters remain literal');
  } finally { await runtime.query('ROLLBACK').catch(() => undefined); await owner.query('ROLLBACK').catch(() => undefined); await fixture.close(); }
});

async function authority(client: Client, context: TransactionContext): Promise<void> {
  await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.is_network_admin',$2,true),set_config('app.is_site_admin','false',true),set_config('app.network_id',$3,true),set_config('app.site_id',$4,true),set_config('app.user_id',$5,true),set_config('app.task_worker','false',true),set_config('app.notification_delivery','false',true)",
    [String(context.platformAdmin ?? false), String(context.networkAdmin ?? false), context.networkId ?? '', context.siteId ?? '', context.userId ?? '']);
}

function key(value: string): string {
  const hash = createHash('md5').update(value).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20)}`;
}

type Plan = { 'Node Type': string; 'Plan Width'?: number; 'Actual Loops'?: number; 'Relation Name'?: string; 'Index Cond'?: string; Alias?: string; Output?: string[]; Plans?: Plan[] };
function walk(plan: Plan): Plan[] { return [plan, ...(plan.Plans ?? []).flatMap(walk)]; }
function assertLifecycleProbes(plan: Plan): void {
  const nodes = walk(plan);
  const probes = nodes.filter(node => node['Relation Name'] === 'form_submission_lifecycle'
    && /submission_key = (?:data|receipt)(?:_\d+)?\.submission_key/u.test(node['Index Cond'] ?? ''));
  assert.ok(probes.length >= 2, 'Historical and receipt lifecycle lookups must use the complete indexed submission identity');
  for (const [relation, source] of [['form_data', 'receipt'], ['form_submission_receipt', 'lifecycle']]) {
    assert.ok(nodes.some(node => node['Relation Name'] === relation
      && new RegExp(`submission_key = ${source}(?:_\\d+)?\\.submission_key`, 'u').test(node['Index Cond'] ?? '')),
    'Header deduplication must probe the complete indexed submission identity');
  }
}
