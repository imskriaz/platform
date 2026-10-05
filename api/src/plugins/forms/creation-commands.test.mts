import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormCreationCommandKey,formCreationCommandPolicy } from '@platform/api-client/form-creation-command';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import type { FormDefinition,FormsFieldSchemaStore } from './types.ts';
import { formCreationFingerprint,getFormCreationCommand,runFormCreationCommand } from './creation-commands.ts';
import { FormCreationCapacityError,FormCreationConflictError,FormNotFoundError,FormsForbiddenError } from './errors.ts';

const tenant={network_id:'3',site_id:'31'} as TenantContext;
const schema={context_key:'form',schema_key:'created',revision:'A'.repeat(43),groups:[]};
const destination={opens_at: null, closes_at: null, response_limit: null, id:'7',field_group_id:'70',name:'Edited destination',view_count:'0',status:'archived',description:'',submit_label:'Submit',save_and_continue:false,confirmation_message:'Received.',submission_count:'0',schema_updated_at:new Date(0),created_at:new Date(0),updated_at:new Date(0)};
const created={id:'7',name:'Example',status:'draft'} as FormDefinition;
const schemas={read:async()=>schema,lockForRead:async()=>undefined} as unknown as FormsFieldSchemaStore;
function storage(options:{prior?:{command_action:string;request_fingerprint:string;destination_form_id:string};capacity?:number;clocks?:number[];collision?:boolean;missing?:boolean}={}){
  let effects=0;let reads=0;let insertions=0;let ticks=0;const calls:{sql:string;values:unknown}[]=[];
  const client={query:async(sql:string,values:unknown)=>{
    calls.push({sql,values});let rows:unknown[]=[];
    if(sql.includes('clock_timestamp())*1000'))rows=[{now_ms:String(options.clocks?.[Math.min(ticks++,options.clocks.length-1)]??Date.now())}];
    else if(sql.includes('SELECT command_action,request_fingerprint'))rows=options.prior?[options.prior]:[];
    else if(sql.includes('COUNT(*)::TEXT AS total'))rows=[{total:String(options.capacity??0)}];
    else if(sql.includes('INSERT INTO form_creation_command')){insertions++;rows=options.collision?[]:[{command_key:'accepted'}];}
    else if(sql.includes('DELETE FROM form_creation_command'))rows=[];
    else if(sql.includes('SELECT form.id::TEXT FROM form'))rows=options.missing?[]:[{id:'7'}];
    else if(sql.includes('FROM form')){reads++;rows=[destination];}
    else assert.match(sql,/pg_advisory_xact_lock|DELETE FROM form_creation_command/u);
    return{rows,rowCount:rows.length};
  }} as unknown as PoolClient;
  return{client,calls,effect:async()=>{effects++;return created;},counts:()=>({effects,reads,insertions})};
}
const authorize=async()=>undefined;
test('creation fingerprints bind action and normalized bounded intent without storing names',()=>{
  assert.match(formCreationFingerprint('create','Example'),/^[a-f0-9]{64}$/u);
  assert.notEqual(formCreationFingerprint('create','7'),formCreationFingerprint('duplicate','7'));
  assert.notEqual(formCreationFingerprint('create','Example'),formCreationFingerprint('create','Changed'));
});
test('fresh creation reserves one bounded owner command and repeats current authorization',async()=>{
  const key=createFormCreationCommandKey();const fixture=storage();let checks=0;
  assert.equal((await runFormCreationCommand(fixture.client,tenant,'101',key,{action:'create',value:'Example',sourceFormId:null},schemas,async()=>{checks++;},fixture.effect)).id,'7');
  assert.deepEqual(fixture.counts(),{effects:1,reads:0,insertions:1});assert.equal(checks,2);
  const insertion=fixture.calls.find(call=>call.sql.includes('INSERT INTO form_creation_command'))!;
  assert.deepEqual((insertion.values as unknown[]).slice(0,8),['3','31','101',key,'create',formCreationFingerprint('create','Example'),null,'7']);
  assert.ok(!(insertion.values as unknown[]).includes('Example'));
  assert.equal((fixture.calls.find(call=>call.sql.includes('DELETE FROM form_creation_command'))!.values as unknown[])[3],formCreationCommandPolicy.cleanupBatch);
});
test('replay and owner lookup return locked current destination without new effects or capacity admission',async()=>{
  const key=createFormCreationCommandKey();const fixture=storage({prior:{command_action:'create',request_fingerprint:formCreationFingerprint('create','Example'),destination_form_id:'7'},capacity:256});
  const replay=await runFormCreationCommand(fixture.client,tenant,'101',key,{action:'create',value:'Example',sourceFormId:null},schemas,authorize,fixture.effect);
  assert.equal(replay.name,'Edited destination');assert.equal(replay.status,'archived');
  assert.equal((await getFormCreationCommand(fixture.client,tenant,'101',key,schemas,authorize)).id,'7');
  assert.deepEqual(fixture.counts(),{effects:0,reads:2,insertions:0});assert.ok(!fixture.calls.some(call=>call.sql.includes('DELETE FROM')));
});
test('changed intent, capacity and missing recovery fail before effects; collision cannot return unaccepted effect',async()=>{
  const key=createFormCreationCommandKey();
  for(const action of ['create','duplicate'] as const){const fixture=storage({prior:{command_action:action,request_fingerprint:formCreationFingerprint(action,'Different'),destination_form_id:'7'}});await assert.rejects(runFormCreationCommand(fixture.client,tenant,'101',key,{action:'create',value:'Example',sourceFormId:null},schemas,authorize,fixture.effect),FormCreationConflictError);assert.equal(fixture.counts().effects,0);}
  const full=storage({capacity:256});await assert.rejects(runFormCreationCommand(full.client,tenant,'101',key,{action:'create',value:'Example',sourceFormId:null},schemas,authorize,full.effect),FormCreationCapacityError);assert.equal(full.counts().effects,0);
  const unknown=storage();await assert.rejects(getFormCreationCommand(unknown.client,tenant,'101',key,schemas,authorize),FormNotFoundError);assert.equal(unknown.counts().effects,0);
  const missing=storage({prior:{command_action:'create',request_fingerprint:formCreationFingerprint('create','Example'),destination_form_id:'7'},missing:true});await assert.rejects(getFormCreationCommand(missing.client,tenant,'101',key,schemas,authorize),FormNotFoundError);assert.equal(missing.counts().effects,0);
  const collision=storage({collision:true});await assert.rejects(runFormCreationCommand(collision.client,tenant,'101',key,{action:'create',value:'Example',sourceFormId:null},schemas,authorize,collision.effect),FormCreationConflictError);
});
test('database deadline is checked after slow dependencies and final permission revocation fails closed',async()=>{
  const now=Date.now();const key=createFormCreationCommandKey(now);const slow=storage({clocks:[now,now+formCreationCommandPolicy.lifetimeMs]});
  await assert.rejects(runFormCreationCommand(slow.client,tenant,'101',key,{action:'create',value:'Example',sourceFormId:null},schemas,authorize,slow.effect),FormCreationConflictError);assert.equal(slow.counts().insertions,0);
  const revoked=storage();let checks=0;await assert.rejects(runFormCreationCommand(revoked.client,tenant,'101',key,{action:'create',value:'Example',sourceFormId:null},schemas,async()=>{if(++checks===2)throw new FormsForbiddenError();},revoked.effect),FormsForbiddenError);
  const expired=storage({clocks:[now+formCreationCommandPolicy.lifetimeMs]});await assert.rejects(getFormCreationCommand(expired.client,tenant,'101',key,schemas,authorize),FormCreationConflictError);assert.equal(expired.counts().reads,0);
});

test('starter replay recovers without effects and template changes conflict before writes', async () => {
  const key = createFormCreationCommandKey();
  const fixture = storage({ prior: { command_action: 'create', request_fingerprint: formCreationFingerprint('create', 'Example', 'contact-v1'), destination_form_id: '7' } });
  const intent = { action: 'create' as const, value: 'Example', sourceFormId: null, templateKey: 'contact-v1' };
  assert.equal((await runFormCreationCommand(fixture.client, tenant, '101', key, intent, schemas, authorize, fixture.effect)).id, '7');
  for (const templateKey of [undefined, 'feedback-v1']) await assert.rejects(runFormCreationCommand(fixture.client, tenant, '101', key, { ...intent, templateKey }, schemas, authorize, fixture.effect), FormCreationConflictError);
  assert.equal(fixture.counts().effects, 0);
});
