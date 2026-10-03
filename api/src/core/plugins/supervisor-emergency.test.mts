import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS } from './supervisor-configuration.ts';

test('parent fail-stop kills a busy Plugin child before replacement and keeps exit accounting truthful', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'platform-plugin-emergency-'));
  await writeFile(join(directory, 'server.mjs'), `export const registration = {
    registerNotificationDrivers(scope) { scope.register({ key:'sample.delivery', supportedTypes:['sample'],
      configurationMode:'manual', ready(){return true;}, async send(channel){await scope.credentialVault.seal({resourceId:channel.id,networkId:channel.networkId,resourceType:channel.type,key:'state.token'},'fixture');while(true){};} }); }
  };`);
  const moduleUrl = new URL('./supervisor.ts', import.meta.url).href;
  const script = `import {IsolatedPluginSupervisor,isolatedPluginResourceSnapshot,terminateIsolatedPluginChildren} from ${JSON.stringify(moduleUrl)};
    import {setTimeout as delay} from 'node:timers/promises';
    let admitted=false;
    const supervisor=new IsolatedPluginSupervisor({credentialVaultFactory:()=>({seal:async()=>{admitted=true;return 'opaque';},open:async()=>''})});
    try {
      const plugin=await supervisor.start({key:'sample',version:'1.0.0',releasePath:process.argv[1],serverEntry:'server.mjs'});
      const invocation=plugin.invoke({target:'notificationDriver',key:'sample.delivery',method:'send',args:[{id:'1',networkId:'42',type:'sample'},{}],deadlineAt:Date.now()+${PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs}}).catch(()=>{});
      const admission=Date.now()+${PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs};
      while(!admitted && Date.now()<admission) await delay(10);
      if(!admitted) throw new Error('Handler never became active');
      await delay(40);
      terminateIsolatedPluginChildren(); await invocation;
      const until=Date.now()+2000;
      while(isolatedPluginResourceSnapshot().workers && Date.now()<until) await delay(10);
      const counts=isolatedPluginResourceSnapshot();
      let refused=false; try {await supervisor.start({key:'sample',version:'1.0.0',releasePath:process.argv[1],serverEntry:'server.mjs'});} catch {refused=true;}
      console.log(JSON.stringify({workers:counts.workers,invocations:counts.invocations,refused}));
    } finally {await supervisor.close();}`;
  try {
    const output = await new Promise<string>((resolve, reject) => {
      const child = spawn(process.execPath, ['--input-type=module', '-e', script, directory], { stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '';
      child.stdout.setEncoding('utf8'); child.stdout.on('data', (value: string) => { stdout = (stdout + value).slice(0, 8192); });
      child.stderr.resume();
      const timeout = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('Emergency supervisor fixture timed out.')); }, PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.startupTimeoutMs * 2 + PLUGIN_SUPERVISOR_RESOURCE_DEFAULTS.shutdownTimeoutMs);
      child.once('error', () => { clearTimeout(timeout); reject(new Error('Emergency supervisor fixture could not start.')); });
      child.once('exit', (status) => { clearTimeout(timeout); if (status === 0) resolve(stdout); else reject(new Error('Emergency supervisor fixture failed.')); });
    });
    assert.deepEqual(JSON.parse(output.trim()), { workers: 0, invocations: 0, refused: true });
  } finally { await rm(directory, { recursive: true, force: true }); }
});
