import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

type Event = { event: string; [field: string]: unknown };

function start(scenario: string, readyPath: string) {
  const child = fork(fileURLToPath(new URL('./notification-delivery-worker-process.fixture.mts', import.meta.url)), [scenario], {
    execArgv: [], stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
      NOTIFICATION_WORKER_READY_PATH: readyPath, NOTIFICATION_WORKER_IDENTITY: scenario,
      NOTIFICATION_WORKER_HEARTBEAT_MS: '500', LOG_LEVEL: 'info' },
  });
  const events: Event[] = [];
  let stdout = ''; let stderr = ''; let terminal = false; let spawnError: Error | undefined;
  const waiting = new Set<() => void>();
  const notify = () => { for (const wake of waiting) wake(); };
  child.stdout!.on('data', (bytes: Buffer) => { stdout += bytes.toString(); });
  child.stderr!.on('data', (bytes: Buffer) => { stderr += bytes.toString(); });
  child.on('message', (message: unknown) => {
    if (message && typeof message === 'object' && 'event' in message && typeof message.event === 'string') {
      events.push(message as Event); notify();
    }
  });
  child.on('error', (error) => { spawnError = error; terminal = true; notify(); });
  const closed = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve) => {
    child.once('close', (code, signal) => { terminal = true; notify(); resolve({ code, signal }); });
  });
  const watchdog = setTimeout(() => child.kill('SIGKILL'), 10_000);
  closed.finally(() => clearTimeout(watchdog));
  return {
    child, events, closed,
    output: () => ({ stdout, stderr }),
    send: (message: object) => new Promise<void>((resolve, reject) => child.send(message, (error) => error ? reject(error) : resolve())),
    async event(name: string): Promise<Event> {
      for (;;) {
        const found = events.find((entry) => entry.event === name);
        if (found) return found;
        assert.equal(terminal, false, `Child exited before ${name}: ${spawnError?.message ?? stderr}\n${stdout}`);
        await new Promise<void>((resolve) => { waiting.add(wake); function wake() { waiting.delete(wake); resolve(); } });
      }
    },
    async dispose() { if (!terminal) child.kill('SIGKILL'); await closed; },
  };
}

type Worker = ReturnType<typeof start>;
const names = (worker: Worker) => worker.events.map((event) => event.event);
const cleanup = ['heartbeat.removed', 'attachments.close', 'assets.close', 'plugins.close', 'storage.close', 'database.close'];

async function fixture(run: (directory: string) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), 'platform-worker-process-'));
  try { await run(directory); } finally { await rm(directory, { recursive: true, force: true }); }
}

async function successfulStop(worker: Worker) {
  const settled = await worker.event('settled');
  assert.equal(settled.signalsRemoved, true);
  assert.deepEqual(await worker.closed, { code: 0, signal: null });
  assert.equal(worker.output().stderr, '');
}

async function forcedStop(worker: Worker) {
  assert.deepEqual(await worker.closed, { code: 1, signal: null });
  assert.match(worker.output().stdout, /"event":"fixture.children.retired"/u);
  assert.equal(names(worker).includes('settled'), false);
}

test('worker signals stop running lanes and remove owned heartbeat, listeners and all resources', async (t) => {
  for (const signal of ['SIGINT', 'SIGTERM']) await t.test(signal, () => fixture(async (directory) => {
    const worker = start('signal', join(directory, 'ready.json'));
    try {
      await worker.event('batch.started');
      assert.equal(names(worker).filter((name) => name === 'forms.resolver.registered').length, 1);
      assert.ok(names(worker).indexOf('forms.resolver.registered') < names(worker).indexOf('database.open'));
      const marker = JSON.parse(await readFile(join(directory, 'ready.json'), 'utf8'));
      assert.equal(marker.pid, worker.child.pid); assert.equal(marker.identity, 'signal');
      await worker.send({ signal }); await successfulStop(worker);
      assert.ok(names(worker).includes('batch.aborted')); assert.ok(names(worker).includes('connection.stopped'));
      assert.deepEqual(names(worker).filter((name) => cleanup.includes(name)), cleanup);
      await assert.rejects(readFile(join(directory, 'ready.json')), { code: 'ENOENT' });
    } finally { await worker.dispose(); }
  }));
});

test('operator drain finishes its bounded batch without cancelling the handler', () => fixture(async (directory) => {
  const worker = start('drain', join(directory, 'ready.json'));
  try {
    await worker.event('batch.started'); await worker.send({ drain: true });
    const completed = await worker.event('batch.completed'); assert.equal(completed.aborted, false);
    await successfulStop(worker); assert.equal(names(worker).includes('batch.aborted'), false);
    assert.equal(names(worker).filter((name) => name === 'batch.started').length, 1);
  } finally { await worker.dispose(); }
}));

test('signals and cold-start drain prevent later initialization after a held stage settles', async (t) => {
  const stages = ['storage.open', 'plugins.open', 'languages.open', 'database.ping'];
  for (const [index, stage] of stages.entries()) await t.test(stage, () => fixture(async (directory) => {
    const worker = start(`hold:${stage}`, join(directory, 'ready.json'));
    try {
      await worker.event(stage); await worker.send(index % 2 ? { drain: true } : { signal: 'SIGTERM' });
      await worker.event('deadline.started'); await worker.send({ release: stage }); await successfulStop(worker);
      assert.equal(names(worker).includes('heartbeat.written'), false); assert.equal(names(worker).includes('batch.started'), false);
      for (const later of stages.slice(index + 1)) assert.equal(names(worker).includes(later), false);
    } finally { await worker.dispose(); }
  }));
});

test('stop deadlines cover blocked startup, running work, shutdown reads and cleanup; repeat signals never extend them', async (t) => {
  for (const scenario of ['hold:storage.open', 'hold:plugins.open', 'hold:languages.open', 'hold:database.ping',
    'hang:batch', 'hold:shutdown.read', 'hang:storage.close']) await t.test(scenario, () => fixture(async (directory) => {
      const worker = start(scenario, join(directory, 'ready.json'));
      try {
        await worker.event(scenario.startsWith('hold:') ? scenario.slice(5) : 'batch.started');
        await worker.send({ signal: 'SIGINT' }); await worker.event('deadline.started'); await worker.send({ signal: 'SIGTERM' });
        await forcedStop(worker);
      } finally { await worker.dispose(); }
    }));
});

test('startup and heartbeat failures close every acquired resource and preserve cleanup errors', async (t) => {
  for (const scenario of ['fail:storage.open', 'fail:plugins.open', 'fail:languages.open', 'fail:database.ping',
    'heartbeat-failure', 'heartbeat-cleanup-failure', 'primary-and-cleanup', 'cleanup-failures', 'shutdown-read-failure']) {
    await t.test(scenario, () => fixture(async (directory) => {
      const worker = start(scenario, join(directory, 'ready.json'));
      try {
        if (scenario === 'cleanup-failures' || scenario === 'heartbeat-cleanup-failure') {
          await worker.event('batch.started'); await worker.send({ signal: 'SIGTERM' });
        }
        const rejected = await worker.event('rejected');
        assert.equal(rejected.signalsRemoved, true); assert.deepEqual(await worker.closed, { code: 1, signal: null });
        const failures = rejected.failures as string[]; assert.ok(failures.length > 0);
        const operations: Record<string, string> = {
          'fail:storage.open': 'recoverExtensionStorage',
          'fail:plugins.open': 'registerWorkerPlugins',
          'fail:languages.open': 'registerWorkerLanguages',
          'fail:database.ping': 'pingWorkerDatabase',
          'heartbeat-failure': 'writeWorkerHeartbeat',
        };
        const operationId = operations[scenario];
        if (operationId) {
          const failed = worker.output().stdout.trim().split('\n').map((line) => JSON.parse(line) as Event).find(({ event }) => event === 'worker_failed');
          assert.ok(failed);
          assert.deepEqual(Object.keys(failed).sort(), ['duration_ms', 'event', 'level', 'operation_id', 'startup_failure_code']);
          assert.equal(failed.operation_id, operationId); assert.equal(failed.startup_failure_code, 'startup.failed');
          assert.equal(failed.level, 'error');
          assert.ok(typeof failed.duration_ms === 'number' && Number.isInteger(failed.duration_ms) && failed.duration_ms >= 0 && failed.duration_ms <= 120_000);
          assert.doesNotMatch(worker.output().stdout, /fixture:|password|secret/iu);
        }
        if (scenario === 'primary-and-cleanup') assert.deepEqual(failures, ['fixture:plugins.open', 'fixture:storage.close']);
        if (scenario === 'cleanup-failures') assert.deepEqual(failures, cleanup.slice(1).map((name) => `fixture:${name}`));
        const acquired = names(worker);
        if (acquired.includes('storage.open')) assert.ok(acquired.includes('storage.close'));
        if (acquired.includes('plugins.open')) assert.ok(acquired.includes('plugins.close'));
        if (acquired.includes('database.open')) assert.ok(acquired.includes('database.close'));
        assert.equal(worker.output().stdout.includes('runtime_stop_timeout'), false);
      } finally { await worker.dispose(); }
    }));
  }
});

test('running worker failures retain safe cause codes without startup duration or private messages', () => fixture(async (directory) => {
  const readyPath = join(directory, 'ready.json');
  const worker = start('runtime-heartbeat-failure', readyPath);
  try {
    await worker.event('batch.started');
    const rejected = await worker.event('rejected');
    assert.equal(rejected.signalsRemoved, true);
    assert.deepEqual(await worker.closed, { code: 1, signal: null });
    const output = worker.output();
    const failed = output.stdout.trim().split('\n').map((line) => JSON.parse(line) as Event).find(({ event }) => event === 'worker_failed');
    assert.deepEqual(failed, { level: 'error', event: 'worker_failed', operation_id: 'executeWorkerTasks', startup_failure_code: 'postgres.08006' });
    assert.doesNotMatch(output.stdout + output.stderr, /private|heartbeat secret|password|fixture:/iu);
    assert.ok(names(worker).includes('batch.aborted'));
    assert.ok(names(worker).includes('connection.stopped'));
    assert.deepEqual(names(worker).filter((name) => cleanup.includes(name)), cleanup);
    await assert.rejects(readFile(readyPath), { code: 'ENOENT' });
  } finally { await worker.dispose(); }
}));

test('fatal unresponsive work retires isolated children and a fresh process replaces its stale heartbeat safely', () => fixture(async (directory) => {
  const path = join(directory, 'ready.json'); const failed = start('fatal-provider', path);
  try {
    assert.deepEqual(await failed.closed, { code: 1, signal: null });
    assert.match(failed.output().stdout, /"event":"fixture.children.retired"/u);
    const stale = JSON.parse(await readFile(path, 'utf8')); assert.equal(stale.pid, failed.child.pid);
  } finally { await failed.dispose(); }
  const restarted = start('signal', path);
  try {
    await restarted.event('batch.started'); const marker = JSON.parse(await readFile(path, 'utf8'));
    assert.equal(marker.pid, restarted.child.pid); assert.equal(marker.identity, 'signal');
    await restarted.send({ signal: 'SIGTERM' }); await successfulStop(restarted);
    await assert.rejects(readFile(path), { code: 'ENOENT' });
  } finally { await restarted.dispose(); }
}));

test('cold cancellation preserves a heartbeat owned by another identity', () => fixture(async (directory) => {
  const path = join(directory, 'ready.json');
  const foreign = JSON.stringify({ version: 1, pid: process.pid, identity: 'foreign-worker', heartbeatAt: Date.now() });
  await writeFile(path, foreign); const worker = start('hold:storage.open', path);
  try {
    await worker.event('storage.open'); await worker.send({ signal: 'SIGTERM' }); await worker.event('deadline.started');
    await worker.send({ release: 'storage.open' }); await successfulStop(worker); assert.equal(await readFile(path, 'utf8'), foreign);
  } finally { await worker.dispose(); }
}));
