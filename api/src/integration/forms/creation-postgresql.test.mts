import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { Client,type PoolClient } from 'pg';
import { createFormCreationCommandKey,formCreationCommandExpiry,formCreationCommandPolicy } from '@platform/api-client/form-creation-command';
import { formStarterTemplateKeys, formStarterTemplate } from '@platform/forms/server/starter-templates';
import { flattenFields } from '@platform/field';
import { SiteFieldSchemaRepository } from '../../core/field/schema-repository.ts';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { PostgreSQLFormsRepository } from '@platform/forms/server/repository';
import { FormCreationCapacityError,FormCreationConflictError,FormNotFoundError,FormsForbiddenError } from '@platform/forms/server/errors';
import { createFormInput } from '@platform/forms/server/validation';
import { formCreationFingerprint } from '@platform/forms/server/creation-commands';
import type { FormsFieldSchemaStore,FormsRequestContext,FormsTransactionRunner } from '@platform/forms/server/types';

const connectionString=process.env.DATABASE_URL;
test('PostgreSQL fresh Forms creation is atomic, owner bound and shares durable copy admission',{
  skip:connectionString?false:'PostgreSQL is required for atomic Forms creation acceptance.',timeout:45_000,
},async()=>{
  const fixture=await openPostgreSQLTestDatabase();const client=fixture.runtime;const db=client as unknown as PoolClient;let serial=0;
  const transaction=(fault?:'metadata'|'receipt'):FormsTransactionRunner=>async(context,operation)=>{
    const point=`creation_${++serial}`;await client.query(`SAVEPOINT ${point}`);
    try{
      await authority(client,context);
      const connection=fault?new Proxy(db,{get(target,property){if(property!=='query')return Reflect.get(target,property);return async(...args:unknown[])=>{const sql=String(args[0]);const result=await Reflect.apply(target.query,target,args);if(sql.includes(fault==='metadata'?'INSERT INTO form_meta':'INSERT INTO form_creation_command'))throw Object.assign(new Error('Storage full'),{code:'53100'});return result;};}}):db;
      const result=await operation(connection);await client.query(`RELEASE SAVEPOINT ${point}`);return result;
    }catch(error){await client.query(`ROLLBACK TO SAVEPOINT ${point}`);await client.query(`RELEASE SAVEPOINT ${point}`);throw error;}
  };
  const transact=transaction();
  try{
    await client.query('BEGIN');await client.query('SET LOCAL ROLE app_runtime');await authority(client,{platformAdmin:true});const suffix=randomUUID();
    const network=(await client.query("INSERT INTO networks(name) VALUES('Creation acceptance') RETURNING id::TEXT")).rows[0].id;
    const site=(await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Creation acceptance',$2,true,'public') RETURNING id::TEXT",[network,`https://creation-${suffix}.example.test`])).rows[0].id;
    const otherSite=(await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Other Site',$2,false,'public') RETURNING id::TEXT",[network,`https://creation-other-${suffix}.example.test`])).rows[0].id;
    const owner=(await client.query("INSERT INTO users(email,display_name) VALUES($1,'Creation owner') RETURNING id::TEXT",[`creation-${suffix}@example.test`])).rows[0].id;
    const other=(await client.query("INSERT INTO users(email,display_name) VALUES($1,'Creation other') RETURNING id::TEXT",[`creation-other-${suffix}@example.test`])).rows[0].id;
    const administrator=(await client.query("INSERT INTO users(email,display_name) VALUES($1,'Nonmember administrator') RETURNING id::TEXT",[`creation-admin-${suffix}@example.test`])).rows[0].id;
    await client.query("INSERT INTO user_data(network_id,user_id,member_slug,role,status,joined_at) VALUES($1,$2,$2::BIGINT::TEXT,'member','active',NOW()),($1,$3,$3::BIGINT::TEXT,'member','active',NOW())",[network,owner,other]);
    const context={networkId:network,siteId:site,userId:owner,siteAdmin:true};const tenant={network_id:network,site_id:site} as TenantContext;
    const request:FormsRequestContext={transactionContext:context,actor:{userId:owner,networkMember:true,platformAdmin:false,networkAdmin:false,siteAdmin:true}};
    const schemas=new SiteFieldSchemaRepository('form');const repo=new PostgreSQLFormsRepository(schemas,transact);const permit=async()=>undefined;
    const counts=()=>transact(context,async connection=>({forms:(await connection.query('SELECT id FROM form WHERE network_id=$1 AND site_id=$2',[network,site])).rowCount,groups:(await connection.query('SELECT id FROM field_groups WHERE network_id=$1 AND site_id=$2',[network,site])).rowCount,fields:(await connection.query('SELECT f.id FROM fields f JOIN field_groups g ON g.id=f.root_group_id WHERE g.network_id=$1 AND g.site_id=$2',[network,site])).rowCount,metadata:(await connection.query('SELECT id FROM form_meta WHERE network_id=$1 AND site_id=$2',[network,site])).rowCount,commands:(await connection.query('SELECT command_key FROM form_creation_command WHERE network_id=$1 AND site_id=$2',[network,site])).rowCount}));
    const key=createFormCreationCommandKey();const input=createFormInput({name:'  First Form  ',command_key:key});let checks=0;
    const created=await repo.create(tenant,request,input,async()=>{checks++;});assert.equal(checks,2);assert.equal(created.name,'First Form');assert.equal(created.status,'draft');assert.equal(created.schema.groups.length,1);assert.equal(created.schema.groups[0]!.fields.length,0);assert.equal(created.view_count,0);assert.equal(created.submission_count,0);assert.equal(created.description,'');assert.equal(created.submit_label,'Submit');assert.equal(created.save_and_continue,false);
    const initial=await counts();assert.equal((await repo.create(tenant,request,input,permit)).id,created.id);assert.equal((await repo.getCreation(tenant,request,key,permit)).id,created.id);assert.deepEqual(await counts(),initial);
    const command=(await client.query('SELECT command_action,request_fingerprint,source_form_id,requester_user_id::TEXT,expires_at FROM form_creation_command WHERE command_key=$1',[key])).rows[0];assert.equal(command.command_action,'create');assert.equal(command.request_fingerprint,formCreationFingerprint('create','First Form'));assert.equal(command.source_form_id,null);assert.equal(command.requester_user_id,owner);assert.equal(command.expires_at.valueOf(),formCreationCommandExpiry(key));
    await assert.rejects(repo.create(tenant,request,{...input,name:'Changed intent'},permit),FormCreationConflictError);
    await assert.rejects(repo.duplicate(tenant,request,created.id,key,permit),FormCreationConflictError);
    const copyKey=createFormCreationCommandKey();const copied=await repo.duplicate(tenant,request,created.id,copyKey,permit);
    await assert.rejects(repo.create(tenant,request,{name:'First Form',command_key:copyKey},permit),FormCreationConflictError);assert.equal((await repo.getCreation(tenant,request,copyKey,permit)).id,copied.id);
    await transact(context,connection=>connection.query("UPDATE form SET name='Edited destination',status='archived' WHERE id=$1",[created.id]));
    const replay=await repo.create(tenant,request,input,permit);assert.equal(replay.name,'Edited destination');assert.equal(replay.status,'archived');assert.equal((await repo.getCreation(tenant,request,key,permit)).name,'Edited destination');
    const starterSchemas = new Set<string>();
    for (const template_key of formStarterTemplateKeys) {
      const templateInput = { name: 'Starter', command_key: createFormCreationCommandKey(), template_key };
      const starter = await repo.create(tenant, request, templateInput, permit);
      assert.equal(starter.status, 'draft'); assert.deepEqual(starter.notifications, []);
      assert.ok(!starterSchemas.has(starter.schema.schema_key)); starterSchemas.add(starter.schema.schema_key);
      assert.equal(starter.description, formStarterTemplate(template_key).description);
      assert.deepEqual(flattenFields(starter.schema.groups).map((field) => field.key), flattenFields(formStarterTemplate(template_key).groups).map((field) => field.key));
      assert.equal((await repo.create(tenant, request, templateInput, permit)).id, starter.id);
      assert.equal((await repo.getCreation(tenant, request, templateInput.command_key, permit)).id, starter.id);
      const independent = await repo.create(tenant, request, { ...templateInput, command_key: createFormCreationCommandKey() }, permit);
      assert.notEqual(independent.id, starter.id); assert.notEqual(independent.schema.schema_key, starter.schema.schema_key);
      await repo.replace(tenant, request, starter.id, { ...starter, schema: { ...starter.schema, groups: starter.schema.groups.map((group) => ({ ...group, fields: group.fields.map((field, index) => index === 0 ? { ...field, general: { ...field.general, label: 'Edited starter field' } } : field) })) } });
      assert.notEqual(flattenFields((await repo.get(tenant, request, independent.id)).schema.groups)[0]!.general.label, 'Edited starter field');
      const priorCounts = await counts();
      await assert.rejects(repo.create(tenant, request, { ...templateInput, template_key: template_key === 'contact-v1' ? 'feedback-v1' : 'contact-v1' }, permit), FormCreationConflictError);
      await assert.rejects(repo.create(tenant, request, { name: templateInput.name, command_key: templateInput.command_key }, permit), FormCreationConflictError);
      await assert.rejects(repo.create(tenant, request, { name: JSON.stringify([templateInput.name, template_key]), command_key: templateInput.command_key }, permit), FormCreationConflictError);
      assert.deepEqual(await counts(), priorCounts);
    }
    const unknown=createFormCreationCommandKey();const beforeMissing=await counts();await assert.rejects(repo.getCreation(tenant,request,unknown,permit),FormNotFoundError);assert.deepEqual(await counts(),beforeMissing);
    const foreign={...request,actor:{...request.actor!,userId:other},transactionContext:{...context,userId:other}};
    await assert.rejects(repo.getCreation(tenant,foreign,key,permit),FormNotFoundError);await assert.rejects(repo.create(tenant,foreign,input,permit),FormCreationConflictError);assert.deepEqual(await counts(),beforeMissing);
    for(const scope of [{site_id:otherSite},{network_id:String(BigInt(network)+100000n)}]){const wrong={...tenant,...scope};await assert.rejects(repo.getCreation(wrong,{...request,transactionContext:{...context,networkId:wrong.network_id,siteId:wrong.site_id}},key,permit),FormNotFoundError);}
    for(const flag of ['platformAdmin','networkAdmin'] as const){const adminKey=createFormCreationCommandKey();const adminRequest={...request,actor:{...request.actor!,userId:administrator,networkMember:false,[flag]:true},transactionContext:{...context,userId:administrator,[flag]:true}};const owned=await repo.create(tenant,adminRequest,{name:'Admin-owned',command_key:adminKey},permit);assert.equal((await repo.getCreation(tenant,adminRequest,adminKey,permit)).id,owned.id);await transact(adminRequest.transactionContext,async connection=>{assert.equal((await connection.query('SELECT requester_user_id::TEXT FROM form_creation_command WHERE command_key=$1',[adminKey])).rows[0].requester_user_id,administrator);assert.equal((await connection.query('SELECT created_by_user_id FROM form WHERE id=$1',[owned.id])).rows[0].created_by_user_id,null);});}
    const contender=new Client({connectionString:fixture.runtimeConnectionString,connectionTimeoutMillis:5_000,statement_timeout:5_000});try{await contender.connect();await contender.query('BEGIN');for(const identity of [`form-create-command:${network}:${site}:${key}`,`form-create-owner:${network}:${site}:${owner}`])assert.equal((await contender.query('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS acquired',[identity])).rows[0].acquired,false);}finally{await contender.query('ROLLBACK').catch(()=>undefined);await contender.end();}
    const failureBefore=await counts();
    const failingSchemas:FormsFieldSchemaStore={lockForRead:(...args)=>schemas.lockForRead(...args),lockForWrite:(...args)=>schemas.lockForWrite(...args),read:(...args)=>schemas.read(...args),replace:(...args)=>schemas.replace(...args),create:async(...args)=>{await schemas.create(...args);throw new Error('Schema dependency failed');}};
    const schemaKey=createFormCreationCommandKey();await assert.rejects(new PostgreSQLFormsRepository(failingSchemas,transact).create(tenant,request,{name:'Retry schema',command_key:schemaKey},permit),/Schema dependency failed/u);assert.deepEqual(await counts(),failureBefore);
    const storageRetries:import('@platform/forms/server/types').CreateFormInput[]=[];
    for(const fault of ['metadata','receipt'] as const){const failedKey=createFormCreationCommandKey();await assert.rejects(new PostgreSQLFormsRepository(schemas,transaction(fault)).create(tenant,request,{name:'Retry storage',command_key:failedKey},permit),(error:unknown)=>(error as {code?:string}).code==='53100');assert.deepEqual(await counts(),failureBefore);await assert.rejects(repo.getCreation(tenant,request,failedKey,permit),FormNotFoundError);storageRetries.push({name:'Retry storage',command_key:failedKey});}
    for (const fault of ['metadata', 'receipt'] as const) {
      const retry = { name: 'Retry starter storage', command_key: createFormCreationCommandKey(), template_key: 'registration-v1' as const };
      await assert.rejects(new PostgreSQLFormsRepository(schemas, transaction(fault)).create(tenant, request, retry, permit), (error: unknown) => (error as { code?: string }).code === '53100');
      assert.deepEqual(await counts(), failureBefore);
      await assert.rejects(repo.getCreation(tenant, request, retry.command_key, permit), FormNotFoundError);
      storageRetries.push(retry);
    }
    const revokedKey=createFormCreationCommandKey();let permissions=0;await assert.rejects(repo.create(tenant,request,{name:'Revoked',command_key:revokedKey},async()=>{if(++permissions===2)throw new FormsForbiddenError();}),FormsForbiddenError);assert.deepEqual(await counts(),failureBefore);
    await assert.rejects(repo.getCreation(tenant,request,key,async()=>{throw new FormsForbiddenError();}),FormsForbiddenError);
    const timeoutKey=createFormCreationCommandKey();const timeoutSchemas:FormsFieldSchemaStore={...failingSchemas,create:async(...args)=>{const result=await schemas.create(...args);await args[0].query("SET LOCAL statement_timeout = '5s'");await args[0].query('SELECT pg_sleep(6)');return result;}};
    await assert.rejects(new PostgreSQLFormsRepository(timeoutSchemas,transact).create(tenant,request,{name:'Retry timeout',command_key:timeoutKey},permit),(error:unknown)=>(error as {code?:string}).code==='57014');assert.deepEqual(await counts(),failureBefore);
    for(const retried of [{name:'Retry schema',command_key:schemaKey},{name:'Retry timeout',command_key:timeoutKey},...storageRetries])assert.equal((await repo.create(tenant,request,retried,permit)).status,'draft');
    const removableKey=createFormCreationCommandKey();const removable=await repo.create(tenant,request,{name:'Deleted destination',command_key:removableKey},permit);await transact(context,connection=>connection.query('DELETE FROM form WHERE id=$1',[removable.id]));const deletedBefore=await counts();await assert.rejects(repo.getCreation(tenant,request,removableKey,permit),FormNotFoundError);await assert.rejects(repo.create(tenant,request,{name:'Deleted destination',command_key:removableKey},permit),FormNotFoundError);assert.deepEqual(await counts(),deletedBefore);
    await client.query('SAVEPOINT shared_capacity');await authority(client,context);
    const used=Number((await client.query('SELECT COUNT(*)::TEXT AS total FROM form_creation_command WHERE network_id=$1 AND site_id=$2 AND requester_user_id=$3',[network,site,owner])).rows[0].total);
    const keys=Array.from({length:formCreationCommandPolicy.maximumPendingPerUserSite-used},()=>createFormCreationCommandKey());
    await client.query(`INSERT INTO form_creation_command(network_id,site_id,requester_user_id,command_key,command_action,request_fingerprint,source_form_id,destination_form_id,expires_at) SELECT $1,$2,$3,key,CASE WHEN ord%2=0 THEN 'create' ELSE 'duplicate' END,CASE WHEN ord%2=0 THEN $5 ELSE $6 END,CASE WHEN ord%2=0 THEN NULL ELSE $4::BIGINT END,$4,TIMESTAMPTZ 'epoch'+((('x'||replace(left(key::TEXT,13),'-',''))::BIT(48)::BIGINT+86400000)*INTERVAL '1 millisecond') FROM unnest($7::UUID[]) WITH ORDINALITY AS seeded(key,ord)`,[network,site,owner,created.id,formCreationFingerprint('create','seed'),formCreationFingerprint('duplicate',created.id),keys]);
    const fullBefore=await counts();await assert.rejects(repo.create(tenant,request,{name:'Full',command_key:createFormCreationCommandKey()},permit),FormCreationCapacityError);await assert.rejects(repo.duplicate(tenant,request,copied.id,createFormCreationCommandKey(),permit),FormCreationCapacityError);assert.deepEqual(await counts(),fullBefore);assert.equal((await repo.getCreation(tenant,request,key,permit)).id,created.id);
    await client.query('ROLLBACK TO SAVEPOINT shared_capacity');await client.query('RELEASE SAVEPOINT shared_capacity');
    const expired=createFormCreationCommandKey(Date.now()-formCreationCommandPolicy.lifetimeMs-60_000);const expiredTime=new Date(formCreationCommandExpiry(expired,Date.now()-86_400_000)!);
    await fixture.ownerFixture(async ownerClient=>{await ownerClient.query("INSERT INTO form_creation_command(network_id,site_id,requester_user_id,command_key,command_action,request_fingerprint,source_form_id,destination_form_id,expires_at) VALUES($1,$2,$3,$4,'create',$5,NULL,$6,$7)",[network,site,owner,expired,formCreationFingerprint('create','Expired'),created.id,expiredTime]);});await authority(client,context);
    for(let attempt=0;attempt<2;attempt++){await assert.rejects(repo.getCreation(tenant,request,expired,permit),FormCreationConflictError);await assert.rejects(repo.create(tenant,request,{name:'Expired',command_key:expired},permit),FormCreationConflictError);if(attempt===0)assert.equal((await transact(context,connection=>connection.query('DELETE FROM form_creation_command WHERE command_key=$1',[expired]))).rowCount,1);}
    for(const bad of ['bad',createFormCreationCommandKey(Date.now()+31_000)]){await assert.rejects(repo.create(tenant,request,{name:'Invalid',command_key:bad},permit),FormCreationConflictError);await assert.rejects(repo.getCreation(tenant,request,bad,permit),FormCreationConflictError);}
    const expiredKeys=Array.from({length:formCreationCommandPolicy.cleanupBatch+1},()=>createFormCreationCommandKey(Date.now()-86_460_000));await fixture.ownerFixture(async ownerClient=>{await ownerClient.query(`INSERT INTO form_creation_command(network_id,site_id,requester_user_id,command_key,command_action,request_fingerprint,source_form_id,destination_form_id,expires_at) SELECT $1,$2,$3,key,'create',$5,NULL,$4,TIMESTAMPTZ 'epoch'+((('x'||replace(left(key::TEXT,13),'-',''))::BIT(48)::BIGINT+86400000)*INTERVAL '1 millisecond') FROM unnest($6::UUID[]) key`,[network,site,owner,created.id,formCreationFingerprint('create','Pruned'),expiredKeys]);});await authority(client,context);
    const retained=await counts();await repo.create(tenant,request,{name:'After pruning',command_key:createFormCreationCommandKey()},permit);assert.equal((await counts()).commands,retained.commands!-formCreationCommandPolicy.cleanupBatch+1);assert.equal((await client.query('SELECT command_key FROM form_creation_command WHERE network_id=$1 AND site_id=$2 AND expires_at<=clock_timestamp()',[network,site])).rowCount,1);
  }finally{await client.query('ROLLBACK').catch(()=>undefined);await fixture.close();}
});
async function authority(client:Client,context:TransactionContext){await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.is_network_admin',$2,true),set_config('app.is_site_admin',$3,true),set_config('app.network_id',$4,true),set_config('app.site_id',$5,true),set_config('app.user_id',$6,true),set_config('app.task_worker',$7,true)",[String(context.platformAdmin??false),String(context.networkAdmin??false),String(context.siteAdmin??false),context.networkId??'',context.siteId??'',context.userId??'',String(context.taskWorker??false)]);}
