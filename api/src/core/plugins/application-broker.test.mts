import assert from 'node:assert/strict';
import test from 'node:test';
import { PluginApplicationBroker, PluginTaskRetiredError, PluginTaskAuthorizationRevokedError } from './application-broker.ts';
import { PluginApplicationConflictError, PluginApplicationUnavailableError, PluginApplicationForbiddenError } from './application-settings.ts';
import type { TransactionContext } from '../../database/pool.ts';
import type { PoolClient } from 'pg';
import { PostgreSQLPluginActivationRepository } from './activation.ts';
import { TaskQueueFullError } from '../tasks/repository.ts';
import { applicationManifest as manifest, applicationContext as context, applicationDatabase } from './application-test-fixture.mts';
import type { PluginOperationEvidence, PluginOperationReceipt } from './operation-command-ledger.ts';

function fixture() {
  const db = applicationDatabase();
  const broker = new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([manifest], db.runTransaction), db.runTransaction, process.env, {
    authorization: { allowed: async () => true },
  });
  return { db, broker };
}

test('requester admission rechecks current identity and denied capability without queue effects', async () => {
  const { db, broker } = fixture();
  const input = { key:'text-analysis.verify', payload:{words:1,characters:1}, deduplicationKey:'revoked-request' };
  db.options.requesterActive = false;
  await assert.rejects(broker.call(manifest,context,'plugin.tasks.enqueue',input),PluginTaskAuthorizationRevokedError);
  assert.equal(db.jobs().length,0);
  db.options.requesterActive = true;
  const denied = new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([manifest],db.runTransaction),db.runTransaction,{}, {authorization:{allowed:async()=>false}});
  await assert.rejects(denied.call(manifest,context,'plugin.tasks.enqueue',input),PluginTaskAuthorizationRevokedError);
  assert.equal(db.jobs().length,0);
  assert.deepEqual(await broker.call(manifest,context,'plugin.tasks.enqueue',input),{accepted:true});
});

test('scheduled record effects require the exact signed task permission and reject unbound worker authority', async () => {
  const { db,broker }=fixture(); let effects=0;
  broker.recordRepository.execute=async()=>{effects+=1;return {items:[],next_after_id:null};};
  const worker={...context,actor:{userId:''},transactionContext:{networkId:'1',siteId:'2',taskWorker:true}};
  await assert.rejects(broker.call(manifest,worker,'plugin.records.list',{tableKey:'analyses'}),PluginApplicationForbiddenError);
  assert.equal(effects,0);
  await broker.call(manifest,worker,'plugin.records.list',{tableKey:'analyses'},undefined,'9',undefined,'text-analysis.verify');
  assert.equal(effects,1);
  await assert.rejects(broker.call(manifest,worker,'plugin.records.list',{tableKey:'analyses'},undefined,'9',undefined,'other.task'),PluginTaskAuthorizationRevokedError);
  assert.equal(effects,1);
  const declaredTable=broker.recordRepository.table(manifest,'analyses');
  broker.recordRepository.table=()=>({...declaredTable,permissions:{...declaredTable.permissions,read:{capabilityKey:'text-analysis.other',action:'analyze'}}});
  await assert.rejects(broker.call(manifest,worker,'plugin.records.list',{tableKey:'analyses'},undefined,'9',undefined,'text-analysis.verify'),PluginApplicationForbiddenError);
  broker.recordRepository.table=()=>({...declaredTable,scope:'user'});
  await assert.rejects(broker.call(manifest,worker,'plugin.records.list',{tableKey:'analyses'},undefined,'9',undefined,'text-analysis.verify'),PluginApplicationForbiddenError);
  assert.equal(effects,1);
});

test('generation capture is scoped, read-only and rechecks cancellation, retirement and dependency recovery', async () => {
  const { db, broker } = fixture();
  assert.equal(await broker.capture(manifest, context), '9');
  assert.equal(await broker.capture(manifest, context, undefined, '9'), '9');
  db.options.generation = '10';
  await assert.rejects(broker.capture(manifest, context, undefined, '9'), PluginTaskRetiredError);
  assert.equal(await broker.capture(manifest, context), '10');
  for (const option of ['enabled', 'activeSite'] as const) {
    db.options[option] = false;
    await assert.rejects(broker.capture(manifest, context), PluginTaskRetiredError);
    db.options[option] = true;
  }
  db.options.generation = null;
  await assert.rejects(broker.capture(manifest, context), PluginTaskRetiredError);
  db.options.generation = '10'; db.options.failStorage = true;
  await assert.rejects(broker.capture(manifest, context), /storage unavailable/u);
  db.options.failStorage = false;
  const controller = new AbortController(); controller.abort(new Error('cancelled'));
  await assert.rejects(broker.capture(manifest, context, controller.signal), /cancelled/u);
  assert.equal(await broker.capture(manifest, context, undefined, '10'), '10');
  assert.equal(db.jobs().length, 0);
});

test('capture cannot report success when cancellation arrives during transaction settlement', async () => {
  const db = applicationDatabase(); const controller = new AbortController();
  const broker = new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([manifest], db.runTransaction),
    async (scope, operation) => {
      const result = await db.runTransaction(scope, operation);
      controller.abort(new Error('cancelled during settlement'));
      return result;
    });
  await assert.rejects(broker.capture(manifest, context, controller.signal), /cancelled during settlement/u);
  assert.equal(db.jobs().length, 0);
});

test('record broker checks owning capability in the fenced client without elevating ordinary Site membership', async () => {
  const db = applicationDatabase(); const scopes: TransactionContext[] = []; let writes = 0; let authorized = false;
  const broker = new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([manifest], db.runTransaction),
    async (scope, operation) => { scopes.push(scope); return db.runTransaction(scope, operation); }, process.env, {
      authorization: { allowed: async (actor, scope, capability, action, _context, client) => {
        assert.equal(actor.userId, context.actor.userId); assert.equal(scope.siteId, context.tenant.site_id);
        assert.equal(capability, 'text-analysis.analysis'); assert.equal(action, 'analyze'); assert.ok(client);
        return authorized;
      } },
    });
  broker.recordRepository.execute = async () => { writes += 1; return { items: [], next_after_id: null }; };
  await assert.rejects(broker.call(manifest, context, 'plugin.records.list', { tableKey: 'analyses' }), PluginApplicationForbiddenError);
  assert.equal(writes, 0); assert.equal(scopes[0]!.siteAdmin, undefined); assert.equal(scopes[0]!.userId, context.actor.userId);
  authorized = true;
  assert.deepEqual(await broker.call(manifest, context, 'plugin.records.list', { tableKey: 'analyses' }), { items: [], next_after_id: null });
  assert.equal(writes, 1);
});

test('every stale record operation fails before authorization or persistence and carries cancellation to commit', async () => {
  const db = applicationDatabase(); let effects = 0; let permissions = 0;
  const scopes: TransactionContext[] = [];
  const broker = new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([manifest], db.runTransaction),
    async (scope, operation) => { scopes.push(scope); return db.runTransaction(scope, operation); }, process.env, {
      authorization: { allowed: async () => { permissions += 1; return true; } },
    });
  broker.recordRepository.execute = async () => { effects += 1; return { items: [], next_after_id: null }; };
  const id = '12345678-1234-4123-8123-123456789abc';
  const operations = [
    ['plugin.records.list', { tableKey: 'analyses' }], ['plugin.records.get', { tableKey: 'analyses', id }],
    ['plugin.records.create', { tableKey: 'analyses', values: { note: 'Saved' } }],
    ['plugin.records.replace', { tableKey: 'analyses', id, revision: '1', values: { note: 'Saved' } }],
    ['plugin.records.delete', { tableKey: 'analyses', id, revision: '1' }],
    ['plugin.records.translate', { tableKey: 'analyses', id, revision: '1', locale: 'bn', fieldKey: 'note', value: 'Saved' }],
    ['plugin.records.reset', { tableKey: 'analyses', id, revision: '1', locale: 'bn', fieldKey: 'note' }],
  ] as const;
  const controller = new AbortController(); db.options.generation = '10';
  for (const [operation, input] of operations) await assert.rejects(
    broker.call(manifest, context, operation, input, controller.signal, '9', id), PluginTaskRetiredError);
  assert.equal(effects, 0); assert.equal(permissions, 0);
  assert.ok(scopes.every((scope) => scope.signal === controller.signal));
  await broker.call(manifest, context, 'plugin.records.list', { tableKey: 'analyses' }, controller.signal, '10');
  assert.equal(effects, 1); assert.equal(permissions, 1);
});

test('record discovery checks the table read capability in the fenced client without reading records', async () => {
  const db = applicationDatabase(); let allowed = false; let effects = 0;
  const broker = new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([manifest], db.runTransaction), db.runTransaction,
    process.env, { authorization: { allowed: async (_actor, _scope, capability, action, _context, client) => {
      assert.equal(capability, 'text-analysis.analysis'); assert.equal(action, 'analyze'); assert.ok(client); return allowed;
    } } });
  broker.recordRepository.execute = async () => { effects += 1; throw new Error('Discovery must not read business rows.'); };
  await assert.rejects(broker.recordDescriptor(manifest, context, 'analyses'), PluginApplicationForbiddenError);
  allowed = true;
  assert.deepEqual(await broker.recordDescriptor(manifest, context, 'analyses'),
    { plugin_key: manifest.key, table_key: 'analyses', version: manifest.version, activation_generation: '9' });
  db.options.generation = '10';
  assert.equal((await broker.recordDescriptor(manifest, context, 'analyses')).activation_generation, '10');
  await assert.rejects(broker.recordDescriptor(manifest, context, 'missing'), PluginApplicationUnavailableError);
  db.options.enabled = false; await assert.rejects(broker.recordDescriptor(manifest, context, 'analyses'), PluginTaskRetiredError);
  db.options.enabled = true; db.options.failStorage = true;
  await assert.rejects(broker.recordDescriptor(manifest, context, 'analyses'), /storage unavailable/u);
  db.options.failStorage = false;
  const signal = new AbortController(); signal.abort(new Error('cancelled'));
  await assert.rejects(broker.recordDescriptor(manifest, context, 'analyses', signal.signal), /cancelled/u);
  assert.equal((await broker.recordDescriptor(manifest, context, 'analyses')).activation_generation, '10');
  assert.equal(effects, 0);
});
test('host broker exposes exact safe projections and owner enqueue with tenant and generation fencing', async () => {
  const { db, broker } = fixture();
  const clock = await broker.call(manifest, context, 'core.clock.read', {}) as { now: string };
  assert.ok(Number.isFinite(Date.parse(clock.now)));
  const settings = await broker.call(manifest, context, 'plugin.settings.read', {}) as { revision: string; values: unknown };
  assert.match(settings.revision, /^[a-f0-9]{64}$/u); assert.deepEqual(settings.values, { word_limit: 1000 });
  const input = { key: 'text-analysis.verify', payload: { words: 3, characters: 10 }, deduplicationKey: 'request:1' };
  assert.deepEqual(await broker.call(manifest, context, 'plugin.tasks.enqueue', input), { accepted: true });
  assert.deepEqual(await broker.call(manifest, context, 'plugin.tasks.enqueue', input), { accepted: false });
  assert.equal(db.jobs().length, 1);
  const job = db.jobs()[0]!;
  assert.equal(job.queue, 'server'); assert.equal(job.network, '1'); assert.equal(job.site, '2');
  assert.equal(job.payload.generation, '9'); assert.equal(job.payload.pluginKey, 'text-analysis');
  await assert.rejects(() => broker.call(manifest, context, 'plugin.tasks.enqueue', { ...input, payload: { words: 4, characters: 10 } }), PluginApplicationConflictError);
});

test('host broker rejects authority injection, undeclared services, stale/disabled/inactive scope and partial payloads', async () => {
  const { db, broker } = fixture();
  await assert.rejects(() => broker.call(manifest, context, 'core.database.query', { sql: 'SELECT 1' }), PluginApplicationUnavailableError);
  await assert.rejects(() => broker.call(manifest, context, 'core.clock.read', { networkId: '9' }), TypeError);
  await assert.rejects(() => broker.call(manifest, context, 'plugin.tasks.enqueue', { key: 'other.verify', payload: {}, deduplicationKey: 'x' }), PluginApplicationUnavailableError);
  await assert.rejects(() => broker.call(manifest, context, 'plugin.tasks.enqueue', { key: 'text-analysis.verify', payload: { words: 1 }, deduplicationKey: 'x' }), TypeError);
  await assert.rejects(() => broker.call(manifest, context, 'core.clock.read', {}, undefined, 'old'), PluginTaskRetiredError);
  for (const option of ['enabled', 'activeSite'] as const) {
    db.options[option] = false;
    await assert.rejects(() => broker.call(manifest, context, 'core.clock.read', {}), PluginTaskRetiredError);
    db.options[option] = true;
  }
  db.options.generation = null;
  await assert.rejects(() => broker.call(manifest, context, 'core.clock.read', {}), PluginTaskRetiredError);
  assert.equal(db.jobs().length, 0);
});

test('queue/storage failure and cancellation leave no task intent and retries recover safely', async () => {
  const { db, broker } = fixture();
  const input = { key: 'text-analysis.verify', payload: { words: 1, characters: 1 }, deduplicationKey: 'request:1' };
  db.options.queueFull = true;
  await assert.rejects(() => broker.call(manifest, context, 'plugin.tasks.enqueue', input), TaskQueueFullError);
  assert.equal(db.jobs().length, 0);
  db.options.queueFull = false; db.options.failStorage = true;
  await assert.rejects(() => broker.call(manifest, context, 'plugin.tasks.enqueue', input), /storage unavailable/u);
  db.options.failStorage = false;
  const controller = new AbortController(); controller.abort(new Error('cancelled'));
  await assert.rejects(() => broker.call(manifest, context, 'plugin.tasks.enqueue', input, controller.signal), /cancelled/u);
  assert.equal(db.jobs().length, 0);
  assert.deepEqual(await broker.call(manifest, context, 'plugin.tasks.enqueue', input), { accepted: true });
});

test('interactive operation keeps multiple host effects in one transaction and rolls them back together', async () => {
  const { db, broker } = fixture();
  const run = async (deduplicationKey: string) => broker.invokeOperation(manifest, context, '9', `request:${deduplicationKey}`, undefined, async (host) => {
    const clock = await host('core.clock.read', {}, new AbortController().signal);
    assert.equal(typeof (clock as { now: string }).now, 'string');
    return host('plugin.tasks.enqueue', { key: 'text-analysis.verify', payload: { words: 1, characters: 1 }, deduplicationKey }, new AbortController().signal);
  });
  assert.deepEqual(await run('atomic'), { accepted: true });
  assert.equal(db.jobs().length, 1);
  db.options.failEnqueueAt = 2;
  await assert.rejects(() => run('atomic-retry'), /enqueue storage failure/u);
  assert.equal(db.jobs().length, 1);
});

test('operation settlement callback runs on the same transaction client before commit', async () => {
  const { broker } = fixture();
  let settlementClient: unknown;
  const result = await broker.invokeOperation(manifest, context, '9', 'request:settle', undefined,
    async (host) => host('core.clock.read', {}, new AbortController().signal),
    async (client, value) => { settlementClient = client; return { settled: Boolean((value as { now: string }).now) }; });
  assert.ok(settlementClient);
  assert.deepEqual(result, { settled: true });
});

test('operation admission rechecks signed operation and Core visibility on the pinned client', async () => {
  const { broker } = fixture();
  const calls: string[] = [];
  let deny = '';
  broker.dependencies.authorization!.allowed = async (_actor, _scope, capability, action, _context, client) => {
    assert.ok(client); calls.push(`${capability}:${action}`); return capability !== deny;
  };
  await broker.invokeOperation(manifest, context, '9', 'admit', undefined, async (_host, client, current) => {
    assert.equal(current.transactionContext?.siteAdmin, false);
    await broker.authorizeOperation(client, manifest, current, 'text-analysis.analyze');
  });
  assert.deepEqual(calls, ['core.plugins:view', 'text-analysis.analysis:analyze']);
  deny = 'core.plugins';
  await assert.rejects(broker.invokeOperation(manifest, context, '9', 'denied', undefined,
    async (_host, client, current) => broker.authorizeOperation(client, manifest, current, 'text-analysis.analyze')), PluginApplicationForbiddenError);
  await assert.rejects(broker.invokeOperation(manifest, context, '9', 'missing', undefined,
    async (_host, client, current) => broker.authorizeOperation(client, manifest, current, 'text-analysis.missing')), PluginApplicationForbiddenError);
});

test('operation captures unique exercised capabilities and final record witnesses with distinct create identities', async () => {
  const { broker } = fixture();
  const identities: string[] = [];
  const revisions = new Map<string, string>();
  broker.recordRepository.execute = async (_client, _manifest, _context, service, input) => {
    if (service === 'plugin.records.create') {
      identities.push(input.id!); revisions.set(input.id!, '1'); return { id: input.id, revision: '1' };
    }
    revisions.set(input.id!, '2'); return { id: input.id, revision: '2' };
  };
  broker.recordRepository.witness = async (_client, _manifest, _context, tableKey, id) => ({ tableKey, id, revision: revisions.get(id) ?? null, deleted: !revisions.has(id) });
  let evidence!: PluginOperationEvidence;
  await broker.invokeOperation(manifest, context, '9', '12345678-1234-7123-8123-123456789abc', undefined, async (host) => {
    for (const note of ['First', 'Second']) await host('plugin.records.create', { tableKey: 'analyses', values: { note } }, new AbortController().signal);
    await host('plugin.records.replace', { tableKey: 'analyses', id: identities[0], revision: '1', values: { note: 'Updated' } }, new AbortController().signal);
    return {};
  }, async (_client, value, captured) => { evidence = captured; return value; });
  assert.equal(identities.length, 2); assert.notEqual(identities[0], identities[1]);
  assert.deepEqual(evidence.capabilities, [{ capabilityKey: 'text-analysis.analysis', action: 'analyze' }]);
  assert.deepEqual(evidence.records.map(({ revision }) => revision), ['2', '1']);
});

test('receipt replay reauthorizes exercised capabilities and rejects changed, erased or revived records', async () => {
  const { broker } = fixture();
  const reference = { tableKey: 'analyses', id: '12345678-1234-4123-8123-123456789abc', revision: '2', deleted: false };
  const receipt = { result: { version: manifest.version, activation_generation: '9', output: {} },
    capabilities: [{ capabilityKey: 'text-analysis.analysis', action: 'analyze' }], records: [reference] } satisfies PluginOperationReceipt;
  let state: PluginOperationEvidence['records'][number] = reference;
  broker.recordRepository.witness = async () => state;
  const replay = () => broker.invokeOperation(manifest, context, '9', 'replay', undefined,
    async (_host, client, current) => broker.validateOperationReceipt(client, manifest, current, receipt));
  await replay();
  state = { ...reference, revision: '3' }; await assert.rejects(replay(), PluginApplicationConflictError);
  state = { ...reference, deleted: true }; await assert.rejects(replay(), PluginApplicationConflictError);
  state = { ...reference, revision: null, deleted: true }; await assert.rejects(replay(), PluginApplicationConflictError);
  state = reference;
  broker.dependencies.authorization!.allowed = async () => false;
  await assert.rejects(replay(), PluginApplicationForbiddenError);
});

test('operation record evidence is bounded across pages and overflow prevents settlement', async () => {
  const { broker } = fixture();
  let page = 0; let settled = false;
  broker.recordRepository.execute = async () => ({items:Array.from({length:page++ ? 65 : 64}, (_value,index) => ({
    id:`12345678-1234-4123-8123-${String(index+(page===1 ? 0 : 64)).padStart(12,'0')}`,
  })),next_after_id:null});
  broker.recordRepository.witness = async (_client,_manifest,_context,tableKey,id) => ({tableKey,id,revision:'1',deleted:false});
  await assert.rejects(broker.invokeOperation(manifest,context,'9','evidence-capacity',undefined,async(host)=>{
    await host('plugin.records.list',{tableKey:'analyses'},new AbortController().signal);
    await host('plugin.records.list',{tableKey:'analyses'},new AbortController().signal).catch(()=>undefined);
    return {};
  },async(_client,value)=>{settled=true;return value;}),PluginApplicationConflictError);
  assert.equal(settled,false);
});

test('caught host failures taint the whole operation and prevent settlement', async () => {
  const { db, broker } = fixture(); let settled = false;
  await assert.rejects(broker.invokeOperation(manifest, context, '9', 'caught', undefined, async (host) => {
    await host('plugin.tasks.enqueue', { key: 'text-analysis.verify', payload: { words: 1, characters: 1 }, deduplicationKey: 'caught' }, new AbortController().signal);
    await host('core.database.query', {}, new AbortController().signal).catch(() => undefined);
    return { ok: true };
  }, async (_client, result) => { settled = true; return result; }), PluginApplicationUnavailableError);
  assert.equal(settled, false); assert.equal(db.jobs().length, 0);
});

test('invocation failure drains active host work before rollback and skips queued effects', async () => {
  const { broker } = fixture();
  let release!: () => void; let entered!: () => void;
  const active = new Promise<void>((resolve) => { entered = resolve; });
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  let finished = false; let calls = 0; let exited = false;
  broker.callInTransaction = async () => { calls += 1; entered(); await blocked; finished = true; return {}; };
  const running = broker.invokeOperation(manifest, context, '9', 'drain', undefined, async (host) => {
    const first = host('core.clock.read', {}, new AbortController().signal);
    const second = host('core.clock.read', {}, new AbortController().signal);
    void first.catch(() => undefined); void second.catch(() => undefined);
    await active;
    throw new Error('worker failed');
  }).finally(() => { exited = true; });
  await active;
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(exited, false);
  release();
  await assert.rejects(running, /worker failed/u);
  assert.equal(finished, true); assert.equal(calls, 1);
});

test('operation host admission is bounded and sealed before settlement', async () => {
  const db = applicationDatabase();
  const broker = new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([manifest], db.runTransaction), db.runTransaction,
    { PLUGIN_MAX_INVOCATION_HOST_CALLS: '1' });
  let effects = 0; broker.callInTransaction = async () => { effects += 1; return {}; };
  await assert.rejects(broker.invokeOperation(manifest, context, '9', 'bounded', undefined, async (host) => {
    await host('core.clock.read', {}, new AbortController().signal);
    await host('core.clock.read', {}, new AbortController().signal).catch(() => undefined);
    return {};
  }), PluginApplicationUnavailableError);
  assert.equal(effects, 1);
  let retained!: Parameters<Parameters<typeof broker.invokeOperation>[5]>[0];
  await broker.invokeOperation(manifest, context, '9', 'sealed', undefined, async (host) => { retained = host; return {}; });
  await assert.rejects(retained('core.clock.read', {}, new AbortController().signal), PluginApplicationUnavailableError);
  assert.equal(effects, 1);
});

test('parent cancellation applies to host work even with an independent host signal', async () => {
  const { db, broker } = fixture(); const controller = new AbortController(); let calls = 0;
  broker.callInTransaction = async (_client, _manifest, _context, _service, _input, signal) => {
    calls += 1; signal!.throwIfAborted(); return {};
  };
  await assert.rejects(broker.invokeOperation(manifest, context, '9', 'cancel', controller.signal, async (host) => {
    controller.abort(new Error('request cancelled'));
    await host('core.clock.read', {}, new AbortController().signal).catch(() => undefined);
    return {};
  }), /request cancelled/u);
  assert.equal(calls, 0); assert.equal(db.jobs().length, 0);
});

test('operation pins requester and Language before installation and resets service RLS flags', async () => {
  const db = applicationDatabase(); const queries: { sql: string; values: readonly unknown[] }[] = [];
  const run: typeof db.runTransaction = (scope, operation) => db.runTransaction(scope, (client) => operation({
    query: async (sql: string, values: readonly unknown[] = []) => { queries.push({ sql, values }); return client.query(sql, values as unknown[]); },
  } as unknown as PoolClient));
  const broker = new PluginApplicationBroker(new PostgreSQLPluginActivationRepository([manifest], run), run, {}, { authorization: { allowed: async () => true } });
  await broker.invokeOperation(manifest, context, '9', 'flags', undefined, async (host) => {
    await host('plugin.tasks.enqueue', { key: 'text-analysis.verify', payload: { words: 1, characters: 1 }, deduplicationKey: 'flags' }, new AbortController().signal);
    return host('core.clock.read', {}, new AbortController().signal);
  });
  const position = (match: (query: typeof queries[number]) => boolean) => queries.findIndex(match);
  assert.ok(position(({ sql }) => sql.includes('lock_current_requester')) < position(({ values }) => values[0] === 'languages:platform'));
  assert.ok(position(({ values }) => values[0] === 'languages:site:1:2') < position(({ values }) => values[0] === 'plugin-installation:text-analysis'));
  const flags = queries.filter(({ sql }) => sql.includes("set_config('app.task_producer'"));
  assert.deepEqual(flags.map(({ values }) => values), [['true', 'false'], ['false', 'false']]);
  db.options.requesterActive = false;
  await assert.rejects(broker.invokeOperation(manifest, context, '9', 'revoked', undefined, async () => ({})), PluginTaskAuthorizationRevokedError);
});
