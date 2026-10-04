import assert from 'node:assert/strict';
import test from 'node:test';
import type {PoolClient} from 'pg';
import {parsePluginManifest} from '@platform/extensions';
import {PluginApplicationBroker,PluginTaskAuthorizationRevokedError} from './application-broker.ts';
import {PluginBoundedHostServices,boundedHostInput} from './application-host-services.ts';
import {PluginDerivedCache} from './application-cache.ts';
import {PostgreSQLPluginActivationRepository} from './activation.ts';
import {applicationManifest,applicationContext,applicationDatabase} from './application-test-fixture.mts';
import {PluginApplicationForbiddenError,PluginApplicationConflictError,PluginApplicationUnavailableError} from './application-settings.ts';
import type {UnboundPreparedQueuedNotification} from '../channels/types.ts';
function manifest(){const source=structuredClone(applicationManifest) as any;
  const services=['plugin.cache.get','plugin.cache.set','plugin.cache.delete','plugin.media.list','plugin.media.get','plugin.notifications.enqueue'];
  source.runtime.services.push(...services);source.runtime.hostPermissions=services.map(service=>({service,capabilityKey:'text-analysis.analysis',action:'analyze'}));
  source.runtime.cache={maxTtlMs:1000,maxEntryBytes:1024,maxEntries:4,maxBytes:4096};
  source.runtime.notifications=[{key:'text-analysis.complete',subjectMessage:'Complete',bodyMessage:'Work complete'}];source.runtime.messages.push('Complete','Work complete');
  return parsePluginManifest(source);}
const asset={id:'7',file_name:'image.png',mime_type:'image/png',kind:'image' as const,size_bytes:123,alt_text:'Image',content_url:'/api/v1/assets/7/content',revision:'revision',status:'active' as const,created_at:'date',updated_at:'date',object_key:'private/path',checksum_sha256:'secret-hash',purge_started_at:null};
test('operation rollback invalidates derived cache after worker or settlement failure',async()=>{
  const db=applicationDatabase(),owner=manifest(),cache=new PluginDerivedCache();
  const broker=new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([owner],db.runTransaction),db.runTransaction,{},
    {hostServices:new PluginBoundedHostServices(cache),authorization:{allowed:async()=>true}});
  for(const duringSettlement of [false,true]){
    await assert.rejects(broker.invokeOperation(owner,applicationContext,'9','cache-rollback',undefined,async(host)=>{
      assert.deepEqual(await host('plugin.cache.set',{key:'metrics',value:{count:2},ttlMs:1000},new AbortController().signal),{stored:true});
      assert.deepEqual(await host('plugin.cache.get',{key:'metrics'},new AbortController().signal),{hit:true,value:{count:2}});
      assert.equal(cache.resources().entries,0,'staged cache writes are not published before commit');
      if(!duringSettlement)throw new Error('operation failed');
      return {};
    },async()=>{throw new Error('operation failed');}),/operation failed/u);
    assert.equal(cache.resources().entries,0);
  }
});

test('operation cache publishes after settlement and publication failure preserves committed success',async()=>{
  const db=applicationDatabase(),owner=manifest(),cache=new PluginDerivedCache();
  const services=new PluginBoundedHostServices(cache);
  const broker=new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([owner],db.runTransaction),db.runTransaction,{},
    {hostServices:services,authorization:{allowed:async()=>true}});
  const run=()=>broker.invokeOperation(owner,applicationContext,'9','cache-success',undefined,async(host)=>{
    await host('plugin.cache.set',{key:'metrics',value:{count:2},ttlMs:1000},new AbortController().signal);
    return {committed:true};
  },async(_client,value)=>{assert.equal(cache.resources().entries,0);return value;});
  assert.deepEqual(await run(),{committed:true});
  assert.equal(cache.resources().entries,1);
  cache.removeOwner(owner.key);
  const begin=services.beginCacheTransaction.bind(services);
  services.beginCacheTransaction=(...args)=>{
    const staging=begin(...args);
    return {...staging,commit:()=>{throw new Error('cache publication unavailable');}};
  };
  assert.deepEqual(await run(),{committed:true});
  assert.equal(cache.resources().entries,0);
});
test('broker cache and media preserve owner/requester fences and expose only canonical active metadata',async()=>{
  const db=applicationDatabase(),owner=manifest(),cache=new PluginDerivedCache();let permitted=true,reads=0;
  const services=new PluginBoundedHostServices(cache,{active:async(_client,tenant,id)=>{assert.equal(tenant.site_id,'2');reads++;return id==='7'?asset:undefined;},list:async()=>({items:[asset],page:{total:1,offset:0,limit:16}})});
  const broker=new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([owner],db.runTransaction),db.runTransaction,{},
    {hostServices:services,authorization:{allowed:async()=>permitted}});
  const call=(service:string,input:unknown)=>broker.call(owner,applicationContext,service,input,undefined,'9');
  assert.deepEqual(await call('plugin.cache.set',{key:'metrics',value:{count:2},ttlMs:100}),{stored:true});
  assert.deepEqual(await call('plugin.cache.get',{key:'metrics'}),{hit:true,value:{count:2}});
  const media=await call('plugin.media.get',{id:'7'}) as {item:Record<string,unknown>};assert.equal(media.item.content_url,asset.content_url);
  for(const secret of ['object_key','checksum_sha256','purge_started_at'])assert.equal(secret in media.item,false);
  assert.deepEqual(await call('plugin.media.get',{id:'8'}),{item:null});
  permitted=false;await assert.rejects(call('plugin.media.get',{id:'7'}),PluginTaskAuthorizationRevokedError);assert.equal(reads,2);
  permitted=true;db.options.requesterActive=false;await assert.rejects(call('plugin.cache.get',{key:'metrics'}),PluginTaskAuthorizationRevokedError);
  assert.equal(cache.resources().entries,0);db.options.requesterActive=true;
  const scheduled={...applicationContext,actor:{userId:''},transactionContext:{networkId:'1',siteId:'2',taskWorker:true}};
  await assert.rejects(broker.call(owner,scheduled,'plugin.media.get',{id:'7'}),PluginApplicationForbiddenError);
  assert.deepEqual(await broker.call(owner,scheduled,'plugin.media.get',{id:'7'},undefined,'9',undefined,'text-analysis.verify'),media);
  await assert.rejects(broker.call(owner,scheduled,'plugin.notifications.enqueue',{key:'text-analysis.complete',deduplicationKey:'one'},undefined,'9','invoke','text-analysis.verify'),PluginApplicationForbiddenError);
  for(const input of [{id:'7',network:'9'},{id:'0'},{id:'9223372036854775808'}])assert.throws(()=>boundedHostInput('plugin.media.get',input));
  for(const input of [{limit:33},{offset:10001},{kind:'secret'},{path:'private/path'}])assert.throws(()=>boundedHostInput('plugin.media.list',input));
  db.options.failStorage=true;await assert.rejects(call('plugin.media.get',{id:'7'}),/storage unavailable/u);assert.equal(reads,3);
  db.options.failStorage=false;db.options.generation='10';await assert.rejects(call('plugin.media.get',{id:'7'}));assert.equal(reads,3);
  db.options.generation='9';const aborted=new AbortController();aborted.abort(new Error('cancelled'));
  await assert.rejects(broker.call(owner,applicationContext,'plugin.media.get',{id:'7'},aborted.signal,'9'),/cancelled/u);assert.equal(reads,3);
  assert.deepEqual(await call('plugin.media.get',{id:'7'}),media);assert.equal(reads,4);
});
test('queued requester notifications use trusted owner catalog messages and durable duplicate before capacity or language reads',async()=>{
  const owner=manifest();let saved=false,full=false,translationReads=0,reservations=0;
  const client={query:async(sql:string)=>({rows:sql.includes('SELECT id::TEXT,notification_type')&&saved?[{id:'11',notification_type:'text-analysis.complete',recipient_user_id:'3'}]:[]})} as unknown as PoolClient;
  const services=new PluginBoundedHostServices(undefined,undefined,{
    prepareQueuedNotification:async(_tenant,input)=>{assert.equal(input.type,'in_app');assert.equal(input.recipient,'user:3');assert.equal(input.body,'Translated work');assert.equal(input.deliveryMode,'queued');return {...input,subject:input.subject??'',deliverySubject:input.subject??'',deliveryBody:input.body,visibility:'delivery_only',sensitive:false,supersedePending:false,deliveryMode:'queued'} as any;},
    reservePreparedQueuedInTransaction:async(_client,_tenant,input,user)=>{assert.equal(user,'3');assert.equal(input.visibility,'inbox');if(full)throw new Error('outbox full');reservations++;saved=true;return {notificationId:'11',status:'in_progress',deduplicated:false};},
  },async(_client,_owner,_context,message)=>{translationReads++;return message==='Complete'?'Translated complete':'Translated work';});
  const call=(key='text-analysis.complete')=>services.call(client,owner,applicationContext,'9','plugin.notifications.enqueue',{key,deduplicationKey:'one'},'trusted-invocation');
  full=true;await assert.rejects(call(),/outbox full/u);assert.equal(saved,false);
  full=false;assert.deepEqual(await call(),{notification_id:'11',deduplicated:false});
  full=true;assert.deepEqual(await call(),{notification_id:'11',deduplicated:true});assert.equal(reservations,1);assert.equal(translationReads,4);
  const changed={...owner,runtime:{...owner.runtime!,notifications:[...owner.runtime!.notifications!,{key:'text-analysis.changed',subjectMessage:'Complete',bodyMessage:'Work complete'}]}};
  await assert.rejects(services.call(client,changed,applicationContext,'9','plugin.notifications.enqueue',{key:'text-analysis.changed',deduplicationKey:'one'},'trusted-invocation'),PluginApplicationConflictError);
  for(const injected of [{key:'text-analysis.complete',deduplicationKey:'one',recipient:'other'},{key:'text-analysis.complete',deduplicationKey:'one',body:'arbitrary'}])assert.throws(()=>boundedHostInput('plugin.notifications.enqueue',injected));
});

test('notification preparation rejects every hook mutation outside the signed requester inbox ceiling before reservation',async()=>{
  const owner=manifest();let reservations=0;
  const client={query:async()=>({rows:[]})} as unknown as PoolClient;
  let mutation:Record<string,unknown>={};
  const services=new PluginBoundedHostServices(undefined,undefined,{
    prepareQueuedNotification:async(_tenant,input)=>({...input,subject:input.subject!,deliverySubject:input.subject!,deliveryBody:input.body,
      visibility:'delivery_only',sensitive:false,supersedePending:false,deliveryMode:'queued',...mutation}) as UnboundPreparedQueuedNotification,
    reservePreparedQueuedInTransaction:async(_client,_tenant,input,user)=>{
      assert.equal(input.deliveryBody,'Work complete');assert.equal(input.expiresAt,undefined);
      assert.equal('recipientUserId' in input,false);assert.equal('requestHash' in input,false);
      assert.equal(input.visibility,'inbox');assert.equal(user,'3');reservations++;
      return {notificationId:'11',status:'in_progress',deduplicated:false};
    },
  },async(_client,_owner,_context,message)=>message);
  const call=()=>services.call(client,owner,applicationContext,'9','plugin.notifications.enqueue',
    {key:'text-analysis.complete',deduplicationKey:'mutation-check'},'trusted-invocation');
  for(const changed of [
    {type:'mail'},{recipient:'user:4'},{notificationType:'other.complete'},{subject:'Changed'},
    {body:'Changed'},{deliverySubject:'Changed'},{deliveryBody:'Changed'},{deliveryMode:'sync'},{idempotencyKey:'Changed'},
    {visibility:'inbox'},{expiresAt:'2099-01-01T00:00:00.000Z'},{expiresAt:undefined},
    {recipientUserId:'3'},{recipientUserId:'4'},{recipientUserId:undefined},
    {requestHash:'injected'},{requestHash:undefined},{actionPath:'/external-target'},
    {sensitive:true},{sensitive:undefined},{supersedePending:true},{supersedePending:undefined},
  ]){
    mutation=changed;
    await assert.rejects(call(),PluginApplicationUnavailableError);
    assert.equal(reservations,0);
  }
  mutation={};assert.deepEqual(await call(),{notification_id:'11',deduplicated:false});assert.equal(reservations,1);
});
