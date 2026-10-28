import { submissionRequestFingerprint } from '@platform/forms/server/submission-receipts';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import { Client, type PoolClient } from 'pg';
import {createFieldDefinition,createFieldGroupDefinition} from '@platform/field';
import {SiteFieldSchemaRepository} from '../../core/field/schema-repository.ts';
import { PostgreSQLFieldValueLocks } from '../../core/field/value-locks.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { PostgreSQLFormsRepository } from '@platform/forms/server/repository';
import { FormDraftConflictError,FormDraftExpiredError,FormNotFoundError } from '@platform/forms/server/errors';
import type { NormalizedFormAnswer } from '@platform/forms/server/types';

const connectionString = process.env.DATABASE_URL;

test('PostgreSQL draft writes survive uncertain replay, reject stale updates and enforce expiry, capacity and owner RLS', {
  skip: connectionString ? false : 'DATABASE_URL is not configured for PostgreSQL integration testing.', timeout: 30_000,
}, async () => {
  const client = new Client({connectionString,connectionTimeoutMillis:5_000,statement_timeout:15_000});
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_runtime');
    await authority(client,{admin:true});
    const network = (await client.query<{id:string}>("INSERT INTO networks(name) VALUES('Draft acceptance') RETURNING id::TEXT")).rows[0]!.id;
    const suffix = randomUUID();
    const site = (await client.query<{id:string}>("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Draft acceptance',$2,true,'public') RETURNING id::TEXT",[network,`https://draft-${suffix}.example.test`])).rows[0]!.id;
    const owner = (await client.query<{id:string}>("INSERT INTO users(email,display_name) VALUES($1,'Draft owner') RETURNING id::TEXT",[`draft-${suffix}@example.test`])).rows[0]!.id;
    const other = (await client.query<{id:string}>("INSERT INTO users(email,display_name) VALUES($1,'Other owner') RETURNING id::TEXT",[`other-draft-${suffix}@example.test`])).rows[0]!.id;
    await client.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1::BIGINT,$2::BIGINT,$2::BIGINT::TEXT,'member','active',NOW()),($1::BIGINT,$3::BIGINT,$3::BIGINT::TEXT,'member','active',NOW())",[network,owner,other]);
    await authority(client,{admin:true,network,site,user:owner});
    const schemas=new SiteFieldSchemaRepository('form');
    const created=await schemas.create(client as unknown as PoolClient,{networkId:network,siteId:site},'draft-acceptance',[createFieldGroupDefinition({key:'page_1',label:'Page 1',fields:[createFieldDefinition({key:'name',label:'Name'})]})]);
    const group=created.rootGroupId;
    const form = (await client.query<{id:string}>("INSERT INTO form(network_id,site_id,field_group_id,created_by_user_id,name,status) VALUES($1,$2,$3,$4,'Draft acceptance','published') RETURNING id::TEXT",[network,site,group,owner])).rows[0]!.id;
    await client.query("INSERT INTO form_meta(network_id,site_id,form_id,meta_key,value_kind,value_boolean) VALUES($1,$2,$3,'save_and_continue','boolean',true)",[network,site,form]);
    await authority(client,{network,site,user:owner});
    const repo=new PostgreSQLFormsRepository(schemas,async(_context,operation)=>operation(client as unknown as PoolClient));
    const scope={network_id:network,site_id:site} as TenantContext;
    const request={actor:{userId:owner,networkMember:true,platformAdmin:false,networkAdmin:false,siteAdmin:false},transactionContext:{networkId:network,siteId:site,userId:owner}};
    const definition=await repo.getPublished(scope,request,form);
    const hash=createHash('sha256').update(suffix).digest();
    const expiry=new Date(Date.now()+86_400_000);
    const save=(version:string,answers:NormalizedFormAnswer[]=[],key=hash,expires=expiry)=>repo.saveDraft(scope,request,form,key,definition.revision,version,expires,async()=>answers,async()=>undefined);
    assert.equal((await client.query("UPDATE form SET name='Unauthorized' WHERE id=$1",[form])).rowCount,0);
    assert.equal((await client.query("UPDATE field_groups SET label='Unauthorized' WHERE id=$1",[group])).rowCount,0);
    const first=await save('');
    const replay=await save('');
    assert.equal(replay.version,first.version); assert.equal(replay.expiresAt.getTime(),first.expiresAt.getTime());
    const changed:NormalizedFormAnswer={fieldId:created.schema.groups[0]!.fields[0]!.id!,fieldKey:'name',occurrencePath:[],valueKind:'text',valueText:'Changed',valueInteger:null,valueDecimal:null,valueBoolean:null,valueTimestamp:null,valueJson:null};
    // Exercise the real draft/lock triggers in one owning transaction. The
    // after-save boundary must see the row before it can record first-save
    // metadata; throwing afterward rolls both the row and marker back.
    const atomicRepo = new PostgreSQLFormsRepository(schemas, async (_context, operation) => {
      await client.query('SAVEPOINT atomic_draft_save');
      try { const result = await operation(client as unknown as PoolClient); await client.query('RELEASE SAVEPOINT atomic_draft_save'); return result; }
      catch (error) { await client.query('ROLLBACK TO SAVEPOINT atomic_draft_save'); await client.query('RELEASE SAVEPOINT atomic_draft_save'); throw error; }
    });
    const atomicKey = createHash('sha256').update(`${suffix}:atomic`).digest();
    const rejectedKey = createHash('sha256').update(`${suffix}:rejected`).digest();
    const locks = new PostgreSQLFieldValueLocks(); let callbacks = 0;
    const atomicSave = (key: Buffer, version: string, value: string, reject = false) => atomicRepo.saveDraft(scope, request, form, key, definition.revision, version, expiry,
      async () => [{ ...changed, valueText: value }], async () => {}, async (_schema, answers, transaction) => {
        callbacks++; const stored = await transaction.query('SELECT draft_answers FROM form_draft WHERE draft_key_hash=$1', [key]);
        assert.equal(stored.rowCount, 1); assert.equal(stored.rows[0].draft_answers[0].value, value);
        await locks.record(transaction, { context: 'form_draft', resourceKey: key.toString('hex'), networkId: network, siteId: site, userId: owner },
          answers.map(answer => ({ field_id: answer.fieldId, field_key: answer.fieldKey, occurrence_path: answer.occurrencePath, value_kind: answer.valueKind, value: answer.valueText! })));
        if (reject) throw new Error('Post-save metadata unavailable');
      });
    const marker = async (key: Buffer) => client.query<{ first_saved_at: Date }>("SELECT first_saved_at FROM field_value_lock WHERE context_key='form_draft' AND resource_key=$1 AND network_id=$2 AND site_id=$3", [key.toString('hex'), network, site]);
    const atomicFirst = await atomicSave(atomicKey, '', 'First accepted value');
    const firstMarker = (await marker(atomicKey)).rows[0]!.first_saved_at.getTime();
    const atomicNext = await atomicSave(atomicKey, atomicFirst.version, 'Second accepted value');
    assert.notEqual(atomicFirst.version, atomicNext.version); assert.equal((await marker(atomicKey)).rows[0]!.first_saved_at.getTime(), firstMarker);
    assert.equal((await marker(atomicKey)).rowCount, 1);
    await assert.rejects(atomicSave(atomicKey, atomicNext.version, 'Rolled back edit', true), /Post-save metadata unavailable/u);
    const restored = await atomicRepo.getDraft(scope, request, form, atomicKey, async () => {}, async () => {});
    assert.equal(restored.version, atomicNext.version); assert.equal(restored.answers[0]!.value, 'Second accepted value');
    assert.equal((await marker(atomicKey)).rows[0]!.first_saved_at.getTime(), firstMarker);
    await assert.rejects(atomicSave(rejectedKey, '', 'Rolled back first save', true), /Post-save metadata unavailable/u);
    assert.equal((await client.query('SELECT id FROM form_draft WHERE draft_key_hash=$1', [rejectedKey])).rowCount, 0); assert.equal((await marker(rejectedKey)).rowCount, 0);
    assert.equal(callbacks, 4);
    await client.query('DELETE FROM form_draft WHERE draft_key_hash=$1', [atomicKey]); assert.equal((await marker(atomicKey)).rowCount, 0);
    const next=await save(first.version,[changed]);
    assert.notEqual(next.version,first.version);
    await assert.rejects(save(first.version,[]),FormDraftConflictError);
    assert.equal((await repo.getDraft(scope,request,form,hash,async()=>undefined,async()=>undefined)).version,next.version);
    await assert.rejects(save(next.version,[changed],hash,new Date(Date.now()-1_000)),FormDraftConflictError);
    await authority(client,{network,site,user:other});
    assert.equal((await client.query('SELECT id FROM form_draft WHERE draft_key_hash=$1',[hash])).rowCount,0);
    await assert.rejects(repo.submit(scope,request,form,randomUUID(),definition.revision,submissionRequestFingerprint({revision:definition.revision,answers:[{field_key:'name',occurrence_path:[],value:changed.valueText}]}),async()=>undefined,async()=>[changed],hash,next.version),FormDraftConflictError);
    assert.equal((await client.query('DELETE FROM form_draft WHERE draft_key_hash=$1',[hash])).rowCount,0);
    await authority(client,{network,site:userSiteMismatch(site),user:owner});
    assert.equal((await client.query('SELECT id FROM form_draft WHERE draft_key_hash=$1',[hash])).rowCount,0);
    await authority(client,{network,site,user:owner});
    await client.query("INSERT INTO form_draft(network_id,site_id,form_id,owner_user_id,draft_key_hash,draft_revision,version,draft_answers,expires_at) SELECT $1,$2,$3,$4,decode(md5(n::TEXT)||md5((n+1000)::TEXT),'hex'),$5,$5,'[]'::JSONB,NOW()+INTERVAL '1 day' FROM generate_series(1,99)n",[network,site,form,owner,'A'.repeat(43)]);
    await assert.rejects(save('',[],Buffer.alloc(32,12)),FormDraftConflictError);
    // Worker authority sees and deletes expired rows only, even without tenant context.
    await client.query('UPDATE form_draft SET expires_at=NOW()-INTERVAL \'1 second\' WHERE draft_key_hash=$1',[hash]);
    await assert.rejects(repo.getDraft(scope,request,form,hash,async()=>undefined,async()=>undefined),FormDraftExpiredError);
    await authority(client,{worker:true});
    assert.equal((await client.query('SELECT id FROM form_draft WHERE form_id=$1', [form])).rowCount,1);
    assert.equal((await client.query('DELETE FROM form_draft WHERE form_id=$1 RETURNING id', [form])).rowCount,1);
    await authority(client,{network,site,user:owner});
    assert.equal((await client.query('SELECT id FROM form_draft')).rowCount,99);
    const submittedKey=randomUUID();
    const completion = await save('',[changed]);
    await assert.rejects(repo.submit(scope,request,form,submittedKey,definition.revision,submissionRequestFingerprint({revision:definition.revision,answers:[{field_key:'name',occurrence_path:[],value:changed.valueText}]}),async()=>undefined,async()=>[changed],hash,first.version),FormDraftConflictError);
    await assert.rejects(repo.submit(scope,request,form,submittedKey,definition.revision,submissionRequestFingerprint({revision:definition.revision,answers:[{field_key:'name',occurrence_path:[],value:changed.valueText}]}),async()=>undefined,async()=>[changed],hash,''),FormDraftConflictError);
    assert.equal((await client.query('SELECT submission_key FROM form_data WHERE form_id=$1',[form])).rowCount,0);
    assert.equal((await repo.getDraft(scope,request,form,hash,async()=>undefined,async()=>undefined)).version,completion.version);
    assert.equal((await repo.submit(scope,request,form,submittedKey,definition.revision,submissionRequestFingerprint({revision:definition.revision,answers:[{field_key:'name',occurrence_path:[],value:changed.valueText}]}),async()=>undefined,async()=>[changed],hash,completion.version)).replayed,false);
    assert.equal((await client.query('SELECT id FROM form_draft WHERE draft_key_hash=$1',[hash])).rowCount,0);
    assert.equal((await repo.submit(scope,request,form,submittedKey,definition.revision,submissionRequestFingerprint({revision:definition.revision,answers:[{field_key:'name',occurrence_path:[],value:changed.valueText}]}),async()=>undefined,async()=>[changed],hash,completion.version)).replayed,true);
    const later = await save('',[changed]);
    assert.equal((await repo.submit(scope,request,form,submittedKey,definition.revision,submissionRequestFingerprint({revision:definition.revision,answers:[{field_key:'name',occurrence_path:[],value:changed.valueText}]}),async()=>undefined,async()=>[changed],hash,completion.version)).replayed,true);
    assert.equal((await repo.getDraft(scope,request,form,hash,async()=>undefined,async()=>undefined)).version,later.version);
    assert.equal((await client.query('SELECT submission_key FROM form_data WHERE form_id=$1',[form])).rowCount,1);
    // Admin policies grant exact-Site summary reads and cleanup, never owner
    // writes. Each role deletes inside a savepoint so later roles see the same
    // data, including a draft with answers and an expired draft.
    const laterId=(await client.query<{id:string}>('SELECT id::TEXT FROM form_draft WHERE draft_key_hash=$1',[hash])).rows[0]!.id;
    await client.query("UPDATE form_draft SET expires_at=NOW()-INTERVAL '1 second' WHERE id=(SELECT id FROM form_draft WHERE form_id=$1 AND id<>$2 ORDER BY id LIMIT 1)",[form,laterId]);
    for(const role of [{admin:true},{networkAdmin:true},{siteAdmin:true}]) {
      await client.query('SAVEPOINT admin_drafts');
      await authority(client,{...role,network,site,user:other});
      const summaries=await repo.listDrafts(scope,request,form,{limit:1,offset:0});
      assert.equal(summaries.page.total,99);
      assert.equal(summaries.items.length,1);
      assert.deepEqual(Object.keys(summaries.items[0]!).sort(),['answer_count','expires_at','id','owner_user_id','revision','updated_at']);
      assert.equal(summaries.items[0]!.owner_user_id,owner);
      const remaining=await repo.listDrafts(scope,request,form,{limit:100,offset:1,search:owner});
      assert.equal(remaining.page.total,99); assert.equal(remaining.items.length,98);
      assert.ok(!remaining.items.some(item=>item.id===summaries.items[0]!.id));
      assert.equal((await repo.listDrafts(scope,request,form,{limit:1,offset:100})).items.length,0);
      assert.equal((await repo.listDrafts(scope,request,form,{limit:100,offset:0,search:'%'})).page.total,0);
      assert.equal((await client.query("UPDATE form_draft SET draft_answers='[]'::JSONB WHERE id=$1",[laterId])).rowCount,0);
      for(const mismatch of (role.admin ? [] : [{network,site:userSiteMismatch(site)},{network:userSiteMismatch(network),site},{network,site:''},{network:'',site}, {network:'',site:''}])) {
        await authority(client,{...role,...mismatch,user:other});
        assert.equal((await client.query('SELECT id FROM form_draft WHERE id=$1',[laterId])).rowCount,0,JSON.stringify(mismatch));
        assert.equal((await client.query('DELETE FROM form_draft WHERE id=$1',[laterId])).rowCount,0);
      }
      await authority(client,{network,site,user:other});
      assert.equal((await client.query('SELECT id FROM form_draft WHERE id=$1',[laterId])).rowCount,0);
      assert.equal((await client.query('DELETE FROM form_draft WHERE id=$1',[laterId])).rowCount,0);
      await authority(client,{...role,network,site,user:other});
      await assert.rejects(repo.listDrafts(scope,request,userSiteMismatch(form),{limit:1,offset:0}),FormNotFoundError);
      assert.equal(await repo.deleteDraft(scope,request,form,laterId),true);
      assert.equal(await repo.deleteDraft(scope,request,form,laterId),false);
      assert.equal((await repo.listDrafts(scope,request,form,{limit:100,offset:0})).page.total,98);
      await client.query('ROLLBACK TO SAVEPOINT admin_drafts');
      await client.query('RELEASE SAVEPOINT admin_drafts');
    }
    await authority(client,{admin:true,network,site,user:other});
    await client.query('SET LOCAL enable_seqscan = off');
    const adminPlan=await client.query('EXPLAIN (FORMAT JSON) SELECT id FROM form_draft WHERE network_id=$1 AND site_id=$2 AND form_id=$3 AND expires_at>clock_timestamp() ORDER BY updated_at DESC,id DESC LIMIT 100',[network,site,form]);
    assert.match(JSON.stringify(adminPlan.rows),/form_draft_(?:form_updated|owner)_idx/u);
    assert.equal((await client.query("SELECT 1 FROM pg_indexes WHERE tablename='form_draft' AND indexname='form_draft_form_updated_idx'")).rowCount,1);
    await authority(client,{network,site,user:owner});
    const ownerPlan=await client.query('EXPLAIN (FORMAT JSON) SELECT id FROM form_draft WHERE network_id=$1 AND site_id=$2 AND owner_user_id=$3 ORDER BY updated_at DESC LIMIT 100',[network,site,owner]);
    assert.match(JSON.stringify(ownerPlan.rows),/form_draft_owner_idx/u);
    const expiryPlan=await client.query('EXPLAIN (FORMAT JSON) SELECT id FROM form_draft WHERE expires_at <= NOW() ORDER BY expires_at LIMIT 100');
    assert.match(JSON.stringify(expiryPlan.rows),/form_draft_expiry_idx/u);
    await client.query('SAVEPOINT oversized');
    await assert.rejects(client.query("INSERT INTO form_draft(network_id,site_id,form_id,owner_user_id,draft_key_hash,draft_revision,version,draft_answers,expires_at) VALUES($1,$2,$3,$4,$5,$6,$6,$7::JSONB,NOW()+INTERVAL '1 day')",[network,site,form,owner,Buffer.alloc(32,13),'A'.repeat(43),JSON.stringify([{field_key:'name',occurrence_path:[],value:'x'.repeat(300_001)}])]),(error:unknown)=>(error as {code?:string}).code==='23514');
    await client.query('ROLLBACK TO SAVEPOINT oversized');
    const forced=await client.query<{relforcerowsecurity:boolean}>("SELECT relforcerowsecurity FROM pg_class WHERE oid='form_draft'::regclass");
    assert.equal(forced.rows[0]!.relforcerowsecurity,true);
  } finally {
    await client.query('ROLLBACK').catch(()=>undefined);
    await client.end();
  }
});

function userSiteMismatch(site:string) { return (BigInt(site)+1n).toString(); }
async function authority(client:Client,scope:{admin?:boolean;networkAdmin?:boolean;siteAdmin?:boolean;worker?:boolean;network?:string;site?:string;user?:string}) {
  await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.network_id',$2,true),set_config('app.site_id',$3,true),set_config('app.user_id',$4,true),set_config('app.task_worker',$5,true),set_config('app.is_network_admin',$6,true),set_config('app.is_site_admin',$7,true)",[String(scope.admin??false),scope.network??'',scope.site??'',scope.user??'',String(scope.worker??false),String(scope.networkAdmin??false),String(scope.siteAdmin??false)]);
}
