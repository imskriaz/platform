import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import { routeAdminOperation } from './admin-routes.ts';
import { isAdminOperation } from './router.ts';
import { FormCreationCapacityError,FormCreationConflictError,FormTemplateCapacityError,FormTemplateConflictError,FormNotFoundError,FormsForbiddenError } from '@platform/forms/server/errors';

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

test('starter inventory is authenticated, strict and uncached; creation forwards selected key', async () => {
  const tenant = { network_id: '1', site_id: '2', url: 'http://localhost', scope: 'site', status: 'public' } as Parameters<typeof routeAdminOperation>[2];
  let authenticated = true; let listings = 0; let forbidden = false;
  const command_key = createFormCreationCommandKey();
  const runtime = { authentication: { session: async () => authenticated ? { authenticated: true, user: { id: '7', platform_admin: false, network_member: true } } : { authenticated: false } }, forms: {
    listTemplates: async () => { listings++; if (forbidden) throw new FormsForbiddenError(); return { items: [] }; },
    create: async (_tenant: unknown, _actor: unknown, input: unknown) => { assert.deepEqual(input, { name: 'Starter', command_key, template_key: 'contact-v1' }); return { id: '10' }; },
  } } as unknown as Parameters<typeof routeAdminOperation>[4];
  const request = () => new Request('http://localhost/api/v1/admin/forms/templates');
  assert.equal(isAdminOperation('listAdminFormTemplates'), true);
  authenticated = false;
  assert.equal((await routeAdminOperation('listAdminFormTemplates', request(), tenant, {}, runtime)).status, 401);
  assert.equal(listings, 0); authenticated = true;
  const response = await routeAdminOperation('listAdminFormTemplates', request(), tenant, {}, runtime);
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal((await routeAdminOperation('listAdminFormTemplates', new Request(`${request().url}?unexpected=1`), tenant, {}, runtime)).status, 400);
  assert.equal(listings, 1); forbidden = true;
  assert.equal((await routeAdminOperation('listAdminFormTemplates', request(), tenant, {}, runtime)).status, 403);
  const post = new Request('http://localhost/api/v1/admin/forms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Starter', command_key, template_key: 'contact-v1' }) });
  assert.equal((await routeAdminOperation('createAdminForm', post, tenant, {}, runtime)).status, 201);
});

test('owner template HTTP routes are authenticated, bounded, and uncached', async () => {
  let failure: Error | undefined;
  const tenant = { network_id: '1', site_id: '2', url: 'http://localhost', scope: 'site', status: 'public' } as Parameters<typeof routeAdminOperation>[2];
  const runtime = { authentication: { session: async () => ({ authenticated: true, user: { id: '7', platform_admin: false, network_member: true } }) }, forms: {
    saveTemplate: async (_tenant: unknown, _actor: unknown, input: unknown) => { assert.deepEqual(input, { name: 'Saved', description: '', schema: { context_key: 'form' } }); if (failure) throw failure; return { key: 'user-550e8400-e29b-41d4-a716-446655440000' }; },
    deleteTemplate: async (_tenant: unknown, _actor: unknown, key: unknown) => { assert.equal(key, 'user-550e8400-e29b-41d4-a716-446655440000'); return { deleted: true }; },
  } } as unknown as Parameters<typeof routeAdminOperation>[4];
  const post = new Request('http://localhost/api/v1/admin/forms/templates', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Saved', description: '', schema: { context_key: 'form' } }) });
  const created = await routeAdminOperation('createAdminFormTemplate', post, tenant, {}, runtime);
  assert.equal(created.status, 201); assert.equal(created.headers.get('cache-control'), 'no-store');
  const deleted = await routeAdminOperation('deleteAdminFormTemplate', new Request('http://localhost/api/v1/admin/forms/templates/user-550e8400-e29b-41d4-a716-446655440000', { method: 'DELETE' }), tenant, { templateKey: 'user-550e8400-e29b-41d4-a716-446655440000' }, runtime);
  assert.equal(deleted.status, 200); assert.equal(deleted.headers.get('cache-control'), 'no-store');
  assert.equal((await routeAdminOperation('createAdminFormTemplate', new Request(`${post.url}?unexpected=1`, { method: 'POST', headers: post.headers, body: JSON.stringify({ name: 'Saved', description: '', schema: { context_key: 'form' } }) }), tenant, {}, runtime)).status, 400);
  for (const [error, status, code] of [[new FormTemplateConflictError(), 409, 'form_template_conflict'], [new FormTemplateCapacityError(), 429, 'form_template_capacity']] as const) {
    failure = error;
    const response = await routeAdminOperation('createAdminFormTemplate', new Request(post.url, { method: 'POST', headers: post.headers, body: JSON.stringify({ name: 'Saved', description: '', schema: { context_key: 'form' } }) }), tenant, {}, runtime);
    assert.equal(response.status, status); assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await response.json()).error.code, code);
  }
});
