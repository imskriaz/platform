import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import type {PoolClient} from 'pg';
import {parseLanguageManifest} from '@platform/extensions';
import {pluginHostMessageResolver} from './application-host-messages.ts';
import {applicationManifest,applicationContext} from './application-test-fixture.mts';
const languages=['english','bangla'].map(key=>parseLanguageManifest(JSON.parse(readFileSync(new URL(`../../../../languages/${key}/manifest.json`,import.meta.url),'utf8'))));
test('owner notification catalog selected/primary/source fallback preserves explicit empty/missing and inactive-language recovery',async()=>{
  let selected='bn',primary='en',active=true,missing=false,failed=false;
  const client={query:async(sql:string)=>({rows:sql.includes('default_locale')?[{selected_locale:selected,primary_locale:primary}]:languages.flatMap(({key})=>[
    {network_id:null,site_id:null,network_depth:null,language_key:key,status:active?'enabled':'disabled'},
    {network_id:'1',site_id:'2',network_depth:0,language_key:key,status:active?'enabled':'disabled'},
  ])})} as unknown as PoolClient;
  const resolver=pluginHostMessageResolver(()=>({manifests:()=>languages,catalog:async(locale,domain)=>{
    if(failed)throw new Error('catalog unavailable');assert.ok(domain);
    const messages:Record<string,readonly string[]>=missing?{}:{Analyze:[locale==='bn'?'বিশ্লেষণ':'Analyze']};
    return {locale,text_domain:domain,plural_forms:'',messages};
  }}));
  assert.equal(await resolver(client,applicationManifest,applicationContext,'Analyze'),'বিশ্লেষণ');
  missing=true;assert.equal(await resolver(client,applicationManifest,applicationContext,'Analyze'),'Analyze');
  missing=false;selected='fr';assert.equal(await resolver(client,applicationManifest,applicationContext,'Analyze'),'Analyze');
  failed=true;await assert.rejects(resolver(client,applicationManifest,applicationContext,'Analyze'),/catalog unavailable/u);
  failed=false;active=false;await assert.rejects(resolver(client,applicationManifest,applicationContext,'Analyze'));
  active=true;await assert.rejects(resolver(client,applicationManifest,applicationContext,'Undeclared'));
});
