import type {PluginRuntime,PluginScalar} from '@platform/extensions';

export const PLUGIN_CACHE_DEFAULTS=Object.freeze({globalBytes:16*1024*1024,globalEntries:4096});
export function pluginCacheConfiguration(environment:NodeJS.ProcessEnv=process.env){
  const integer=(key:string,fallback:number,maximum:number)=>{
    const value=environment[key]===undefined?fallback:Number(environment[key]);
    if(!Number.isSafeInteger(value)||value<1||value>maximum)throw new TypeError(`${key} is invalid.`);
    return value;
  };
  return Object.freeze({globalBytes:integer('PLUGIN_CACHE_GLOBAL_BYTES',PLUGIN_CACHE_DEFAULTS.globalBytes,64*1024*1024),globalEntries:integer('PLUGIN_CACHE_GLOBAL_ENTRIES',PLUGIN_CACHE_DEFAULTS.globalEntries,16384)});
}
export type PluginCacheScope=Readonly<{owner:string;version:string;generation:string;network:string;site:string;requester:string}>;
type Entry={scope:PluginCacheScope;value:Readonly<Record<string,PluginScalar>>;expires:number;bytes:number};
type Limits=NonNullable<PluginRuntime['cache']>;
function identity(scope:PluginCacheScope,key:string){return JSON.stringify([scope.owner,scope.version,scope.generation,scope.network,scope.site,scope.requester,key]);}
export function validatePluginCacheKey(key:unknown):asserts key is string{
  if(typeof key!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/u.test(key))throw new TypeError('The derived cache key is invalid.');
}
export function validatePluginCacheValue(input:unknown):Readonly<Record<string,PluginScalar>>{
  if(!input||typeof input!=='object'||Array.isArray(input)||![Object.prototype,null].includes(Object.getPrototypeOf(input)))throw new TypeError('The derived cache value is invalid.');
  const entries=Object.entries(Object.getOwnPropertyDescriptors(input));
  if(entries.length>16||entries.some(([key,descriptor])=>!/^[a-z][a-z0-9_]{0,63}$/u.test(key)||!Object.hasOwn(descriptor,'value')
    || !['string','number','boolean'].includes(typeof descriptor.value)||typeof descriptor.value==='number'&&!Number.isSafeInteger(descriptor.value)))throw new TypeError('The derived cache value is invalid.');
  return Object.freeze(Object.fromEntries(entries.map(([key,descriptor])=>[key,descriptor.value])));
}
/** Evictable derived data only. Each process has its own budget; reboot is a
 * cache miss. Authoritative facts, sessions and secrets never belong here. */
export class PluginDerivedCache{
  readonly #entries=new Map<string,Entry>();
  #bytes=0;
  readonly configuration:ReturnType<typeof pluginCacheConfiguration>;
  readonly clock:()=>number;
  constructor(environment:NodeJS.ProcessEnv=process.env,clock:()=>number=Date.now){this.configuration=pluginCacheConfiguration(environment);this.clock=clock;}
  #remove(key:string){const entry=this.#entries.get(key);if(!entry)return false;this.#bytes-=entry.bytes;return this.#entries.delete(key);}
  #sweep(scope:PluginCacheScope){const now=this.clock();for(const [key,entry]of this.#entries){
    if(entry.expires<=now||entry.scope.owner===scope.owner&&(entry.scope.version!==scope.version||entry.scope.generation!==scope.generation))this.#remove(key);
  }}
  get(scope:PluginCacheScope,key:string){validatePluginCacheKey(key);this.#sweep(scope);const entry=this.#entries.get(identity(scope,key));
    return entry?{hit:true,value:{...entry.value}}:{hit:false,value:null};}
  set(scope:PluginCacheScope,key:string,input:unknown,ttlMs:number,limits:Limits){
    validatePluginCacheKey(key);const value=validatePluginCacheValue(input);
    if(!Number.isSafeInteger(ttlMs)||ttlMs<1||ttlMs>limits.maxTtlMs)throw new TypeError('The derived cache lifetime is invalid.');
    const cacheKey=identity(scope,key),bytes=Buffer.byteLength(cacheKey)+Buffer.byteLength(JSON.stringify(value));
    if(bytes>limits.maxEntryBytes)throw new TypeError('The derived cache value exceeds its declared bound.');
    this.#sweep(scope);
    const prior=this.#entries.get(cacheKey);let ownerBytes=0,ownerEntries=0;
    for(const entry of this.#entries.values())if(entry.scope.owner===scope.owner){ownerBytes+=entry.bytes;ownerEntries+=1;}
    if(ownerBytes-(prior?.bytes??0)+bytes>limits.maxBytes||ownerEntries+Number(!prior)>limits.maxEntries
      ||this.#bytes-(prior?.bytes??0)+bytes>this.configuration.globalBytes||this.#entries.size+Number(!prior)>this.configuration.globalEntries)return {stored:false};
    this.#remove(cacheKey);this.#entries.set(cacheKey,{scope:Object.freeze({...scope}),value,expires:this.clock()+ttlMs,bytes});this.#bytes+=bytes;
    return {stored:true};
  }
  delete(scope:PluginCacheScope,key:string){validatePluginCacheKey(key);this.#sweep(scope);return {deleted:this.#remove(identity(scope,key))};}
  removeOwner(owner:string){for(const [key,entry]of this.#entries)if(entry.scope.owner===owner)this.#remove(key);}
  clear(){this.#entries.clear();this.#bytes=0;}
  resources(){return Object.freeze({entries:this.#entries.size,bytes:this.#bytes});}
}
export const processPluginDerivedCache=new PluginDerivedCache();
