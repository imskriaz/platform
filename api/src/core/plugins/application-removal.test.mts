import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { PluginApplicationRemovalService } from './application-removal.ts';
import { PluginApplicationForbiddenError } from './application-settings.ts';
import { PluginApplicationConflictError } from './application-settings.ts';
import { TaskQueueFullError } from '../tasks/repository.ts';
import type { PluginTransactionRunner } from './types.ts';
import type { AdminRequestContext } from '../admin-control/types.ts';
import type { BackgroundTask } from '../tasks/types.ts';

const context = { actor: { userId: '1', platformAdmin: true }, tenant: { network_id: '1', site_id: '2' } } as AdminRequestContext;

test('retained contribution references return conflict before process shutdown and unrelated storage errors propagate', async () => {
  let stopped = false;
  const rejection = Object.assign(new Error('Retained reference'), { constraint: 'plugin_contribution_references', code: '23514' });
  const service = new PluginApplicationRemovalService(async () => { throw rejection; }, async () => { stopped = true; });
  await assert.rejects(service.request(context,'text-analysis'), PluginApplicationConflictError);
  assert.equal(stopped,false);
  const unavailable = new PluginApplicationRemovalService(async () => { throw new Error('Storage unavailable'); }, async () => { stopped = true; });
  await assert.rejects(unavailable.request(context,'text-analysis'), /Storage unavailable/u);
  assert.equal(stopped,false);
});
const task: BackgroundTask = { id: '7', taskType: 'plugins.remove', queueKey: 'server', payload: { pluginKey: 'text-analysis' },
  priority: 0, status: 'running', attemptCount: 1, maxAttempts: 20, availableAt: new Date(), createdAt: new Date(), updatedAt: new Date() };

function database(options: { queueFull?: boolean; dependent?: boolean; cleanupFailure?: boolean; ownedStorageFailure?: boolean } = {}) {
  let state = { requested: false, removed: false, taskId: null as string | null, settings: 125, activations: 3, widgets: 125, pending: 125,
    connectionPending: 3, foreignPending: 5, ownedRecords: 250, retainedRecords: 5, released: false, enqueues: 0 };
  const client = {
    async query(sql: string, values: readonly unknown[] = []) {
      if (sql.includes('SELECT removal_requested_at')) return { rows: [{ removal_requested_at: state.requested ? new Date() : null,
        removed_at: state.removed ? new Date() : null, removal_task_id: state.taskId }], rowCount: 1 };
      if (sql.includes('SELECT manifest')) return { rows: [{ manifest: { serverEntry: 'server.mjs', application: {} } }], rowCount: 1 };
      if (sql.includes('SELECT 1 FROM plugin_installation_releases')) return { rows: options.dependent ? [{}] : [], rowCount: options.dependent ? 1 : 0 };
      if (sql.includes('SELECT status FROM background_tasks')) return { rows: [{ status: 'pending' }], rowCount: 1 };
      if (sql.includes('INSERT INTO background_tasks')) {
        if (options.queueFull) throw new TaskQueueFullError();
        state.enqueues += 1; return { rows: [], rowCount: 1 };
      }
      if (sql.includes('currval(')) return { rows: [{ id: '7' }], rowCount: 1 };
      if (sql.includes('removal_task_id = $2')) { state.requested = true; state.taskId = String(values[1]); }
      if (sql.includes('UPDATE background_tasks job')) {
        assert.deepEqual(values, ['text-analysis', 100]);
        const count = Math.min(100, state.pending); state.pending -= count;
        const connections = sql.includes("task_type = 'channels.connect' AND plugin_owner_key = $1")
          ? Math.min(100 - count, state.connectionPending) : 0;
        state.connectionPending -= connections;
        return { rows: [], rowCount: count + connections };
      }
      if (sql.includes('DELETE FROM setting')) {
        if (options.cleanupFailure) throw new Error('storage unavailable');
        const count = Math.min(100, state.settings); state.settings -= count; return { rows: [], rowCount: count };
      }
      if (sql.includes('DELETE FROM plugins')) {
        const count = Math.min(100, state.activations); state.activations -= count; return { rows: [], rowCount: count };
      }
      if (sql.includes('DELETE FROM site_widget_placement')) {
        assert.deepEqual(values, ['text-analysis.', 100]);
        assert.match(sql, /starts_with\(widget_key, \$1\)/u);
        const count = Math.min(100, state.widgets); state.widgets -= count; return { rows: [], rowCount: count };
      }
      if (sql.includes('SELECT plugin_schema_cleanup')) {
        if (options.ownedStorageFailure) throw new Error('Plugin storage unavailable');
        const count = Math.min(Number(values[1]), state.ownedRecords); state.ownedRecords -= count;
        return { rows: [{ complete: count < Number(values[1]) }], rowCount: 1 };
      }
      if (sql.includes("SET state = 'retired'")) state.released = true;
      if (sql.includes('SET removed_at = NOW()')) state.removed = true;
      return { rows: [], rowCount: 1 };
    },
  } as unknown as PoolClient;
  const runTransaction: PluginTransactionRunner = async (_context, operation) => {
    const before = structuredClone(state);
    try { return await operation(client); }
    catch (error) { state = before; throw error; }
  };
  return { runTransaction, snapshot: () => structuredClone(state) };
}

test('removal records intent and one task atomically, blocks dependents and rejects non-admin actors', async () => {
  const db = database(); let stopped = 0;
  const service = new PluginApplicationRemovalService(db.runTransaction, async () => { stopped += 1; });
  assert.deepEqual(await service.request(context, 'text-analysis'), { plugin_key: 'text-analysis', status: 'removing', task_id: '7' });
  assert.deepEqual(await service.request(context, 'text-analysis'), { plugin_key: 'text-analysis', status: 'removing', task_id: '7' });
  assert.equal(db.snapshot().enqueues, 1); assert.equal(stopped, 2);
  await assert.rejects(() => service.request({ ...context, actor: { userId: '2' } }, 'text-analysis'), PluginApplicationForbiddenError);
  const dependent = database({ dependent: true });
  await assert.rejects(() => new PluginApplicationRemovalService(dependent.runTransaction, async () => undefined).request(context, 'text-analysis'), PluginApplicationConflictError);
  assert.equal(dependent.snapshot().requested, false);
});

test('full queue rolls back removal intent and leaves the installed release available', async () => {
  const db = database({ queueFull: true }); let stopped = false;
  const service = new PluginApplicationRemovalService(db.runTransaction, async () => { stopped = true; });
  await assert.rejects(() => service.request(context, 'text-analysis'), TaskQueueFullError);
  assert.equal(db.snapshot().requested, false); assert.equal(db.snapshot().taskId, null); assert.equal(stopped, false);
});

test('bounded cleanup resumes, preserves release evidence, and repeated task delivery does no extra work', async () => {
  const db = database();
  const service = new PluginApplicationRemovalService(db.runTransaction, async () => undefined);
  await service.request(context, 'text-analysis');
  await service.task().handle(task, new AbortController().signal);
  const complete = db.snapshot();
  assert.equal(complete.settings, 0); assert.equal(complete.activations, 0); assert.equal(complete.pending, 0); assert.equal(complete.released, true); assert.equal(complete.removed, true);
  assert.equal(complete.ownedRecords, 0); assert.equal(complete.retainedRecords, 5);
  assert.equal(complete.widgets, 0);
  assert.equal(complete.connectionPending, 0);
  assert.equal(complete.foreignPending, 5);
  await service.task().handle(task, new AbortController().signal);
  assert.deepEqual(db.snapshot(), complete);
  assert.equal((await service.request(context, 'text-analysis')).status, 'removed');
});

test('owned storage failure rolls back a cleanup batch and resumes without deleting retained data', async () => {
  const options = { ownedStorageFailure: true };
  const db = database(options);
  const service = new PluginApplicationRemovalService(db.runTransaction, async () => undefined);
  await service.request(context, 'text-analysis');
  const before = db.snapshot();
  await assert.rejects(() => service.task().handle(task, new AbortController().signal), /Plugin storage unavailable/u);
  assert.deepEqual(db.snapshot(), before);
  options.ownedStorageFailure = false;
  await service.task().handle(task, new AbortController().signal);
  assert.equal(db.snapshot().ownedRecords, 0);
  assert.equal(db.snapshot().retainedRecords, before.retainedRecords);
  assert.equal(db.snapshot().removed, true);
});

test('dependency/storage failure and cancellation retain resumable intent without marking cleanup complete', async () => {
  const options = { cleanupFailure: true };
  const db = database(options);
  const service = new PluginApplicationRemovalService(db.runTransaction, async () => undefined);
  await service.request(context, 'text-analysis');
  await assert.rejects(() => service.task().handle(task, new AbortController().signal), /storage unavailable/u);
  assert.equal(db.snapshot().removed, false); assert.equal(db.snapshot().settings, 125);
  const cancelled = new AbortController(); cancelled.abort(new Error('cancelled'));
  await assert.rejects(() => service.task().handle(task, cancelled.signal), /cancelled/u);
  options.cleanupFailure = false;
  await service.task().handle(task, new AbortController().signal);
  assert.equal(db.snapshot().removed, true);
});
