import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {parsePluginRuntime} from './plugin-runtime.ts';
const source=JSON.parse(readFileSync(new URL('../../../plugins/text-analysis/manifest.json',import.meta.url),'utf8')).runtime;
function descriptor(){const runtime=structuredClone(source);runtime.services.push('plugin.cache.get','plugin.cache.set','plugin.media.get','plugin.notifications.enqueue');
  runtime.hostPermissions=runtime.services.filter((service:string)=>['plugin.cache.get','plugin.cache.set','plugin.media.get','plugin.notifications.enqueue'].includes(service)).map((service:string)=>({service,capabilityKey:'text-analysis.analysis',action:'analyze'}));
  runtime.cache={maxTtlMs:1000,maxEntryBytes:1024,maxEntries:16,maxBytes:16384};
  runtime.notifications=[{key:'text-analysis.complete',subjectMessage:'Complete',bodyMessage:'Work complete'}];runtime.messages.push('Complete','Work complete');return runtime;}
test('bounded host services require exact signed permissions, quotas and declared owner messages',()=>{
  const parsed=parsePluginRuntime(descriptor(),'text-analysis');assert.ok(Object.isFrozen(parsed.cache));assert.ok(Object.isFrozen(parsed.hostPermissions));assert.ok(Object.isFrozen(parsed.notifications));
  for(const change of [(runtime:any)=>delete runtime.cache,(runtime:any)=>runtime.cache.maxBytes=1,(runtime:any)=>runtime.hostPermissions.pop(),
    (runtime:any)=>runtime.hostPermissions[0].capabilityKey='core.assets',(runtime:any)=>runtime.notifications[0].key='other.complete',
    (runtime:any)=>runtime.messages.pop(),(runtime:any)=>runtime.services.push('plugin.media.upload'),(runtime:any)=>runtime.cache.namespace='shared']){
    const runtime=descriptor();change(runtime);assert.throws(()=>parsePluginRuntime(runtime,'text-analysis'),/invalid/u);
  }
});
