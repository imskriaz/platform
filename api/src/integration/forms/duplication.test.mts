import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createFieldDefinition, createFieldGroupDefinition } from '@platform/field';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import { duplicatedFormName,independentGroups } from '@platform/forms/server/duplication';
import { duplicateFormInput } from '@platform/forms/server/validation';
import { InvalidFormInputError } from '@platform/forms/server/errors';
import { lockedFormById } from '@platform/forms/server/form-records';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { formCreationCleanupTask } from '@platform/forms/server/creation-maintenance';

test('saved nested schemas clone independently while keeping settings and field-key references', () => {
  const field = {...createFieldDefinition({key:'name',label:'Name',input:{required:true},general:{width:6},default:{type:'custom',value:'Member'}}),id:'13'};
  const groups = [{...createFieldGroupDefinition({key:'page',label:'Page',groups:[{...createFieldGroupDefinition({key:'container',label:'Container',fields:[field]}),id:'12'}]}),id:'11'}];
  const copied = independentGroups(groups);
  assert.equal(copied[0]?.id,undefined);
  assert.equal(copied[0]?.groups[0]?.id,undefined);
  assert.equal(copied[0]?.groups[0]?.fields[0]?.id,undefined);
  assert.deepEqual(copied[0]?.groups[0]?.fields[0]?.input,field.input);
  assert.equal(copied[0]?.groups[0]?.fields[0]?.general.width,6);
  copied[0]!.groups[0]!.fields[0]!.general.label='Changed';
  assert.equal(field.general.label,'Name');
});

test('duplication input admits only a native command identity; transaction owns expiry', () => {
  const command_key=createFormCreationCommandKey();
  assert.deepEqual(duplicateFormInput({command_key}),{command_key});
  for (const input of [{}, {command_key:'bad'}, {command_key,source_form_id:'7'}]) assert.throws(()=>duplicateFormInput(input),InvalidFormInputError);
  const expired=createFormCreationCommandKey(Date.now()-86_400_001);
  assert.deepEqual(duplicateFormInput({command_key:expired}),{command_key:expired});
});

test('copied names preserve Unicode at the200 UTF16 boundary',()=>{
  assert.equal(duplicatedFormName('a'.repeat(192)+'😀rest'),'a'.repeat(192)+' (copy)');
  const full=duplicatedFormName('a'.repeat(191)+'😀rest');
  assert.equal(full,'a'.repeat(191)+'😀 (copy)');assert.equal(full.length,200);
});


test('definition locks precede a fresh metadata statement after any concurrent wait',async()=>{
  const calls:string[]=[];
  const client={query:async(sql:string)=>{calls.push(sql);return{rows:sql.includes('SELECT form.id::TEXT FROM form')?[{id:'7'}]:[{id:'7',description:'Fresh metadata'}]};}} as unknown as PoolClient;
  const row=await lockedFormById(client,{network_id:'3',site_id:'31'} as TenantContext,'7','SHARE');
  assert.equal(row?.description,'Fresh metadata');assert.equal(calls.length,2);
  assert.match(calls[0]!,/FOR SHARE OF form/u);assert.doesNotMatch(calls[0]!,/form_meta/u);assert.match(calls[1]!,/form_meta/u);
});

test('maintenance cancellation stops before storage and scheduled retention uses the owning bound',async()=>{
  const controller=new AbortController();const reason=new Error('Cancelled');controller.abort(reason);
  await assert.rejects(formCreationCleanupTask.handle({} as never,controller.signal),reason);
  const maintenance=await readFile(new URL('../../../../plugins/forms/src/server/creation-maintenance.ts',import.meta.url),'utf8');
  assert.match(maintenance,/taskWorker:true,signal/u);assert.match(maintenance,/expires_at<=clock_timestamp\(\)/u);
  assert.match(maintenance,/formCreationCommandPolicy.cleanupBatch/u);
  const worker=await readFile(new URL('../../workers/notification-delivery-worker.ts',import.meta.url),'utf8');
  assert.match(worker,/registry.register\(formCreationCleanupTask\)/u);assert.match(worker,/formCreationCleanupSchedule,/u);
});

test('duplication receipt scope, immutable expiry, grants and worker cleanup are explicit migration authorities', async () => {
  const source=(await readFile(new URL('../../../db/migrations/00090_form_duplication_commands.sql',import.meta.url),'utf8'))+
    (await readFile(new URL('../../../db/migrations/00091_form_creation_commands.sql',import.meta.url),'utf8'));
  assert.match(source,/PRIMARY KEY \(network_id, site_id, command_key\)/u);
  assert.match(source,/FORCE ROW LEVEL SECURITY/u);
  assert.match(source,/CHECK \(expires_at = TIMESTAMPTZ 'epoch'/u);
  assert.match(source,/app_network_matches\(network_id\) AND app_site_matches\(site_id\) AND app_user_matches\(requester_user_id\)/u);
  assert.match(source,/REVOKE ALL ON TABLE form_creation_command FROM app_runtime/u);
  assert.match(source,/GRANT SELECT, INSERT, DELETE ON TABLE form_creation_command TO app_runtime/u);
  assert.match(source,/BEFORE UPDATE ON form_creation_command/u);
  assert.match(source,/app_is_task_worker\(\) AND expires_at <= clock_timestamp\(\)/u);
  assert.doesNotMatch(source,/REFERENCES form\(/u);
});
