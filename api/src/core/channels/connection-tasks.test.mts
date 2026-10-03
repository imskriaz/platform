import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import type { BackgroundTask } from '../tasks/types.ts';
import type { IsolatedPluginProcess } from '../plugins/supervisor.ts';
import { HostPluginCredentialVault } from '../extensions/plugin-credential-vault.ts';
import { ManagedConnectionTaskService } from './connection-tasks.ts';
import { connectionTaskConfiguration, CONNECTION_TASK_TYPE, CONNECTION_TASK_QUEUE } from './connection-task-configuration.ts';
import { ManagedChannelConnectionError, type ManagedChannelConnectionStatus } from '@platform/notification-contracts';
import { validateTaskInput } from '../tasks/validation.ts';

const environment = { NOTIFICATION_CREDENTIAL_CURRENT_KEY: 'current',
  NOTIFICATION_CREDENTIAL_KEYS: JSON.stringify({ current: Buffer.alloc(32, 7).toString('base64url') }),
  CONNECTION_ARTIFACT_WAIT_MS: '100', CONNECTION_TASK_POLL_MS: '100', CONNECTION_CANCEL_WAIT_MS: '100' };
const scope = { channelId: '12', networkId: '7', requesterUserId: '3', platformAdmin: false, networkAdmin: true };
const input = { artifactKind: 'qr', revision: '4' } as const;
const manifest = { key: 'sample', version: '1.0.0', name: 'Sample', summary: 'Sample', author: 'Publisher', hostApi: 1,
  allowedScopes: ['platform', 'network'], dependencies: [] } as const;
type Row = { id: string; status: string; payload: Record<string, unknown>; requester: string | null; version: string;
  generation: string; lease_token: string | null; last_error_code?: string };

function fixture(overrides: NodeJS.ProcessEnv = {}) {
  const configured = { ...environment, ...overrides };
  const vault = new HostPluginCredentialVault('sample', configured);
  const queries: string[] = [];
  let row: Row | undefined;
  let allowed = true;
  let enabled = true;
  let generation = '1';
  let queueFull = false;
  let autoArtifact = true;
  let identityValid = true;
  let storageFailed = false;
  let inserts = 0;
  let invocations = 0;
  let invoke: IsolatedPluginProcess['invoke'] = async () => JSON.parse(await vault.open(binding('artifact'), String(row!.payload.artifactCiphertext)));
  const process: IsolatedPluginProcess = { registration: { protocolVersion: 2, key: 'sample', version: '1.0.0',
    notificationDrivers: [], managedConnections: [{ providerKey: 'sample.connection', driverKey: 'sample.delivery',
      name: 'Sample', supportedTypes: ['whatsapp'], artifactKinds: ['qr'], community: true }], contractDescriptors: [] },
  ping: async () => undefined, stop: async () => undefined,
  invoke: async (request) => { invocations += 1; return invoke(request); } };
  const registration = { manifest, process };
  const catalog = { manifests: () => [manifest], managedConnectionRuntimeRegistrations: () => [registration] };
  const binding = (key: string) => ({ resourceId: String(row!.payload.attemptId), resourceType: 'connection_attempt', networkId: '7', key });
  const artifact = (): ManagedChannelConnectionStatus => ({ channelId: '12', status: 'awaiting_artifact', source: 'network', sourceNetworkId: '7', available: true,
    revision: '5', artifactKind: 'qr', artifact: 'secret-qr', expiresAt: new Date(Number(row!.payload.deadlineAt) - 10).toISOString(), pollAfterMs: 2_000 });
  const client = { query: async (sql: string, values: unknown[] = []) => {
    queries.push(sql);
    if (sql.includes('lock_current_requester')) return { rows: allowed ? [{ platform_admin: false, network_admin: true }] : [], rowCount: allowed ? 1 : 0 };
    if (sql.includes('plugin_application_generation')) return { rows: [{ generation }], rowCount: 1 };
    if (sql.includes('FROM plugins AS plugin')) return { rows: enabled ? [{ network_id: '7', site_id: null, plugin_key: 'sample', status: 'enabled', network_depth: 0 }] : [], rowCount: enabled ? 1 : 0 };
    if (sql.includes('SELECT network.status')) return { rows: [{ status: 'active' }], rowCount: 1 };
    if (sql.includes('SELECT result.id')) return { rows: identityValid ? [{ id: '12' }] : [], rowCount: identityValid ? 1 : 0 };
    if (sql.includes('INSERT INTO background_tasks')) {
      if (queueFull) throw Object.assign(new Error('full'), { code: 'PQT01' });
      inserts += 1;
      row = { id: '1', status: 'pending', payload: JSON.parse(String(values[2])), requester: String(values[14]),
        version: String(values[11]), generation: String(values[12]), lease_token: null };
    }
    if (sql.includes('currval')) return { rows: [{ id: '1' }], rowCount: 1 };
    if (sql.includes('SELECT id FROM background_tasks')) return { rows: row?.status === 'running' && row.payload.cancelled === false
      && row.lease_token === values[2] && Number(row.payload.deadlineAt) > Date.now() ? [{ id: row.id }] : [], rowCount: 1 };
    if (sql.includes('SELECT id::text,status,payload')) {
      if (sql.includes('ORDER BY') && row && row.payload.channelId !== values[4] && row.payload.resultChannelId !== values[4]) return { rows: [], rowCount: 0 };
      if (row && autoArtifact && !sql.includes('ORDER BY') && !row.payload.artifactCiphertext) {
        row.payload.artifactCiphertext = await vault.seal(binding('artifact'), JSON.stringify(artifact()));
      }
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }
    if (sql.includes("'artifactCiphertext'")) {
      if (storageFailed) throw Object.assign(new Error('Storage unavailable'), { code: '53100' });
      row!.payload.artifactCiphertext = values[2]; row!.payload.resultChannelId = values[3];
    }
    if (sql.includes("jsonb_build_object('cancelled',true")) {
      row!.payload.cancelled = true;
      if (row!.status === 'pending') row!.payload.physicalSettled = true;
      if (row!.status === 'pending') row!.status = 'failed';
    }
    return { rows: [], rowCount: 1 };
  } };
  const transactions = async (_context: unknown, operation: (client: never) => Promise<unknown>) => operation(client as never);
  const service = new ManagedConnectionTaskService(() => catalog as never, configured, transactions as never);
  return { service, registration: registration as never, queries, vault, artifact, binding,
    get row() { return row; }, get inserts() { return inserts; }, get invocations() { return invocations; },
    set row(value: Row | undefined) { row = value; },
    set allowed(value: boolean) { allowed = value; }, set enabled(value: boolean) { enabled = value; },
    set generation(value: string) { generation = value; }, set queueFull(value: boolean) { queueFull = value; },
    set identityValid(value: boolean) { identityValid = value; }, set storageFailed(value: boolean) { storageFailed = value; },
    set autoArtifact(value: boolean) { autoArtifact = value; }, set invoke(value: IsolatedPluginProcess['invoke']) { invoke = value; } };
}

async function running(f: ReturnType<typeof fixture>): Promise<BackgroundTask> {
  await f.service.start(f.registration, 'sample.connection', scope, input);
  f.row!.status = 'running';
  f.row!.lease_token = randomUUID();
  return { id: '1', taskType: CONNECTION_TASK_TYPE, queueKey: CONNECTION_TASK_QUEUE, networkId: '7', payload: f.row!.payload,
    status: 'running', priority: 5, attemptCount: 1, maxAttempts: 1, availableAt: new Date(), createdAt: new Date(), updatedAt: new Date(),
    leaseToken: f.row!.lease_token!, leaseExpiresAt: new Date(Date.now() + 120_000),
    pluginAuthority: { ownerKey: 'sample', version: '1.0.0', generation: '1', taskKey: 'sample.connection', origin: 'requester', requesterUserId: '3' } };
}

test('queues encrypted input atomically and recovers the same authorized artifact without another attempt', async () => {
  const f = fixture();
  const result = await f.service.start(f.registration, 'sample.connection', scope, input);
  assert.equal(result.artifact, 'secret-qr');
  assert.equal(f.inserts, 1);
  assert.equal(JSON.stringify(f.row).includes('secret-qr'), false);
  const deadline = f.row!.payload.deadlineAt;
  assert.deepEqual(await f.service.start(f.registration, 'sample.connection', scope, input), result);
  assert.equal(f.inserts, 1);
  assert.equal(f.row!.payload.deadlineAt, deadline);
  await assert.rejects(f.service.start(f.registration, 'sample.connection', { ...scope, requesterUserId: '4' }, input),
    (error: unknown) => error instanceof ManagedChannelConnectionError && error.code === 'connection_conflict');
  await assert.rejects(f.service.start(f.registration, 'sample.connection', scope, { ...input, revision: '5' }), ManagedChannelConnectionError);
});

test('denies malformed scope/input and unsupported artifacts before enqueueing or invoking code', async () => {
  const f = fixture();
  for (const badScope of [{ ...scope, requesterUserId: undefined }, { ...scope, channelId: '0' }, { ...scope, networkId: 'invalid' }]) {
    await assert.rejects(f.service.start(f.registration, 'sample.connection', badScope, input), ManagedChannelConnectionError);
  }
  for (const badInput of [{ ...input, revision: '01' }, { ...input, recipient: '+8801700000000' },
    { artifactKind: 'pairing_code', revision: '4', recipient: '+8801700000000' }, { ...input, extra: true }]) {
    await assert.rejects(f.service.start(f.registration, 'sample.connection', scope, badInput as never), ManagedChannelConnectionError);
  }
  assert.equal(f.inserts, 0);
  assert.equal(f.invocations, 0);
});

test('queue-full, revoked requester and disabled release never acknowledge acceptance', async () => {
  for (const kind of ['queueFull', 'allowed', 'enabled'] as const) {
    const f = fixture();
    f[kind] = kind === 'queueFull';
    await assert.rejects(f.service.start(f.registration, 'sample.connection', scope, input), ManagedChannelConnectionError);
    assert.equal(f.inserts, 0);
  }
});

test('request timeout retains original durable intent and later exact start recovers it', async () => {
  const f = fixture(); f.autoArtifact = false;
  await assert.rejects(f.service.start(f.registration, 'sample.connection', scope, input), ManagedChannelConnectionError);
  assert.equal(f.inserts, 1);
  const deadline = f.row!.payload.deadlineAt;
  f.autoArtifact = true;
  assert.equal((await f.service.start(f.registration, 'sample.connection', scope, input)).artifact, 'secret-qr');
  assert.equal(f.inserts, 1);
  assert.equal(f.row!.payload.deadlineAt, deadline);
});

test('progress publishes the artifact while final invocation retains its live execution and host fences', async () => {
  const f = fixture(); const task = await running(f);
  let finish!: () => void; let published!: () => void;
  const done = new Promise<void>((resolve) => { finish = resolve; });
  const publication = new Promise<void>((resolve) => { published = resolve; });
  f.invoke = async (request) => {
    assert.equal(request.deadlineAt, task.payload.deadlineAt);
    assert.equal(request.target, 'managedConnection');
    await request.transactionRunner!({}, async () => undefined);
    await request.onProgress!(f.artifact());
    published(); await done;
    return undefined;
  };
  let settled = false;
  const work = f.service.execute(task, new AbortController().signal).then(() => { settled = true; });
  await publication;
  assert.equal(settled, false);
  assert.ok(f.row!.payload.artifactCiphertext);
  assert.ok(f.queries.some((sql) => sql.includes('lease_expires_at>clock_timestamp()')));
  finish(); await work;
  assert.equal(settled, true);
});

test('every late effect and progress publication denies requester revocation, release retirement and lost lease', async () => {
  for (const kind of ['requester', 'generation', 'cancelled', 'lease'] as const) {
    const f = fixture(); const task = await running(f);
    f.invoke = async (request) => {
      if (kind === 'requester') f.allowed = false;
      if (kind === 'generation') f.generation = '2';
      if (kind === 'cancelled') f.row!.payload.cancelled = true;
      if (kind === 'lease') f.row!.lease_token = randomUUID();
      await assert.rejects(request.transactionRunner!({}, async () => { throw new Error('must not execute effect'); }), ManagedChannelConnectionError);
      await assert.rejects(request.onProgress!(f.artifact()), ManagedChannelConnectionError);
      throw new ManagedChannelConnectionError('unavailable');
    };
    await assert.rejects(f.service.execute(task, new AbortController().signal), ManagedChannelConnectionError);
  }
});

test('pending cancellation terminalizes admission and disconnect carries only the exact attempt identity', async () => {
  const f = fixture(); await f.service.start(f.registration, 'sample.connection', scope, input);
  const attemptId = f.row!.payload.attemptId;
  f.invoke = async (request) => {
    assert.equal(request.method, 'disconnect');
    assert.equal((request.args[0] as { cancelledAttemptId: string }).cancelledAttemptId, attemptId);
    return { channelId: '12', status: 'disconnected', source: 'network', sourceNetworkId: '7', available: true,
      revision: '5', remoteDisconnectConfirmed: false };
  };
  assert.equal((await f.service.invoke(f.registration, 'sample.connection', scope, 'disconnect', '4')).status, 'disconnected');
  assert.equal(f.row!.payload.cancelled, true);
  assert.equal(f.row!.status, 'failed');
});

test('disconnect waits for running invocation settlement before starting its new child', async () => {
  const f = fixture({ CONNECTION_CANCEL_WAIT_MS: '1000' }); const task = await running(f);
  let entered!: () => void; const started = new Promise<void>((resolve) => { entered = resolve; });
  let finished = false;
  f.invoke = async (request) => {
    if (request.method === 'start') {
      entered();
      await new Promise<void>((resolve) => { request.signal!.addEventListener('abort', () => resolve(), { once: true }); });
      throw new ManagedChannelConnectionError('unavailable');
    }
    assert.equal(finished, true);
    assert.equal(f.row!.status, 'failed');
    return { channelId: '12', status: 'disconnected', source: 'network', sourceNetworkId: '7', available: true,
      revision: '5', remoteDisconnectConfirmed: true };
  };
  const work = f.service.execute(task, new AbortController().signal).catch(() => undefined).finally(() => {
    finished = true; f.row!.status = 'failed'; f.row!.payload.physicalSettled = true;
  });
  await started;
  assert.equal((await f.service.invoke(f.registration, 'sample.connection', scope, 'disconnect', '4')).remoteDisconnectConfirmed, true);
  await work;
  assert.equal(f.invocations, 2);
});

test('expired or cross-scope progress is denied before artifact storage', async () => {
  for (const change of [{ sourceNetworkId: '8' }, { available: false }, { revision: '0' },
    { expiresAt: new Date(0).toISOString() }, { expiresAt: new Date(Date.now() + 200_000).toISOString() },
    { artifactKind: 'pairing_code', artifact: 'short' }, { artifact: undefined }]) {
    const f = fixture(); const task = await running(f); delete f.row!.payload.artifactCiphertext;
    f.invoke = async (request) => {
      await assert.rejects(request.onProgress!({ ...f.artifact(), ...change } as never), ManagedChannelConnectionError);
      return undefined;
    };
    await f.service.execute(task, new AbortController().signal);
    assert.equal(f.row!.payload.artifactCiphertext, undefined);
  }
});

test('terminal exact repeats replay acceptance or the safe failure without regenerating an attempt', async () => {
  for (const terminal of ['completed', 'failed']) {
    const f = fixture(); const accepted = await f.service.start(f.registration, 'sample.connection', scope, input);
    f.row!.status = terminal; f.row!.last_error_code = 'revision_conflict';
    if (terminal === 'completed') assert.deepEqual(await f.service.start(f.registration, 'sample.connection', scope, input), accepted);
    else await assert.rejects(f.service.start(f.registration, 'sample.connection', scope, input),
      (error: unknown) => error instanceof ManagedChannelConnectionError && error.code === 'revision_conflict');
    assert.equal(f.inserts, 1);
  }
});

test('already connected publication recovers its current status without requiring another artifact', async () => {
  const f = fixture(); const task = await running(f);
  f.invoke = async (request) => {
    await request.onProgress!({ channelId: '12', status: 'connected', source: 'network', sourceNetworkId: '7',
      available: true, revision: '5' });
    return undefined;
  };
  await f.service.execute(task, new AbortController().signal);
  f.row!.status = 'completed';
  f.invoke = async () => ({ channelId: '12', status: 'connected', source: 'network', sourceNetworkId: '7',
    available: true, revision: '5' });
  assert.equal((await f.service.start(f.registration, 'sample.connection', scope, input)).status, 'connected');
  assert.equal(f.inserts, 1);
});

test('exact repeat reads rotated QR without restarting or extending the original attempt', async () => {
  const f = fixture(); await f.service.start(f.registration, 'sample.connection', scope, input);
  const deadline = f.row!.payload.deadlineAt;
  f.invoke = async (request) => {
    assert.equal(request.method, 'status');
    await request.transactionRunner!({}, async () => undefined);
    return { ...f.artifact(), artifact: 'rotated-qr' };
  };
  assert.equal((await f.service.start(f.registration, 'sample.connection', scope, input)).artifact, 'rotated-qr');
  assert.equal(f.inserts, 1); assert.equal(f.row!.payload.deadlineAt, deadline);
});

test('another channel cannot cancel an attempt; verified local replacement can find it', async () => {
  const f = fixture(); await f.service.start(f.registration, 'sample.connection', scope, input);
  assert.equal(await f.service.cancel(f.registration, 'sample.connection', { ...scope, channelId: '99' }), undefined);
  assert.equal(f.row!.payload.cancelled, false);
  f.row!.payload.resultChannelId = '13';
  assert.equal(await f.service.cancel(f.registration, 'sample.connection', { ...scope, channelId: '13' }), f.row!.payload.attemptId);
});

test('unverified channel lineage and storage-full publication never acknowledge progress', async () => {
  for (const cause of ['identityValid', 'storageFailed'] as const) {
    const f = fixture(); const task = await running(f); delete f.row!.payload.artifactCiphertext;
    f[cause] = cause === 'storageFailed';
    f.invoke = async (request) => { await request.onProgress!(f.artifact()); return undefined; };
    await assert.rejects(f.service.execute(task, new AbortController().signal));
    assert.equal(f.row!.payload.artifactCiphertext, undefined);
  }
});

test('expired, cancelled, malformed and wrong-authority durable work never starts a child', async () => {
  for (const change of [{ payload: {} }, { siteId: '9' }, { pluginAuthority: undefined }, { leaseToken: undefined },
    { taskType: 'plugins.dispatch' }, { queueKey: 'server' }, { maxAttempts: 2 }, { attemptCount: 2 }]) {
    const f = fixture(); const task = await running(f);
    await assert.rejects(f.service.execute({ ...task, ...change }, new AbortController().signal), ManagedChannelConnectionError);
    assert.equal(f.invocations, 0);
  }
});

test('Task authority and resource configuration bound the separate lane', () => {
  const authority = { origin: 'requester', ownerKey: 'sample', version: '1.0.0', generation: '1', taskKey: 'sample.connection', requesterUserId: '3' } as const;
  assert.equal(validateTaskInput({ taskType: CONNECTION_TASK_TYPE, queueKey: CONNECTION_TASK_QUEUE,
    pluginAuthority: authority, maxAttempts: 1 }).pluginAuthority?.requesterUserId, '3');
  for (const change of [{ pluginAuthority: undefined }, { siteId: '9', networkId: '7' },
    { queueKey: 'server' }, { maxAttempts: 2 },
    { pluginAuthority: { ...authority, origin: 'scheduled', requesterUserId: undefined } }]) {
    assert.throws(() => validateTaskInput({ taskType: CONNECTION_TASK_TYPE, queueKey: CONNECTION_TASK_QUEUE,
      pluginAuthority: authority, maxAttempts: 1, ...change } as never));
  }
  assert.equal(connectionTaskConfiguration({ DATABASE_URL: 'postgres://u:p@localhost/test?pool_max_conns=2' }).concurrency, 1);
  for (const env of [{ CONNECTION_TASK_CONCURRENCY: '9' }, { CONNECTION_TASK_LIFETIME_MS: '120001' },
    { CONNECTION_TASK_POLL_MS: '0' }, { DATABASE_URL: '' }, { DATABASE_URL: 'postgres://u:p@localhost/test?pool_max_conns=1' }]) {
    assert.throws(() => connectionTaskConfiguration(env));
  }
});
