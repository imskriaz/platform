import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormDuplicationCommandKey } from '@platform/api-client/form-duplication-command';
import { routeAdminOperation } from './admin-routes.ts';
import { isAdminOperation } from './router.ts';
import { FormDuplicationCapacityError,FormDuplicationConflictError,FormNotFoundError,FormsForbiddenError } from '../plugins/forms/errors.ts';

test('duplication HTTP requires authentication, routes strict bounded input and preserves recovery status',async()=>{
  const tenant={network_id:'1',network_name:'Network',site_id:'2',site_name:'Site',url:'http://localhost',scope:'site',status:'public',origin:'http://localhost',path_prefix:'/',site_icon_url:null} as Parameters<typeof routeAdminOperation>[2];
  const command_key=createFormDuplicationCommandKey();
  let authenticated=true;
  let fail:Error|undefined;
  let effects=0;
  const runtime={authentication:{session:async()=>authenticated?{authenticated:true,user:{id:'7',platform_admin:false,network_member:true,email:'owner@example.test',display_name:'Owner'}}:{authenticated:false}},forms:{duplicate:async(_tenant:unknown,_actor:unknown,id:string,input:unknown)=>{effects++;assert.equal(id,'9');assert.deepEqual(input,{command_key});if(fail)throw fail;return{id:'10',status:'draft'};}}} as unknown as Parameters<typeof routeAdminOperation>[4];
  const request=(body:unknown={command_key},query='')=>new Request(`http://localhost/api/v1/admin/forms/9/duplicate${query}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  assert.equal(isAdminOperation('duplicateAdminForm'),true);
  authenticated=false;
  assert.equal((await routeAdminOperation('duplicateAdminForm',request(),tenant,{formId:'9'},runtime)).status,401);
  assert.equal(effects,0);authenticated=true;
  const success=await routeAdminOperation('duplicateAdminForm',request(),tenant,{formId:'9'},runtime);
  assert.equal(success.status,200);assert.equal(success.headers.get('cache-control'),'no-store');assert.deepEqual(await success.json(),{id:'10',status:'draft'});
  for(const [error,status] of [[new FormDuplicationConflictError(),409],[new FormDuplicationCapacityError(),429],[new FormNotFoundError(),404],[new FormsForbiddenError(),403]] as const){fail=error;const response=await routeAdminOperation('duplicateAdminForm',request(),tenant,{formId:'9'},runtime);assert.equal(response.status,status);assert.equal(response.headers.get('cache-control'),'no-store');}
  fail=undefined;
  assert.equal((await routeAdminOperation('duplicateAdminForm',request({command_key,unknown:true}),tenant,{formId:'9'},runtime)).status,400);
  assert.equal((await routeAdminOperation('duplicateAdminForm',request({command_key},'?owner=other'),tenant,{formId:'9'},runtime)).status,400);
});
