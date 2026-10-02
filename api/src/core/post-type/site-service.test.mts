import assert from 'node:assert/strict';
import test from 'node:test';
import type { PutSitePostTypeInput } from '@platform/api-client';
import { InvalidSitePostTypeInputError, normalizeSitePostTypeInput } from './site-service.ts';
import { SitePostTypeService } from './site-service.ts';
import { SitePostTypeRepository } from './site-repository.ts';
import { SiteFieldSchemaRepository } from '../field/schema-repository.ts';
import { InstalledPluginContributions } from '../plugins/contributions.ts';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';

test('effective Plugin types and absent schemas use the caller transaction and revoke on current generation loss', async () => {
  const tenant={network_id:'1',site_id:'2'} as TenantContext;
  let active=true; const queries:string[]=[];
  const client={query:async(sql:string)=>{queries.push(sql);if(sql.includes('lock_active_site'))return{rows:[{active:true}]};if(sql.includes('plugin_application_generation'))return{rows:[{plugin_key:'sample',generation:active?'1':null}]};return{rows:[],rowCount:1};}} as unknown as PoolClient;
  const manifest={key:'sample',name:'Sample',summary:'Sample',author:'Publisher',version:'1.0.0',hostApi:1,allowedScopes:['site'] as const,dependencies:[],translation:{textDomain:'sample',sourceRoots:['src']},contributions:{sdkVersion:1 as const,messages:{role:'Reviewer'},postTypes:[],roles:[{key:'sample.reviewer',name:'role',description:'',scopes:['site'] as const}]}};
  const contributions=new InstalledPluginContributions([manifest],{enabled:async()=>true,enabledKeys:async()=>['sample']});
  const definition={key:'sample.note',owner:'sample',capability_key:'sample.notes',labels:input.labels,public:true,hierarchical:false,rewrite_base:'sample-notes',editor_features:['title'],taxonomies:[],menu_order:20};
  const service=new SitePostTypeService({types:()=>[definition]},new SitePostTypeRepository(),new SiteFieldSchemaRepository('post'),contributions);
  assert.equal((await service.effectiveTypes(tenant,client))[0]?.key,'sample.note');
  assert.deepEqual((await service.fieldSchema(tenant,'sample.note',client)).groups,[]);
  assert.ok(queries.some(sql=>sql.includes('pg_advisory_xact_lock_shared')&&sql.includes('$1::TEXT')));
  active=false;
  assert.deepEqual(await service.effectiveTypes(tenant,client),[]);
  await assert.rejects(service.fieldSchema(tenant,'sample.note',client));
});

const input: PutSitePostTypeInput = {
  revision: null,
  active: true,
  labels: {
    name: ' Events ', singular_name: ' Event ', add_new_item: ' Add event ',
    edit_item: ' Edit event ', view_item: ' View event ', search_items: ' Search events ',
    not_found: ' No events found ',
  },
  description: ' Calendar entries ',
  public: true,
  hierarchical: false,
  rewrite_base: 'events',
  editor_features: ['title', 'editor', 'title'],
  taxonomies: ['category'],
  menu_order: 30,
  show_ui: true,
  show_in_menu: true,
  show_in_nav_menus: true,
  show_in_admin_bar: true,
  show_in_rest: true,
  rest_base: 'events',
  menu_icon: null,
  has_archive: true,
};

test('normalizes a complete Site post type and removes duplicate capabilities', () => {
  const result = normalizeSitePostTypeInput('event', input);
  assert.equal(result.labels.name, 'Events');
  assert.equal(result.description, 'Calendar entries');
  assert.deepEqual(result.editor_features, ['title', 'editor']);
});

test('rejects incomplete labels and malformed revision input', () => {
  assert.throws(() => normalizeSitePostTypeInput('event', {
    ...input,
    labels: { ...input.labels, name: '' },
  }), InvalidSitePostTypeInputError);
  assert.throws(() => normalizeSitePostTypeInput('event', {
    ...input,
    revision: 'stale',
  }), InvalidSitePostTypeInputError);
});

test('configuration effects rederive requester and management policy inside the owning transaction before repository writes', async () => {
  const tenant={network_id:'1',site_id:'2'} as TenantContext;
  const actor={userId:'3',networkId:'1',platformAdmin:true,networkAdmin:true,siteAdmin:true,roleKey:'admin'};
  let available=false; let allowed=false; let resets=0; const calls:string[]=[];
  const client={query:async(sql:string)=>{calls.push(sql);return sql.includes('lock_current_requester')?{rows:available?[{platform_admin:false,network_admin:false}]:[]}:{rows:[],rowCount:1};}} as unknown as PoolClient;
  class Repository extends SitePostTypeRepository { override async reset(){resets+=1;} }
  const definition={key:'post',owner:'core',capability_key:'core.posts',labels:input.labels,public:true,hierarchical:false,rewrite_base:'',editor_features:['title'],taxonomies:[],menu_order:20};
  const service=new SitePostTypeService({types:()=>[definition]},new Repository(),new SiteFieldSchemaRepository('post'),undefined,
    {allowed:async(current,scope,capability,action,context,actual)=>{assert.equal(actual,client);assert.equal(current.platformAdmin,false);assert.equal(current.siteAdmin,undefined);assert.equal(current.roleKey,undefined);assert.equal(capability,'core.settings');assert.equal(action,'manage');assert.equal(scope.siteId,'2');assert.equal(context?.userId,'3');calls.push('current-policy');return allowed;}},
    async(context,operation)=>{assert.equal(context.userId,'3');assert.equal(context.siteAdmin,false);return operation(client);});
  await assert.rejects(service.reset(tenant,actor,'post','revision'),{code:'capability_required'});
  assert.equal(resets,0);assert.match(calls[0]!,/lock_current_requester/u);
  available=true;
  await assert.rejects(service.reset(tenant,actor,'post','revision'),{code:'capability_required'});assert.equal(resets,0);
  allowed=true;await service.reset(tenant,actor,'post','revision');assert.equal(resets,1);
  assert.ok(calls.indexOf('current-policy')>calls.findIndex(sql=>sql.includes('lock_current_requester')));
});
