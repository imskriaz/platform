import assert from 'node:assert/strict';
import test from 'node:test';
import { submissionSummaries } from './submission-summaries.ts';
import { formSelect } from './form-records.ts';
import type { PoolClient } from 'pg';
import type { TenantContext } from '@platform/api/tenancy';
import { PostgreSQLFormsRepository } from './repository.ts';
import { FormSubmissionNotFoundError } from './errors.ts';

test('submission headers merge historical answers and receipt-only responses within exact scope', () => {
  const sql = submissionSummaries();
  assert.match(sql, /UNION ALL/u);
  assert.match(sql, /GROUP BY data.submission_key/u);
  assert.match(sql, /MIN\(data.submitted_at\)/u);
  assert.match(sql, /COUNT\(DISTINCT data.submitted_by_user_id\) = 1/u);
  assert.match(sql, /COUNT\(data.submitted_by_user_id\) = COUNT\(\*\)/u);
  assert.equal(sql.match(/LIMIT 1\s*\) IS NULL/gu)?.length, 2);
  assert.match(sql, /data.submission_key = receipt.submission_key/u);
  assert.equal(sql.match(/data.network_id = \$1::BIGINT AND data.site_id = \$2::BIGINT AND data.form_id = \$3::BIGINT/gu)?.length, 2);
  assert.match(sql, /receipt.network_id = \$1::BIGINT AND receipt.site_id = \$2::BIGINT AND receipt.form_id = \$3::BIGINT/u);
  const detail = submissionSummaries(undefined, undefined, undefined, '$4::UUID');
  assert.equal(detail.match(/submission_key = \$4::UUID/gu)?.length, 4);
  assert.ok(formSelect().includes(submissionSummaries('form.network_id', 'form.site_id', 'form.id')));
});

test('entries count, list and detail share headers, preserving empty existence and missing404', async () => {
  const tenant = {network_id:'3',site_id:'31'} as TenantContext;
  const key = '550e8400-e29b-41d4-a716-446655440000';
  const time = new Date('2026-10-05T00:00:00Z');
  let missing = false;
  const calls: {sql:string;values:readonly unknown[]}[] = [];
  const client = {query:async(sql:string,values:readonly unknown[])=>{
    calls.push({sql,values});
    const rows = sql.includes('SELECT form.id::TEXT') ? [{id:'7'}]
      : sql.includes('COUNT(*)::TEXT AS total') ? [{total:'1'}]
      : sql.includes('AS submissions') ? missing ? [] : [{submission_key:key,submitted_by_user_id:'101',submitted_at:time,answer_count:'0'}]
      : sql.includes('SELECT lock_form_submission') ? []
      : sql.includes('JOIN fields AS field') ? [] : undefined;
    assert.ok(rows,`Unexpected query ${sql}`);
    return {rows,rowCount:rows.length};
  }} as unknown as PoolClient;
  const repo = new PostgreSQLFormsRepository({} as never,async(_context,operation)=>operation(client));
  const context = {transactionContext:{networkId:'3',siteId:'31',siteAdmin:true}};
  const page = await repo.listSubmissions(tenant,context,'7',{limit:20,offset:0,search:'_%'});
  assert.equal(page.page.total,1); assert.equal(page.items[0]?.answer_count,0);
  const lists = calls.filter(({sql})=>sql.includes('AS submissions')&&!sql.includes('SELECT form.id::TEXT'));
  assert.equal(lists.length,2);
  for (const call of lists) { assert.ok(call.sql.includes(submissionSummaries())); assert.deepEqual(call.values.slice(0,4),['3','31','7','%\\_\\%%']); }
  assert.deepEqual((await repo.getSubmission(tenant,context,'7',key)).answers,[]);
  missing = true;
  await assert.rejects(repo.getSubmission(tenant,context,'7',key),FormSubmissionNotFoundError);
});

test('both historical and receipt headers bound lifecycle reads by their full unique identity', () => {
  const sql = submissionSummaries();
  const probes = [...sql.matchAll(/LEFT JOIN LATERAL \(([\s\S]*?)\) AS lifecycle ON true/gu)].map((match) => match[1]!);
  assert.equal(probes.length, 2);
  for (const [index, source] of ['data', 'receipt'].entries()) {
    for (const key of ['network_id', 'site_id', 'form_id', 'submission_key']) assert.ok(probes[index]!.includes(`lifecycle.${key} = ${source}.${key}`));
    assert.match(probes[index]!, /SELECT state FROM form_submission_lifecycle AS lifecycle/u);
    assert.match(probes[index]!, /LIMIT 1\s*$/u);
  }
  assert.match(sql, /SELECT 1 FROM form_data AS data WHERE[\s\S]*?data.submission_key = receipt.submission_key\s*LIMIT 1\s*\) IS NULL/u);
  assert.match(sql, /SELECT 1 FROM form_submission_receipt AS receipt\s*WHERE receipt.network_id = lifecycle.network_id AND receipt.site_id = lifecycle.site_id\s*AND receipt.form_id = lifecycle.form_id AND receipt.submission_key = lifecycle.submission_key\s*LIMIT 1\s*\) IS NULL/u);
});

test('preexisting mixed-owner historical detail retains every answer without attributing one owner', async () => {
  const tenant = {network_id:'3',site_id:'31'} as TenantContext;
  const key = '550e8400-e29b-41d4-a716-446655440000';
  const time = new Date('2026-10-05T00:00:00Z');
  const client = {query:async(sql:string,values:readonly unknown[])=>{
    const rows = sql.includes('SELECT form.id::TEXT') ? [{id:'7'}]
      : sql.includes('AS submissions') ? [{submission_key:key,submitted_by_user_id:null,submitted_at:time,answer_count:'2',state:'active'}]
      : sql.includes('SELECT lock_form_submission') ? []
      : sql.includes('JOIN fields AS field') ? ['101','102'].map((owner,index)=>({
        field_key:`legacy_${index}`,field_label:`Legacy label ${index}`,occurrence_path:[],value_kind:'text',
        value_text:`Answer ${index}`,submitted_by_user_id:owner,submitted_at:time,
      })) : undefined;
    assert.ok(rows,`Unexpected query ${sql}`);
    assert.deepEqual(values.slice(0,3),sql.includes('SELECT form.id::TEXT') ? ['7','3','31'] : ['3','31','7']);
    if (!sql.includes('SELECT form.id::TEXT')) assert.equal(values[3],key);
    return {rows,rowCount:rows.length};
  }} as unknown as PoolClient;
  const repo = new PostgreSQLFormsRepository({} as never,async(_context,operation)=>operation(client));
  const detail = await repo.getSubmission(tenant,{transactionContext:{networkId:'3',siteId:'31',siteAdmin:true}},'7',key);
  assert.deepEqual(detail,{
    submission_key:key,submitted_by_user_id:null,submitted_at:time.toISOString(),answer_count:2,state:'active',
    answers:[
      {field_key:'legacy_0',field_label:'Legacy label 0',occurrence_path:[],value_kind:'text',value:'Answer 0'},
      {field_key:'legacy_1',field_label:'Legacy label 1',occurrence_path:[],value_kind:'text',value:'Answer 1'},
    ],
  });
});
