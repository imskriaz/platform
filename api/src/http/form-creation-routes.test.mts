import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import { routeAdminOperation } from './admin-routes.ts';
import { isAdminOperation } from './router.ts';
import { FormCreationCapacityError,FormCreationConflictError,FormNotFoundError,FormsForbiddenError } from '../plugins/forms/errors.ts';

test('creation and owner recovery HTTP are authenticated, strict and never cached',async()=>{
  const tenant={network_id:'1',site_id:'2',url:'http://localhost',scope:'site',status:'public'} as Parameters<typeof routeAdminOperation>[2];
  const command_key=createFormCreationCommandKey();let authenticated=true;let fail:Error|undefined;let creates=0;let reads=0;
  const runtime={authentication:{session:async()=>authenticated?{authenticated:true,user:{id:'7',platform_admin:false,network_member:true,email:'owner@example.test',display_name:'Owner'}}:{authenticated:false}},forms:{
    create:async(_tenant:unknown,_actor:unknown,input:unknown)=>{creates++;assert.deepEqual(input,{name:'Example',command_key});if(fail)throw fail;return{id:'10',status:'draft'};},
    getCreation:async(_tenant:unknown,_actor:unknown,key:string)=>{reads++;assert.equal(key,command_key);if(fail)throw fail;return{id:'10',status:'archived'};},
  }} as unknown as Parameters<typeof routeAdminOperation>[4];
  const post=(body:unknown={name:'Example',command_key},query='')=>new Request(`http://localhost/api/v1/admin/forms${query}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const get=(query='')=>new Request(`http://localhost/api/v1/admin/forms/creations/${command_key}${query}`);
  assert.equal(isAdminOperation('getAdminFormCreation'),true);
  authenticated=false;
  for(const [operation,request,params] of [['createAdminForm',post(),{}],['getAdminFormCreation',get(),{commandKey:command_key}]] as const)assert.equal((await routeAdminOperation(operation,request,tenant,params,runtime)).status,401);
  assert.equal(creates+reads,0);authenticated=true;
  const created=await routeAdminOperation('createAdminForm',post(),tenant,{},runtime);assert.equal(created.status,201);assert.equal(created.headers.get('cache-control'),'no-store');assert.deepEqual(await created.json(),{id:'10',status:'draft'});
  const recovered=await routeAdminOperation('getAdminFormCreation',get(),tenant,{commandKey:command_key},runtime);assert.equal(recovered.status,200);assert.equal(recovered.headers.get('cache-control'),'no-store');assert.deepEqual(await recovered.json(),{id:'10',status:'archived'});assert.equal(creates,1);
  for(const [error,status] of [[new FormCreationConflictError(),409],[new FormCreationCapacityError(),429],[new FormNotFoundError(),404],[new FormsForbiddenError(),403]] as const){fail=error;for(const [operation,request,params] of [['createAdminForm',post(),{}],['getAdminFormCreation',get(),{commandKey:command_key}]] as const){const response=await routeAdminOperation(operation,request,tenant,params,runtime);assert.equal(response.status,status);assert.equal(response.headers.get('cache-control'),'no-store');}}
  fail=undefined;
  const before=creates+reads;
  assert.equal((await routeAdminOperation('createAdminForm',post({name:'Example',command_key,unexpected:true}),tenant,{},runtime)).status,400);
  assert.equal((await routeAdminOperation('createAdminForm',post(undefined,'?owner=other'),tenant,{},runtime)).status,400);
  assert.equal((await routeAdminOperation('getAdminFormCreation',get('?owner=other'),tenant,{commandKey:command_key},runtime)).status,400);
  assert.equal(creates+reads,before);
});
