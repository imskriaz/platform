import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { validPluginCommandIdentity } from '@platform/extensions';
import { derivePluginRecordIdentity, pluginTaskCommandIdentity, pluginOperationEffectIdentity } from './application-command-identity.ts';
import { IsolatedPluginError, IsolatedPluginSupervisor } from './supervisor.ts';

const key = '12345678-1234-4123-8123-123456789abc';
const task = { pluginKey: 'sample', version: '1.0.0', generation: '9', networkId: '1', siteId: '2',
  taskKey: 'sample.check', idempotencyKey: 'plugin:durable-task-key' };

test('ordered operation effects have distinct stable identities across exact retries', () => {
  const first = pluginOperationEffectIdentity(key, 1);
  assert.ok(validPluginCommandIdentity(first));
  assert.equal(pluginOperationEffectIdentity(key, 1), first);
  assert.notEqual(pluginOperationEffectIdentity(key, 2), first);
  for (const ordinal of [0, -1, 1.5, Infinity, NaN]) assert.throws(() => pluginOperationEffectIdentity(key, ordinal), TypeError);
  assert.throws(() => pluginOperationEffectIdentity('invalid', 1), TypeError);
});

test('task host commands are stable across retry/reboot and distinct across owning task and generation scopes', () => {
  const identity = pluginTaskCommandIdentity(task);
  assert.ok(validPluginCommandIdentity(identity)); assert.equal(identity[14], '8');
  assert.equal(pluginTaskCommandIdentity({ ...task }), identity);
  for (const change of [{ pluginKey: 'other', taskKey: 'other.check' }, { version: '2.0.0' }, { generation: '10' },
    { networkId: '3' }, { siteId: '4' }, { taskKey: 'sample.next-task' }, { idempotencyKey: 'plugin:other-key' }]) {
    assert.notEqual(pluginTaskCommandIdentity({ ...task, ...change }), identity);
  }
  for (const change of [{ generation: '0' }, { networkId: '' }, { siteId: '-1' }, { taskKey: 'other.check' },
    { idempotencyKey: '' }, { idempotencyKey: 'x'.repeat(193) }, { idempotencyKey: 'raw\nkey' }]) {
    assert.throws(() => pluginTaskCommandIdentity({ ...task, ...change }), /identity is invalid/u);
  }
  assert.ok(validPluginCommandIdentity(pluginTaskCommandIdentity({ ...task, idempotencyKey: 'x'.repeat(192) })));
});

test('record commands derive bounded owning IDs independently of caller UUID and preserve compatible upgrade identities', () => {
  const args = ['sample', 'notes', '1', '2', null, key] as const;
  const identity = derivePluginRecordIdentity(...args);
  assert.ok(validPluginCommandIdentity(identity)); assert.equal(identity[14], '8'); assert.notEqual(identity, key);
  assert.equal(derivePluginRecordIdentity(...args), identity);
  for (const changed of [
    ['other', 'notes', '1', '2', null, key], ['sample', 'other', '1', '2', null, key],
    ['sample', 'notes', '3', '2', null, key], ['sample', 'notes', '1', '3', null, key],
    ['sample', 'notes', '1', '2', '3', key], ['sample', 'notes', '1', '2', '4', key],
    ['sample', 'notes', '1', '2', null, '12345678-1234-4123-9123-123456789abc'],
  ] as const) assert.notEqual(derivePluginRecordIdentity(changed[0], changed[1], changed[2], changed[3], changed[4], changed[5]), identity);
  assert.throws(() => derivePluginRecordIdentity('sample', 'notes', '1', '2', null, 'not-a-uuid'));
  assert.throws(() => derivePluginRecordIdentity('sample', 'notes', '0', '2', null, key));
  assert.throws(() => derivePluginRecordIdentity('sample', 'notes', '1', '2', '0', key));
  assert.throws(() => derivePluginRecordIdentity('sample', 'notes', '1\n', '2', null, key));
  assert.throws(() => derivePluginRecordIdentity('sample', 'notes\n', '1', '2', null, key));
});

test('the isolated operation receives an immutable trusted command identity, ignores data spoofing, and rejects missing identities', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'platform-command-identity-'));
  await writeFile(join(directory, 'server.mjs'), `export const registration={registerApplication(scope){scope.register({
    sdkVersion:1,label:'Sample',messages:['Sample','Run','Provided','Identity','Frozen'],settings:[],hooks:[],
    operations:[{key:'sample.run',label:'Run',input:[{key:'provided',label:'Provided',kind:'text',maxLength:36}],
      output:[{key:'identity',label:'Identity',kind:'text',maxLength:36},{key:'frozen',label:'Frozen',kind:'boolean'}]}],
    screens:[{key:'sample.main',label:'Sample',operationKey:'sample.run'}]
  },{operations:{'sample.run'(input,context){let immutable=false;try{context.idempotencyKey=input.provided;}catch{immutable=true;}
    return {identity:context.idempotencyKey,frozen:immutable&&Object.isFrozen(context)};}}});}};`);
  const supervisor = new IsolatedPluginSupervisor();
  try {
    const plugin = await supervisor.start({ key: 'sample', version: '1.0.0', releasePath: directory, serverEntry: 'server.mjs' });
    const input = { target: 'pluginOperation' as const, key: 'sample.run', method: 'invoke' as const,
      args: [{ provided: '12345678-1234-4123-9123-123456789abc' }, { version: '1.0.0', settings: {}, idempotencyKey: key }],
      deadlineAt: Date.now() + 2000 };
    assert.deepEqual(await plugin.invoke(input), { identity: key, frozen: true });
    assert.deepEqual(await plugin.invoke({ ...input, deadlineAt: Date.now() + 2000 }), { identity: key, frozen: true });
    for (const idempotencyKey of [undefined, 'invalid', key.toUpperCase()]) {
      await assert.rejects(plugin.invoke({ ...input, args: [{ provided: key }, { version: '1.0.0', settings: {}, idempotencyKey }],
        deadlineAt: Date.now() + 2000 }), (error: unknown) => error instanceof IsolatedPluginError && error.diagnosticCode === 'invocation.unavailable');
    }
    await plugin.ping();
  } finally { await supervisor.close(); await rm(directory, { recursive: true, force: true }); }
});
