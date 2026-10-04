import {createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {type PluginBoundedHostService,type PluginScalar} from '@platform/extensions';
import type {PluginManifest} from './types.ts';
import type {AdminRequestContext} from '../admin-control/types.ts';
import {AdminAssetRepository,publicAsset} from '../admin-assets-network/assets.ts';
import type {AssetListRepository} from '../admin-assets-network/types.ts';
import type {NotificationDeliveryContract} from '../channels/types.ts';
import {PluginApplicationConflictError,PluginApplicationUnavailableError} from './application-settings.ts';
import {PluginDerivedCache,processPluginDerivedCache,validatePluginCacheKey,validatePluginCacheValue,type PluginCacheScope} from './application-cache.ts';

export type BoundedHostInput=Readonly<{key?:string;value?:Readonly<Record<string,PluginScalar>>;ttlMs?:number;id?:string;kind?:'all'|'image'|'video'|'file';limit?:number;offset?:number;deduplicationKey?:string}>;
const keys:Record<PluginBoundedHostService,readonly string[]>={
  'plugin.cache.get':['key'],'plugin.cache.set':['key','value','ttlMs'],'plugin.cache.delete':['key'],
  'plugin.media.get':['id'],'plugin.media.list':['kind','limit','offset'],'plugin.notifications.enqueue':['key','deduplicationKey'],
};
export function boundedHostInput(service:PluginBoundedHostService,value:unknown):BoundedHostInput{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!keys[service].includes(key)))throw new TypeError('The bounded host input is invalid.');
  const input=value as Record<string,unknown>;
  if(service.startsWith('plugin.cache.'))validatePluginCacheKey(input.key);
  if(service==='plugin.cache.set'){
    validatePluginCacheValue(input.value);
    if(!Number.isSafeInteger(input.ttlMs)||Number(input.ttlMs)<1)throw new TypeError('The derived cache lifetime is invalid.');
  }
  if(service==='plugin.media.get'&&(typeof input.id!=='string'||!/^[1-9][0-9]{0,18}$/u.test(input.id)||BigInt(input.id)>9223372036854775807n))throw new TypeError('The media identity is invalid.');
  if(service==='plugin.media.list'&&(
    input.kind!==undefined&&!['all','image','video','file'].includes(String(input.kind))
    ||input.limit!==undefined&&(!Number.isSafeInteger(input.limit)||Number(input.limit)<1||Number(input.limit)>32)
    ||input.offset!==undefined&&(!Number.isSafeInteger(input.offset)||Number(input.offset)<0||Number(input.offset)>10000)))throw new TypeError('The media page is invalid.');
  if(service==='plugin.notifications.enqueue'&&(typeof input.key!=='string'||typeof input.deduplicationKey!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(input.deduplicationKey)))throw new TypeError('The notification command is invalid.');
  return {...input} as BoundedHostInput;
}
type MessageResolver=(client:PoolClient,manifest:PluginManifest,context:AdminRequestContext,message:string)=>Promise<string>;
/** Canonical metadata and outbox only: no binary objects, external recipients,
 * credentials, provider calls or independently owned business records. */
export class PluginBoundedHostServices{
  readonly cache:PluginDerivedCache;
  readonly assets:AssetListRepository;
  readonly notifications?:Pick<NotificationDeliveryContract,'prepareQueuedNotification'|'reservePreparedQueuedInTransaction'>;
  readonly message?:MessageResolver;
  constructor(cache:PluginDerivedCache=processPluginDerivedCache,assets:AssetListRepository=new AdminAssetRepository(),
    notifications?:Pick<NotificationDeliveryContract,'prepareQueuedNotification'|'reservePreparedQueuedInTransaction'>,
    message?:MessageResolver){this.cache=cache;this.assets=assets;this.notifications=notifications;this.message=message;}
  cacheScope(manifest:PluginManifest,context:AdminRequestContext,generation:string):PluginCacheScope{
    return {owner:manifest.key,version:manifest.version,generation,network:context.tenant.network_id,site:context.tenant.site_id,
      requester:context.actor.userId?`requester:${context.actor.userId}`:'scheduled'};
  }
  cacheCall(manifest:PluginManifest,context:AdminRequestContext,generation:string,service:PluginBoundedHostService,input:BoundedHostInput){
    if(!manifest.runtime?.cache)throw new PluginApplicationUnavailableError();
    const scope=this.cacheScope(manifest,context,generation);
    if(service==='plugin.cache.get')return this.cache.get(scope,input.key!);
    if(service==='plugin.cache.set')return this.cache.set(scope,input.key!,input.value,input.ttlMs!,manifest.runtime.cache);
    if(service==='plugin.cache.delete')return this.cache.delete(scope,input.key!);
    throw new PluginApplicationUnavailableError();
  }
  beginCacheTransaction(manifest:PluginManifest,context:AdminRequestContext,generation:string){
    const limits=manifest.runtime?.cache;
    const scope=this.cacheScope(manifest,context,generation);
    const staged=new PluginDerivedCache({PLUGIN_CACHE_GLOBAL_BYTES:String(this.cache.configuration.globalBytes),
      PLUGIN_CACHE_GLOBAL_ENTRIES:String(this.cache.configuration.globalEntries)},this.cache.clock);
    const changes=new Map<string,{input:BoundedHostInput;expires:number;deleted:boolean}>();
    let closed=false;
    const dispose=()=>{closed=true;staged.clear();changes.clear();};
    return {
      call:(service:PluginBoundedHostService,input:BoundedHostInput)=>{
        if(closed)throw new PluginApplicationUnavailableError();
        if(!limits)throw new PluginApplicationUnavailableError();
        const change=changes.get(input.key!);
        if(service==='plugin.cache.get')return change
          ?change.deleted?{hit:false,value:null}:staged.get(scope,input.key!)
          :this.cache.get(scope,input.key!);
        if(service==='plugin.cache.set'){
          const result=staged.set(scope,input.key!,input.value,input.ttlMs!,limits);
          if(result.stored)changes.set(input.key!,{input:{...input,value:validatePluginCacheValue(input.value)},expires:this.cache.clock()+input.ttlMs!,deleted:false});
          return result;
        }
        if(service==='plugin.cache.delete'){
          const prior=change? !change.deleted&&staged.get(scope,input.key!).hit:this.cache.get(scope,input.key!).hit;
          staged.delete(scope,input.key!);changes.set(input.key!,{input,expires:0,deleted:true});return {deleted:prior};
        }
        throw new PluginApplicationUnavailableError();
      },
      commit:()=>{
        if(closed)return;
        try{for(const [key,change]of changes){
          if(change.deleted||change.expires<=this.cache.clock())this.cache.delete(scope,key);
          else this.cache.set(scope,key,change.input.value,Math.max(1,Math.ceil(change.expires-this.cache.clock())),limits!);
        }}finally{dispose();}
      },
      abort:dispose,
    };
  }
  async call(client:PoolClient,manifest:PluginManifest,context:AdminRequestContext,generation:string,service:PluginBoundedHostService,input:BoundedHostInput,invocationKey?:string){
    const projection=(item:Awaited<ReturnType<AssetListRepository['active']>>)=>{
      if(!item)return null;const {id,file_name,mime_type,kind,size_bytes,alt_text,content_url,revision}=publicAsset(item);
      return {id,file_name,mime_type,kind,size_bytes,alt_text,content_url,revision};
    };
    if(service==='plugin.media.get')return {item:projection(await this.assets.active(client,context.tenant,input.id!))};
    if(service==='plugin.media.list'){
      const limit=input.limit??16,offset=input.offset??0;
      const page=await this.assets.list(client,context.tenant,{kind:input.kind??'all',status:'active',limit,offset});
      return {items:page.items.map(({id,file_name,mime_type,kind,size_bytes,alt_text,content_url,revision})=>({id,file_name,mime_type,kind,size_bytes,alt_text,content_url,revision})),
        next_offset:offset+page.items.length<page.page.total&&offset+limit<=10000?offset+limit:null};
    }
    if(service!=='plugin.notifications.enqueue'||!this.notifications||!this.message||!context.actor.userId
      ||typeof invocationKey!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,191}$/u.test(invocationKey))throw new PluginApplicationUnavailableError();
    const declaration=manifest.runtime?.notifications?.find(({key})=>key===input.key);
    if(!declaration)throw new PluginApplicationUnavailableError();
    const idempotencyKey=`plugin:${createHash('sha256').update(JSON.stringify([manifest.key,manifest.version,generation,context.tenant.network_id,context.tenant.site_id,context.actor.userId,invocationKey,input.deduplicationKey])).digest('hex')}`;
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`notification-outbox:${context.tenant.network_id}`]);
    const prior=(await client.query<{id:string;notification_type:string;recipient_user_id:string}>(
      'SELECT id::TEXT,notification_type,recipient_user_id::TEXT FROM notifications WHERE network_id=$1::BIGINT AND site_id=$2::BIGINT AND idempotency_key=$3 LIMIT 1',
      [context.tenant.network_id,context.tenant.site_id,idempotencyKey])).rows[0];
    if(prior){if(prior.notification_type!==declaration.key||prior.recipient_user_id!==context.actor.userId)throw new PluginApplicationConflictError();return {notification_id:prior.id,deduplicated:true};}
    const [subject,body]=await Promise.all([this.message(client,manifest,context,declaration.subjectMessage),this.message(client,manifest,context,declaration.bodyMessage)]);
    const prepared=await this.notifications.prepareQueuedNotification(context.tenant,{type:'in_app',recipient:`user:${context.actor.userId}`,notificationType:declaration.key,
      subject,body,visibility:'delivery_only',deliveryMode:'queued',idempotencyKey});
    if(prepared.type!=='in_app'||prepared.recipient!==`user:${context.actor.userId}`||prepared.notificationType!==declaration.key
      ||prepared.subject!==subject||prepared.deliverySubject!==subject||prepared.body!==body||prepared.deliveryBody!==body||prepared.deliveryMode!=='queued'||prepared.idempotencyKey!==idempotencyKey
      ||prepared.visibility!=='delivery_only'||'expiresAt' in prepared||'recipientUserId' in prepared||'requestHash' in prepared
      ||prepared.actionPath!==undefined||prepared.sensitive!==false||prepared.supersedePending!==false)throw new PluginApplicationUnavailableError();
    const saved=await this.notifications.reservePreparedQueuedInTransaction(client,context.tenant,{...prepared,visibility:'inbox'},context.actor.userId);
    return {notification_id:saved.notificationId,deduplicated:saved.deduplicated};
  }
}
