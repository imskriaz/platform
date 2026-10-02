import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';

const run = promisify(execFile);

test('owner manifest messages participate in catalog release coverage without a literal UI call', async () => {
  const directory=await mkdtemp(path.join(tmpdir(),'platform-owner-catalog-'));
  try {
    const manifest={key:'sample',name:'Sample',summary:'Sample',author:'Publisher',version:'1.0.0',hostApi:1,allowedScopes:['site'],dependencies:[],serverEntry:'server.mjs',translation:{textDomain:'sample',sourceRoots:['src']},contributions:{sdkVersion:1,messages:{reviewer:'Reviewer'},roles:[{key:'sample.reviewer',name:'reviewer',description:'',scopes:['site']}],postTypes:[]}};
    const manifestPath=path.join(directory,'manifest.json'); const catalog=path.join(directory,'sample.pot');
    await writeFile(manifestPath,JSON.stringify(manifest)); await writeFile(path.join(directory,'source.ts'),'export const value=1;\n');
    await writeFile(catalog,'msgid ""\nmsgstr ""\n');
    const args=[path.resolve(import.meta.dirname,'check-catalog-coverage.mjs'),'--catalog',catalog,'--root',directory,'--manifest',manifestPath];
    await assert.rejects(run(process.execPath,args),/Reviewer/u);
    await writeFile(catalog,'msgid ""\nmsgstr ""\n\nmsgid "Reviewer"\nmsgstr ""\n');
    await run(process.execPath,args);
  } finally {await rm(directory,{recursive:true,force:true});}
});

test('fails on an undeclared literal and passes after catalog coverage is added', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-catalog-'));
  try {
    const source = path.join(directory, 'source.ts');
    const catalog = path.join(directory, 'platform.pot');
    await writeFile(source, "export const value = __('Hello world');\nexport const state = __(active ? 'Enabled' : 'Disabled');\nexport const count = __('One item', undefined, { count: 2, plural: '{count} items' });\n", 'utf8');
    await writeFile(catalog, 'msgid ""\nmsgstr ""\n\nmsgid "Other"\nmsgstr ""\n', 'utf8');
    const script = path.resolve(import.meta.dirname, 'check-catalog-coverage.mjs');
    await assert.rejects(run(process.execPath, [script, '--catalog', catalog, '--root', directory]), /missing 5 source message/u);
    await writeFile(catalog, 'msgid ""\nmsgstr ""\n\nmsgid "Disabled"\nmsgstr ""\n\nmsgid "Enabled"\nmsgstr ""\n\nmsgid "Hello world"\nmsgstr ""\n\nmsgid "One item"\nmsgid_plural "{count} items"\nmsgstr[0] ""\nmsgstr[1] ""\n', 'utf8');
    await run(process.execPath, [script, '--catalog', catalog, '--root', directory]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
