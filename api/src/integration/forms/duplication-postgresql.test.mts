import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import assert from 'node:assert/strict';
import { createHash,randomUUID } from 'node:crypto';
import test from 'node:test';
import { Client,type PoolClient } from 'pg';
import { createFieldDefinition,createFieldGroupDefinition,flattenFields } from '@platform/field';
import { createFormCreationCommandKey,formCreationCommandExpiry,formCreationCommandPolicy } from '@platform/api-client/form-creation-command';
import { SiteFieldSchemaRepository } from '../../core/field/schema-repository.ts';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { PostgreSQLFormsRepository } from '@platform/forms/server/repository';
import { replaceFormMeta } from '@platform/forms/server/form-records';
import { FormCreationCapacityError,FormCreationConflictError,FormNotFoundError,FormsForbiddenError } from '@platform/forms/server/errors';
import type { FormsFieldSchemaStore,FormsRequestContext,FormsTransactionRunner } from '@platform/forms/server/types';

const connectionString=process.env.DATABASE_URL;
test('PostgreSQL duplication is atomic, independently configured, owner bound and recoverable for24hours',{
  skip:connectionString?false:'PostgreSQL is required for atomic Forms duplication acceptance.',timeout:45_000,
},async()=>{
  const fixture=await openPostgreSQLTestDatabase();const client=fixture.runtime;
  const db=client as unknown as PoolClient;let serial=0;
  const transact:FormsTransactionRunner=async(context,operation)=>{
    const point=`duplicate_${++serial}`;await client.query(`SAVEPOINT ${point}`);
    try{await authority(client,context);const result=await operation(db);await client.query(`RELEASE SAVEPOINT ${point}`);return result;}
    catch(error){await client.query(`ROLLBACK TO SAVEPOINT ${point}`);await client.query(`RELEASE SAVEPOINT ${point}`);throw error;}
  };
  try{
    await client.query('BEGIN');await client.query('SET LOCAL ROLE app_runtime');await authority(client,{platformAdmin:true});
    const suffix=randomUUID();
    const network=(await client.query("INSERT INTO networks(name) VALUES('Duplication acceptance') RETURNING id::TEXT")).rows[0].id;
    const site=(await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Duplication acceptance',$2,true,'public') RETURNING id::TEXT",[network,`https://duplicate-${suffix}.example.test`])).rows[0].id;
    const otherSite=(await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Other Site',$2,false,'public') RETURNING id::TEXT",[network,`https://duplicate-other-${suffix}.example.test`])).rows[0].id;
    const owner=(await client.query("INSERT INTO users(email,display_name) VALUES($1,'Duplication owner') RETURNING id::TEXT",[`duplicate-${suffix}@example.test`])).rows[0].id;
    const other=(await client.query("INSERT INTO users(email,display_name) VALUES($1,'Duplication other') RETURNING id::TEXT",[`duplicate-other-${suffix}@example.test`])).rows[0].id;
    const administrator=(await client.query("INSERT INTO users(email,display_name) VALUES($1,'Nonmember administrator') RETURNING id::TEXT",[`duplicate-admin-${suffix}@example.test`])).rows[0].id;
    await client.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,$2::BIGINT::TEXT,'member','active',NOW()),($1,$3,$3::BIGINT::TEXT,'member','active',NOW())",[network,owner,other]);
    const context={networkId:network,siteId:site,userId:owner,siteAdmin:true};await authority(client,context);
    const tenant={network_id:network,site_id:site} as TenantContext;
    const request:FormsRequestContext={transactionContext:context,actor:{userId:owner,networkMember:true,platformAdmin:false,networkAdmin:false,siteAdmin:true}};
    const schemas=new SiteFieldSchemaRepository('form');
    const created=await schemas.create(db,{networkId:network,siteId:site},'duplication-acceptance',[createFieldGroupDefinition({key:'page',label:'Page',step:{key:'page_step',label:'Page',sort_order:0},groups:[createFieldGroupDefinition({key:'container',label:'Container',fields:[createFieldDefinition({key:'name',label:'Name',input:{required:true},general:{width:6},default:{type:'custom',value:'Member'}})]})]})]);
    const source=(await client.query("INSERT INTO form(network_id,site_id,field_group_id,created_by_user_id,name,status,view_count) VALUES($1,$2,$3,$4,'Saved source','published',19) RETURNING id::TEXT",[network,site,created.rootGroupId,owner])).rows[0].id;
    const settings={description:'Saved description',submit_label:'Join',save_and_continue:true,confirmation_message:'Default {{ field("name") }}',confirmation:{type:'page' as const,page:'/thanks',message:'Saved {{ field("name") }}'},confirmations:[{key:'vip',name:'VIP',match:'all' as const,conditions:[{field_key:'name',operator:'equals' as const,value:'VIP'}],confirmation:{type:'redirect' as const,url:'https://example.test/vip',message:'VIP'}}],notifications:[{key:'owner',enabled:true,to:['recipient@example.test'],subject:'Saved {{ field("name") }}',body:'Body'}]};
    await replaceFormMeta(db,tenant,source,settings);
    const field=flattenFields(created.schema.groups)[0]!.id!;
    await client.query("INSERT INTO form_data(network_id,site_id,form_id,submission_key,field_id,submitted_by_user_id,value_kind,value_text) VALUES($1,$2,$3,$4,$5,$6,'text','Original response')",[network,site,source,randomUUID(),field,owner]);
    const repo=new PostgreSQLFormsRepository(schemas,transact);
    const saved=await repo.get(tenant,request,source);
    const draftHash=createHash('sha256').update(randomUUID()).digest();
    await repo.saveDraft(tenant,request,source,draftHash,saved.revision,'',new Date(Date.now()+86_400_000),async()=>[],async()=>undefined);
    const key=createFormCreationCommandKey();
    const copied=await repo.duplicate(tenant,request,source,key,async()=>undefined);
    assert.notEqual(copied.id,source);assert.equal(copied.status,'draft');assert.equal(copied.name,'Saved source (copy)');assert.equal(copied.view_count,0);assert.equal(copied.submission_count,0);
    for(const property of ['description','submit_label','save_and_continue','confirmation_message','confirmation','confirmations','notifications'] as const)assert.deepEqual(copied[property],saved[property]);
    assert.notEqual(copied.schema.schema_key,saved.schema.schema_key);assert.notEqual(copied.schema.groups[0]!.id,saved.schema.groups[0]!.id);
    assert.notEqual(flattenFields(copied.schema.groups)[0]!.id,field);assert.deepEqual(flattenFields(copied.schema.groups)[0]!.default,flattenFields(saved.schema.groups)[0]!.default);
    assert.equal((await client.query('SELECT id FROM form_draft WHERE form_id=$1',[copied.id])).rowCount,0);
    assert.equal((await client.query('SELECT id FROM form_data WHERE form_id=$1',[copied.id])).rowCount,0);
    assert.equal((await repo.duplicate(tenant,request,source,key,async()=>undefined)).id,copied.id);
    for(const flag of ['platformAdmin','networkAdmin'] as const){
      const adminKey=createFormCreationCommandKey();
      const adminRequest={...request,actor:{...request.actor!,userId:administrator,networkMember:false,[flag]:true},transactionContext:{...context,userId:administrator,[flag]:true}};
      const owned=await repo.duplicate(tenant,adminRequest,source,adminKey,async()=>undefined);
      assert.equal((await repo.duplicate(tenant,adminRequest,source,adminKey,async()=>undefined)).id,owned.id);
      await transact(adminRequest.transactionContext,async transaction=>{
        assert.equal((await transaction.query('SELECT requester_user_id::TEXT FROM form_creation_command WHERE command_key=$1',[adminKey])).rows[0].requester_user_id,administrator);
        assert.equal((await transaction.query('SELECT created_by_user_id FROM form WHERE id=$1',[owned.id])).rows[0].created_by_user_id,null);
      });
    }
    const contender=new Client({connectionString:fixture.runtimeConnectionString,connectionTimeoutMillis:5_000,statement_timeout:5_000});
    try{await contender.connect();await contender.query('BEGIN');assert.equal((await contender.query('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS acquired',[`form-create-command:${network}:${site}:${key}`])).rows[0].acquired,false);}
    finally{await contender.query('ROLLBACK').catch(()=>undefined);await contender.end();}
    const counts=()=>transact(context,async transaction=>({forms:(await transaction.query('SELECT id FROM form WHERE network_id=$1 AND site_id=$2',[network,site])).rowCount,groups:(await transaction.query('SELECT id FROM field_groups WHERE network_id=$1 AND site_id=$2',[network,site])).rowCount,fields:(await transaction.query('SELECT field.id FROM fields AS field JOIN field_groups AS root ON root.id=field.root_group_id WHERE root.network_id=$1 AND root.site_id=$2',[network,site])).rowCount,metadata:(await transaction.query('SELECT id FROM form_meta WHERE network_id=$1 AND site_id=$2',[network,site])).rowCount,commands:(await transaction.query('SELECT command_key FROM form_creation_command WHERE network_id=$1 AND site_id=$2',[network,site])).rowCount}));
    const before=await counts();
    const failingSchemas:FormsFieldSchemaStore={lockForRead:(...args)=>schemas.lockForRead(...args),lockForWrite:(...args)=>schemas.lockForWrite(...args),read:(...args)=>schemas.read(...args),replace:(...args)=>schemas.replace(...args),create:async(...args)=>{const result=await schemas.create(...args);await args[0].query('SELECT 1 / 0');return result;}};
    const failedKey=createFormCreationCommandKey();
    await assert.rejects(new PostgreSQLFormsRepository(failingSchemas,transact).duplicate(tenant,request,source,failedKey,async()=>undefined),(error:unknown)=>(error as {code?:string}).code==='22012');
    assert.deepEqual(await counts(),before);
    let checks=0;
    await assert.rejects(repo.duplicate(tenant,request,source,createFormCreationCommandKey(),async()=>{if(++checks===2)throw new FormsForbiddenError();}),FormsForbiddenError);
    assert.deepEqual(await counts(),before);
    const recovered=await repo.duplicate(tenant,request,source,failedKey,async()=>undefined);assert.notEqual(recovered.id,copied.id);
    const otherRequest={...request,actor:{...request.actor!,userId:other},transactionContext:{...context,userId:other}};
    const beforeForeign=await counts();
    await assert.rejects(repo.duplicate(tenant,otherRequest,source,key,async()=>undefined),FormCreationConflictError);assert.deepEqual(await counts(),beforeForeign);
    await transact(context,async transaction=>{
      await transaction.query("UPDATE form SET name='Changed source',status='archived' WHERE id=$1",[source]);
      await transaction.query("UPDATE form_meta SET value_text='Changed description' WHERE form_id=$1 AND meta_key='description'",[source]);
      await transaction.query("UPDATE form SET name='Edited destination',status='archived' WHERE id=$1",[copied.id]);
    });
    const replay=await repo.duplicate(tenant,request,source,key,async()=>undefined);assert.equal(replay.id,copied.id);assert.equal(replay.name,'Edited destination');assert.equal(replay.status,'archived');assert.equal(replay.description,'Saved description');
    await assert.rejects(repo.duplicate(tenant,request,recovered.id,key,async()=>undefined),FormCreationConflictError);
    await assert.rejects(repo.duplicate(tenant,request,source,key,async()=>{throw new FormsForbiddenError();}),FormsForbiddenError);
    const deletable=await repo.create(tenant,request,{name:'Deletable source',command_key:createFormCreationCommandKey()},async()=>undefined);const deletionKey=createFormCreationCommandKey();
    const destination=await repo.duplicate(tenant,request,deletable.id,deletionKey,async()=>undefined);
    await transact(context,transaction=>transaction.query('DELETE FROM form WHERE id=$1',[deletable.id]));
    assert.equal((await repo.duplicate(tenant,request,deletable.id,deletionKey,async()=>undefined)).id,destination.id);
    await transact(context,transaction=>transaction.query('DELETE FROM form WHERE id=$1',[destination.id]));
    const afterDelete=await counts();await assert.rejects(repo.duplicate(tenant,request,deletable.id,deletionKey,async()=>undefined),FormNotFoundError);assert.deepEqual(await counts(),afterDelete);
    for(const scope of [{site_id:otherSite},{network_id:String(BigInt(network)+100000n)}]){
      const wrong={...tenant,...scope};await assert.rejects(repo.duplicate(wrong,{...request,transactionContext:{...context,networkId:wrong.network_id,siteId:wrong.site_id}},source,key,async()=>undefined),FormNotFoundError);
    }
    await transact({...context,userId:other,platformAdmin:true},async transaction=>assert.equal((await transaction.query('SELECT command_key FROM form_creation_command WHERE command_key=$1',[key])).rowCount,0));
    await transact(context,async transaction=>{
      const privileges=(await transaction.query("SELECT has_table_privilege('app_runtime','form_creation_command','SELECT') AS read,has_table_privilege('app_runtime','form_creation_command','INSERT') AS insert,has_table_privilege('app_runtime','form_creation_command','UPDATE') AS update,has_table_privilege('app_runtime','form_creation_command','DELETE') AS delete")).rows[0];assert.deepEqual(privileges,{read:true,insert:true,update:false,delete:true});
      assert.equal((await transaction.query("SELECT relforcerowsecurity FROM pg_class WHERE oid='form_creation_command'::regclass")).rows[0].relforcerowsecurity,true);
      await transaction.query('SET LOCAL enable_seqscan=off');
      const report=(await transaction.query(`EXPLAIN (FORMAT JSON)
        SELECT command_action,request_fingerprint,destination_form_id::TEXT FROM form_creation_command
        WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND requester_user_id=$3::BIGINT AND command_key=$4::UUID
      `,[network,site,owner,key])).rows[0]?.['QUERY PLAN']?.[0];
      assert.ok(report?.Plan,'Owner-scoped replay must return a query plan.');
      const nodes:Record<string,unknown>[]=[];
      const visit=(node:Record<string,unknown>):void=>{nodes.push(node);if(Array.isArray(node.Plans))for(const child of node.Plans)visit(child);};
      visit(report.Plan);
      assert.ok(nodes.some(node=>/^(?:Index(?: Only)? Scan|Bitmap Index Scan)$/u.test(String(node['Node Type']))
        && String(node['Index Name']).startsWith('form_creation_command_')
        && ['network_id','site_id','command_key'].every(column=>String(node['Index Cond']).includes(column))),
      'Owner-scoped replay must constrain the tenant, Site and command key through an index.');
      assert.ok(!nodes.some(node=>node['Node Type']==='Seq Scan'&&node['Relation Name']==='form_creation_command'));
    });
    assert.equal((await transact(context,transaction=>transaction.query('DELETE FROM form_creation_command WHERE command_key=$1',[key]))).rowCount,0);
    await assert.rejects(transact(context,transaction=>transaction.query('UPDATE form_creation_command SET destination_form_id=destination_form_id WHERE command_key=$1',[key])),(error:unknown)=>(error as {code?:string}).code==='42501');
    const forged=createFormCreationCommandKey();const forgedExpiry=new Date(formCreationCommandExpiry(forged)!);
    await assert.rejects(transact(context,transaction=>transaction.query(`INSERT INTO form_creation_command(network_id,site_id,requester_user_id,command_key,source_form_id,destination_form_id,expires_at,command_action,request_fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7,'duplicate',encode(sha256(convert_to('duplicate:'||($5::BIGINT)::TEXT,'UTF8')),'hex'))`,[network,site,other,forged,source,copied.id,forgedExpiry])),(error:unknown)=>(error as {code?:string}).code==='42501');
    await assert.rejects(transact(context,transaction=>transaction.query(`INSERT INTO form_creation_command(network_id,site_id,requester_user_id,command_key,source_form_id,destination_form_id,expires_at,command_action,request_fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7,'duplicate',encode(sha256(convert_to('duplicate:'||($5::BIGINT)::TEXT,'UTF8')),'hex'))`,[network,site,owner,forged,source,copied.id,new Date(forgedExpiry.valueOf()+1)])),(error:unknown)=>(error as {code?:string}).code==='23514');
    // Capacity assertions roll back. Expired immutable seeds use the owner
    // connection solely inside the disposable acceptance database.
    await client.query('SAVEPOINT capacity');await authority(client,context);
    const used=(await counts()).commands!;
    const keys=Array.from({length:formCreationCommandPolicy.maximumPendingPerUserSite-used},()=>createFormCreationCommandKey());
    await client.query(`INSERT INTO form_creation_command(network_id,site_id,requester_user_id,command_key,source_form_id,destination_form_id,expires_at,command_action,request_fingerprint) SELECT $1,$2,$3,key,$4,$5,TIMESTAMPTZ 'epoch'+((('x'||replace(left(key::TEXT,13),'-',''))::BIT(48)::BIGINT+86400000)*INTERVAL '1 millisecond'),'duplicate',encode(sha256(convert_to('duplicate:'||($4::BIGINT)::TEXT,'UTF8')),'hex') FROM unnest($6::UUID[]) key`,[network,site,owner,source,copied.id,keys]);
    const fullBefore=await counts();await assert.rejects(repo.duplicate(tenant,request,source,createFormCreationCommandKey(),async()=>undefined),FormCreationCapacityError);assert.deepEqual(await counts(),fullBefore);
    await client.query('ROLLBACK TO SAVEPOINT capacity');await client.query('RELEASE SAVEPOINT capacity');
    const expired=createFormCreationCommandKey(Date.now()-formCreationCommandPolicy.lifetimeMs-60_000);
    await fixture.ownerFixture(async ownerClient=>{
      await ownerClient.query(`INSERT INTO form_creation_command(network_id,site_id,requester_user_id,command_key,source_form_id,destination_form_id,expires_at,command_action,request_fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7,'duplicate',encode(sha256(convert_to('duplicate:'||($5::BIGINT)::TEXT,'UTF8')),'hex'))`,[network,site,owner,expired,source,copied.id,new Date(formCreationCommandExpiry(expired,Date.now()-86_400_000)!)]);
    });await authority(client,context);
    const expiredBefore=await counts();await assert.rejects(repo.duplicate(tenant,request,source,expired,async()=>undefined),FormCreationConflictError);assert.deepEqual(await counts(),expiredBefore);
    await transact(context,transaction=>transaction.query('DELETE FROM form_creation_command WHERE command_key=$1',[expired]));
    await assert.rejects(repo.duplicate(tenant,request,source,expired,async()=>undefined),FormCreationConflictError);
    await assert.rejects(repo.duplicate(tenant,request,source,createFormCreationCommandKey(Date.now()+31_000),async()=>undefined),FormCreationConflictError);
    const expiredKeys=Array.from({length:formCreationCommandPolicy.cleanupBatch+1},()=>createFormCreationCommandKey(Date.now()-86_460_000));
    await fixture.ownerFixture(async ownerClient=>{
      await ownerClient.query(`INSERT INTO form_creation_command(network_id,site_id,requester_user_id,command_key,source_form_id,destination_form_id,expires_at,command_action,request_fingerprint) SELECT $1,$2,$3,key,$4,$5,TIMESTAMPTZ 'epoch'+((('x'||replace(left(key::TEXT,13),'-',''))::BIT(48)::BIGINT+86400000)*INTERVAL '1 millisecond'),'duplicate',encode(sha256(convert_to('duplicate:'||($4::BIGINT)::TEXT,'UTF8')),'hex') FROM unnest($6::UUID[]) key`,[network,site,owner,source,copied.id,expiredKeys]);
    });await authority(client,context);
    const retainedBefore=await counts();
    await repo.duplicate(tenant,request,source,createFormCreationCommandKey(),async()=>undefined);
    assert.equal((await counts()).commands,retainedBefore.commands!-formCreationCommandPolicy.cleanupBatch+1);
    assert.equal((await client.query('SELECT command_key FROM form_creation_command WHERE expires_at<=clock_timestamp() AND network_id=$1 AND site_id=$2',[network,site])).rowCount,1);
  }finally{await client.query('ROLLBACK').catch(()=>undefined);await fixture.close();}
});

async function authority(client:Client,context:TransactionContext){await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.is_network_admin',$2,true),set_config('app.is_site_admin',$3,true),set_config('app.network_id',$4,true),set_config('app.site_id',$5,true),set_config('app.user_id',$6,true),set_config('app.task_worker',$7,true)",[String(context.platformAdmin??false),String(context.networkAdmin??false),String(context.siteAdmin??false),context.networkId??'',context.siteId??'',context.userId??'',String(context.taskWorker??false)]);}
