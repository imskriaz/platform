import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { IsolatedPluginSupervisor } from './supervisor.ts';

const status = { channelId: '1', status: 'awaiting_artifact', source: 'platform', available: true,
  revision: '1', artifactKind: 'qr', artifact: 'qr', expiresAt: '2099-01-01T00:00:00.000Z', pollAfterMs: 1_000 };
async function fixture(body: string) {
  const directory = await mkdtemp(join(tmpdir(), 'platform-managed-progress-'));
  await writeFile(join(directory, 'server.mjs'), `let invocationId; process.on('message',message=>{if(message.type==='invoke')invocationId=message.id});
  export const registration = { registerManagedChannelConnections(scope) {
    scope.register({providerKey:'sample.connection',driverKey:'sample.driver',name:'Sample',supportedTypes:['whatsapp'],
    artifactKinds:['qr'],community:true,status:async()=>(${JSON.stringify(status)}),disconnect:async()=>(${JSON.stringify(status)}),
    start:async(channel,input,context)=>{${body};return ${JSON.stringify(status)};}});
  }};`);
  return { input: { key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' as const },
    cleanup: () => rm(directory, { recursive: true, force: true }) };
}

test('artifact acknowledgement keeps host transaction and credential guards live until explicit work completes', async () => {
  const item = await fixture(`context.waitUntil(new Promise(resolve=>setTimeout(resolve,30)).then(async()=>{
    await scope.runTransaction(channel,async client=>{await client.query('SELECT 1 FROM channels',[])});
    await scope.credentialVault.open({resourceId:'1',resourceType:'channel',key:'auth'},'cipher');
  }))`);
  let guards = 0, decrypts = 0, publications = 0;
  const supervisor = new IsolatedPluginSupervisor({ credentialVaultFactory: () => ({ seal: async () => 'cipher', open: async () => { decrypts += 1; return 'plain'; } }) });
  try {
    const plugin = await supervisor.start(item.input);
    await plugin.invoke({ target: 'managedConnection', key: 'sample.connection', method: 'start',
      args: [{ channelId: '1', platformAdmin: true, networkAdmin: false }, { artifactKind: 'qr', revision: '0' }],
      deadlineAt: Date.now() + 5_000,
      onProgress: async (value) => { publications += 1; assert.deepEqual(value, status); assert.equal(decrypts, 0); },
      transactionRunner: async (_context, operation) => { guards += 1; return operation({ query: async () => ({ rows: [] }) }); } });
    assert.equal(publications, 1); assert.equal(guards, 2); assert.equal(decrypts, 1);
  } finally { await supervisor.close(); await item.cleanup(); }
});

for (const mode of ['duplicate', 'malformed', 'late'] as const) {
  test(`${mode} progress cannot publish a second artifact or escape terminal admission`, async () => {
    const raw = `{type:'managed-progress',invocationId,requestId:'raw-progress',value:${JSON.stringify(status)}}`;
    const body = mode === 'malformed' ? `process.send({...${raw},value:{artifact:'private'}})`
      : mode === 'duplicate' ? `process.send(${raw});process.send({...${raw},requestId:'duplicate-progress'})`
      : `process.send({type:'result',id:invocationId,ok:true,value:${JSON.stringify(status)}});process.send(${raw})`;
    const item = await fixture(body); let publications = 0;
    const supervisor = new IsolatedPluginSupervisor();
    try {
      const plugin = await supervisor.start(item.input);
      const operation = plugin.invoke({ target: 'managedConnection', key: 'sample.connection', method: 'start',
        args: [{ channelId: '1', platformAdmin: true, networkAdmin: false }, { artifactKind: 'qr', revision: '0' }],
        deadlineAt: Date.now() + 5_000, onProgress: async () => { publications += 1; } });
      if (mode === 'late') { await operation; assert.equal(publications, 0); }
      else { await assert.rejects(operation, { diagnosticCode: 'invocation.progress_invalid' }); assert.ok(publications <= 1); }
    } finally { await supervisor.close(); await item.cleanup(); }
  });
}

test('guard denial prevents decryption and cannot be swallowed into successful managed completion', async () => {
  const item = await fixture(`context.waitUntil((async()=>{try{await scope.credentialVault.open({resourceId:'1',resourceType:'channel',key:'auth'},'cipher')}catch{}})())`);
  let decrypts = 0;
  const supervisor = new IsolatedPluginSupervisor({ credentialVaultFactory: () => ({ seal: async () => 'cipher', open: async () => { decrypts += 1; return 'plain'; } }) });
  try {
    const plugin = await supervisor.start(item.input);
    await assert.rejects(plugin.invoke({ target: 'managedConnection', key: 'sample.connection', method: 'start',
      args: [{ channelId: '1', platformAdmin: true, networkAdmin: false }, { artifactKind: 'qr', revision: '0' }],
      deadlineAt: Date.now() + 5_000, onProgress: async () => undefined,
      transactionRunner: async () => { throw new Error('revoked'); } }), { diagnosticCode: 'credential.failed' });
    assert.equal(decrypts, 0);
  } finally { await supervisor.close(); await item.cleanup(); }
});
