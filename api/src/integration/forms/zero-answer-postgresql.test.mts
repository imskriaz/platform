import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { Client, type PoolClient } from 'pg';
import { createFieldDefinition, createFieldGroupDefinition, processFieldSubmission, InvalidFieldSubmissionError } from '@platform/field';
import { SiteFieldSchemaRepository } from '../../core/field/schema-repository.ts';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { PostgreSQLFormsRepository } from '@platform/forms/server/repository';
import { submissionRequestFingerprint } from '@platform/forms/server/submission-receipts';
import { submissionSummaries } from '@platform/forms/server/submission-summaries';
import { FormReceiptUnavailableError, FormSubmissionConflictError, FormSubmissionNotFoundError } from '@platform/forms/server/errors';
import type { FormsRequestContext, FormsTransactionRunner, NormalizedFormAnswer } from '@platform/forms/server/types';

test('PostgreSQL zero-answer responses retain identity, admin entries, draft atomicity and exact scope', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for zero-answer Forms acceptance.', timeout: 30_000,
}, async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5_000, statement_timeout: 5_000 });
  await client.connect();
  const db = client as unknown as PoolClient;
  let serial = 0;
  const transact: FormsTransactionRunner = async (context, operation) => {
    const savepoint = `zero_answer_${++serial}`;
    await client.query(`SAVEPOINT ${savepoint}`);
    try {
      await authority(client, context);
      const result = await operation(db);
      await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      return result;
    } catch (error) {
      await client.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      await client.query(`RELEASE SAVEPOINT ${savepoint}`);
      throw error;
    }
  };
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await authority(client, {platformAdmin:true});
    const suffix = randomUUID();
    const network = (await client.query("INSERT INTO networks(name) VALUES('Zero answer acceptance') RETURNING id::TEXT")).rows[0].id;
    const site = (await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Zero answer acceptance',$2,true,'public') RETURNING id::TEXT", [network, `https://zero-${suffix}.example.test`])).rows[0].id;
    const otherSite = (await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Other Site',$2,false,'public') RETURNING id::TEXT", [network, `https://zero-other-${suffix}.example.test`])).rows[0].id;
    const owner = (await client.query("INSERT INTO users(email,display_name) VALUES($1,'Zero answer owner') RETURNING id::TEXT", [`zero-${suffix}@example.test`])).rows[0].id;
    const other = (await client.query("INSERT INTO users(email,display_name) VALUES($1,'Zero answer other') RETURNING id::TEXT", [`zero-other-${suffix}@example.test`])).rows[0].id;
    await client.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,$2::BIGINT::TEXT,'member','active',NOW()),($1,$3,$3::BIGINT::TEXT,'member','active',NOW())", [network, owner, other]);
    const context = {networkId:network, siteId:site, userId:owner};
    await authority(client, {...context,platformAdmin:true});
    const schemas = new SiteFieldSchemaRepository('form');
    const hidden = createFieldDefinition({key:'name',label:'Name',input:{required:true},visibility:[{audience:'role',values:['member'],access:'hidden'}]});
    const created = await schemas.create(db, {networkId:network,siteId:site}, 'zero-answer-acceptance', [createFieldGroupDefinition({key:'page',label:'Page',fields:[hidden,createFieldDefinition({key:'note',label:'Note'})]})]);
    const field = created.schema.groups[0]!.fields[0]!.id!;
    const otherField = created.schema.groups[0]!.fields[1]!.id!;
    const form = (await client.query("INSERT INTO form(network_id,site_id,field_group_id,created_by_user_id,name,status) VALUES($1,$2,$3,$4,'Zero answer acceptance','published') RETURNING id::TEXT", [network,site,created.rootGroupId,owner])).rows[0].id;
    await client.query("INSERT INTO form_meta(network_id,site_id,form_id,meta_key,value_kind,value_boolean) VALUES($1,$2,$3,'save_and_continue','boolean',true)", [network,site,form]);
    const tenant = {network_id:network,site_id:site} as TenantContext;
    const request: FormsRequestContext = {transactionContext:context,actor:{userId:owner,networkMember:true,platformAdmin:false,networkAdmin:false,siteAdmin:false}};
    const admin = {...request,transactionContext:{...context,userId:other,siteAdmin:true}};
    let deliveries = 0;
    const repo = new PostgreSQLFormsRepository(schemas,transact,async (_client,_tenant,_definition,_receipt,answers) => { assert.deepEqual(answers,[]); deliveries++; });
    const definition = await repo.getPublished(tenant,request,form);
    const conditional = structuredClone(definition.schema);
    conditional.groups[0]!.fields[0]!.visibility = [];
    conditional.groups[0]!.fields[0]!.conditions = [{key:'hide_empty',match:'all',rules:[{field_key:'name',operator:'is_empty'}],impacts:[{setting:'display.visible',value:false}]}];
    assert.deepEqual(processFieldSubmission(conditional,[]),[]);
    const prepare = async () => {
      const accepted = processFieldSubmission(definition.schema,[],{audience:{roles:['member'],member_types:[],user_memberships:[]}});
      assert.deepEqual(accepted,[]);
      return [];
    };
    assert.throws(() => processFieldSubmission(definition.schema,[],{audience:{roles:[],member_types:[],user_memberships:[]}}), InvalidFieldSubmissionError);
    const key = randomUUID();
    const fingerprint = submissionRequestFingerprint({revision:definition.revision,answers:[]});
    const hash = createHash('sha256').update(key).digest();
    const draft = await repo.saveDraft(tenant,request,form,hash,definition.revision,'',new Date(Date.now()+86_400_000),prepare,async()=>undefined);
    const failed = new PostgreSQLFormsRepository(schemas,transact,async (transaction) => { await transaction.query('SELECT 1 / 0'); });
    await assert.rejects(failed.submit(tenant,request,form,key,definition.revision,fingerprint,async()=>undefined,prepare,hash,draft.version), (error:unknown)=>(error as {code?:string}).code==='22012');
    assert.equal((await repo.getDraft(tenant,request,form,hash,async()=>undefined,async()=>undefined)).version,draft.version);
    assert.equal((await repo.listSubmissions(tenant,admin,form,{limit:20,offset:0})).page.total,0);
    const receipt = await repo.submit(tenant,request,form,key,definition.revision,fingerprint,async()=>undefined,prepare,hash,draft.version);
    assert.equal(receipt.replayed,false);
    // A second database session cannot enter this submission identity while
    // either the repository or its insertion guards hold the transaction lock.
    const contender = new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5_000,statement_timeout:5_000});
    try {
      await contender.connect();
      await contender.query('BEGIN');
      assert.equal((await contender.query('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS acquired',[`form-submission:${network}:${site}:${form}:${key}`])).rows[0].acquired,false);
    } finally { await contender.query('ROLLBACK').catch(()=>undefined); await contender.end(); }
    assert.equal(deliveries,1);
    assert.deepEqual(await repo.submit(tenant,request,form,key,definition.revision,fingerprint,async()=>undefined,async()=>{throw new Error('Replay must not validate again');}), {...receipt,replayed:true});
    assert.equal(deliveries,1);
    const detail = await repo.getSubmission(tenant,admin,form,key);
    assert.deepEqual(detail,{submission_key:key,submitted_by_user_id:owner,submitted_at:receipt.submitted_at,answer_count:0,state:'active',answers:[]});
    const wrongOwner = {...request,transactionContext:{...context,userId:other},actor:{...request.actor!,userId:other}};
    await assert.rejects(repo.getReceipt(tenant,{...wrongOwner,transactionContext:{...wrongOwner.transactionContext,platformAdmin:true}},form,key,async()=>undefined),FormSubmissionNotFoundError);
    await assert.rejects(transact({...context,userId:other},transaction=>transaction.query("INSERT INTO form_data(network_id,site_id,form_id,submission_key,field_id,submitted_by_user_id,value_kind,value_text) VALUES($1,$2,$3,$4,$5,$6,'text','Foreign')",[network,site,form,key,field,other])),(error:unknown)=>(error as {code?:string;constraint?:string}).code==='23505'&&(error as {constraint?:string}).constraint==='form_data_receipt_owner_unique');
    await transact(context,async transaction=>{
      assert.equal((await transaction.query('SELECT id FROM form_data WHERE form_id=$1',[form])).rowCount,0);
      assert.equal((await transaction.query('SELECT id FROM form_draft WHERE draft_key_hash=$1',[hash])).rowCount,0);
    });
    // Both historical nonempty rows and new receipt-only rows appear exactly once.
    const historical = randomUUID();
    await transact(context,transaction=>transaction.query("INSERT INTO form_data(network_id,site_id,form_id,submission_key,field_id,submitted_by_user_id,value_kind,value_text) VALUES($1,$2,$3,$4,$5,$6,'text','Historical')",[network,site,form,historical,field,owner]));
    await assert.rejects(repo.getReceipt(tenant,request,form,historical,async()=>undefined),FormReceiptUnavailableError);
    await assert.rejects(repo.submit(tenant,request,form,historical,definition.revision,fingerprint,async()=>undefined,prepare),FormReceiptUnavailableError);
    await assert.rejects(repo.submit(tenant,wrongOwner,form,historical,definition.revision,fingerprint,async()=>undefined,prepare),FormSubmissionConflictError);
    const page = await repo.listSubmissions(tenant,admin,form,{limit:1,offset:0});
    assert.equal(page.page.total,2); assert.equal(page.items.length,1);
    assert.equal((await repo.listSubmissions(tenant,admin,form,{limit:1,offset:1})).items.length,1);
    assert.equal((await repo.listSubmissions(tenant,admin,form,{limit:20,offset:0,search:key})).items[0]?.answer_count,0);
    assert.equal((await repo.getSubmission(tenant,admin,form,historical)).answer_count,1);
    assert.equal((await repo.get(tenant,admin,form)).submission_count,2);
    await assert.rejects(transact({...context,userId:other},transaction=>transaction.query("INSERT INTO form_data(network_id,site_id,form_id,submission_key,field_id,submitted_by_user_id,value_kind,value_text) VALUES($1,$2,$3,$4,$5,$6,'text','Historical other owner')",[network,site,form,historical,otherField,other])),(error:unknown)=>(error as {code?:string;constraint?:string}).code==='23505'&&(error as {constraint?:string}).constraint==='form_data_receipt_owner_unique');
    const historicalDetail = await repo.getSubmission(tenant,admin,form,historical);
    assert.equal(historicalDetail.submitted_by_user_id,owner);
    assert.equal(historicalDetail.answer_count,1);
    const nonemptyKey = randomUUID();
    const answer: NormalizedFormAnswer = {fieldId:field,fieldKey:'name',occurrencePath:[],valueKind:'text',valueText:'Accepted',valueInteger:null,valueDecimal:null,valueBoolean:null,valueTimestamp:null,valueJson:null};
    const normalRepo = new PostgreSQLFormsRepository(schemas,transact,async()=>undefined);
    await normalRepo.submit(tenant,request,form,nonemptyKey,definition.revision,submissionRequestFingerprint({revision:definition.revision,answers:[{field_key:'name',occurrence_path:[],value:'Accepted'}]}),async()=>undefined,async()=>[answer]);
    assert.equal((await repo.listSubmissions(tenant,admin,form,{limit:20,offset:0})).page.total,3);
    assert.equal((await repo.get(tenant,admin,form)).submission_count,3);
    assert.equal((await repo.getSubmission(tenant,admin,form,nonemptyKey)).answer_count,1);
    for (const flag of ['platformAdmin','networkAdmin','siteAdmin'] as const) {
      await transact({...context,userId:other,[flag]:true},async transaction=>assert.equal((await transaction.query('SELECT submission_key FROM form_submission_receipt WHERE form_id=$1',[form])).rowCount,2));
      for (const wrongScope of [{siteId:otherSite},{networkId:String(BigInt(network)+100000n)}]) await transact({...context,userId:other,[flag]:true,...wrongScope},async transaction=>assert.equal((await transaction.query('SELECT submission_key FROM form_submission_receipt WHERE form_id=$1',[form])).rowCount,0));
    }
    await transact({...context,userId:other},async transaction=>assert.equal((await transaction.query('SELECT submission_key FROM form_submission_receipt WHERE form_id=$1',[form])).rowCount,0));
    for (const wrongScope of [{siteId:otherSite},{userId:other},{networkId:String(BigInt(network)+100000n)}]) {
      await assert.rejects(transact({...context,...wrongScope},transaction=>transaction.query("INSERT INTO form_submission_receipt(network_id,site_id,form_id,submission_key,owner_user_id,submitted_revision,request_fingerprint,confirmation) VALUES($1,$2,$3,$4,$5,$6,$7,$8::JSONB)",[network,site,form,randomUUID(),owner,definition.revision,fingerprint,JSON.stringify(receipt.confirmation)])),(error:unknown)=>(error as {code?:string}).code==='42501');
    }
    await transact(context,async transaction=>{
      assert.equal((await transaction.query("SELECT has_function_privilege('app_runtime','reject_historical_form_receipt_key()','EXECUTE') AS allowed")).rows[0].allowed,false);
      assert.equal((await transaction.query("SELECT has_function_privilege('app_runtime','reject_foreign_form_receipt_answer()','EXECUTE') AS allowed")).rows[0].allowed,false);
      await transaction.query('SET LOCAL enable_seqscan=off');
      const plan = await transaction.query(`EXPLAIN (FORMAT JSON) SELECT * FROM (${submissionSummaries(undefined,undefined,undefined,'$4::UUID')}) AS submissions`,[network,site,form,key]);
      assert.match(JSON.stringify(plan.rows),/form_submission_receipt_pkey/u);
      assert.match(JSON.stringify(plan.rows),/form_data/u);
    });
  } finally {
    await client.query('ROLLBACK').catch(()=>undefined);
    await client.end();
  }
});

async function authority(client:Client, context:TransactionContext) {
  await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.is_network_admin',$2,true),set_config('app.is_site_admin',$3,true),set_config('app.network_id',$4,true),set_config('app.site_id',$5,true),set_config('app.user_id',$6,true)",[String(context.platformAdmin??false),String(context.networkAdmin??false),String(context.siteAdmin??false),context.networkId??'',context.siteId??'',context.userId??'']);
}
