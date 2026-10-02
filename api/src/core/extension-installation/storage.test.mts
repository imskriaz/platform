import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { Client } from 'pg';
import { ExtensionStorageCoordinator, ExtensionStorageCapacityError, ExtensionStorageUnavailableError, extensionStorageConfiguration } from './storage.ts';

async function fixture() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'platform-extension-storage-'));
  const environment = { DATABASE_URL: 'postgresql://fixture.invalid/platform', ASSET_STORAGE_ROOT: path.join(root, 'assets'),
    EXTENSION_STORAGE_ROOT: path.join(root, 'extensions'), MARKETPLACE_STORAGE_ROOT: path.join(root, 'publisher'),
    EXTENSION_STORAGE_MAX_BYTES: String(1024 ** 2), EXTENSION_STORAGE_MAX_ENTRIES: '512', EXTENSION_STORAGE_CLEANUP_ENTRIES: '1' };
  const reservations = new Map<string, { bytes: number; entries: number }>();
  let references: unknown[] = []; let fail: Error | undefined; let shared = 0; let ownershipFailures = 0;
  const clients: FakeClient[] = [];
  const runtimeLocks = new Map<string, Set<FakeClient>>();
  let runtimeGate: Promise<void> | undefined; let runtimeStarted: (() => void) | undefined; let runtimeQueries = 0;
  class FakeClient extends EventEmitter {
    pinned = false;
    async connect() {}
    async end() { if (this.pinned) shared -= 1; this.pinned = false; for (const owners of runtimeLocks.values()) owners.delete(this); }
    async query(sql: string, values: unknown[] = []) {
      if (fail) throw fail;
      if (sql.includes('pg_advisory_lock_shared')) {
        if (String(values[0]).startsWith('extension-storage-runtime:')) {
          runtimeQueries += 1; runtimeStarted?.(); await runtimeGate;
          const owners = runtimeLocks.get(String(values[0])) ?? new Set<FakeClient>(); owners.add(this); runtimeLocks.set(String(values[0]), owners);
        } else { this.pinned = true; shared += 1; }
      }
      if (sql.includes('pg_try_advisory_lock')) return { rows: [{ acquired: !runtimeLocks.get(String(values[0]))?.size }] };
      if (sql === 'SELECT pg_advisory_lock(hashtextextended($1, 0))' && String(values[0]).startsWith('extension-storage:') && shared) {
        throw new Error('lock timeout');
      }
      if (sql.includes('SUM(reserved_bytes)')) return { rows: [{ bytes: String([...reservations.values()].reduce((sum, row) => sum + row.bytes, 0)),
        entries: String([...reservations.values()].reduce((sum, row) => sum + row.entries, 0)) }] };
      if (sql.startsWith('INSERT INTO extension_storage_reservation')) reservations.set(String(values[0]), { bytes: Number(values[2]), entries: Number(values[3]) });
      if (sql.startsWith('DELETE FROM extension_storage_reservation')) {
        if (sql.includes('WHERE id=')) reservations.delete(String(values[0])); else reservations.clear();
      }
      if (sql.includes("SELECT 'plugins' AS family")) return { rows: references };
      return { rows: [] };
    }
  }
  const createClient = () => { const client = new FakeClient(); clients.push(client); return client as unknown as Client; };
  const coordinator = new ExtensionStorageCoordinator(environment, { createClient, ownershipLost: () => { ownershipFailures += 1; } });
  return { root, environment, coordinator, reservations, clients, createClient, holdRuntime: (gate: Promise<void>, started: () => void) => { runtimeGate = gate; runtimeStarted = started; }, runtimeQueries: () => runtimeQueries, ownershipFailures: () => ownershipFailures,
    references: (rows: unknown[]) => { references = rows; }, fail: (error?: Error) => { fail = error; },
    close: async () => { await coordinator.close();
      assert.ok(path.resolve(root).startsWith(`${path.resolve(os.tmpdir())}${path.sep}platform-extension-storage-`));
      await fs.rm(root, { recursive: true, force: true }); } };
}

test('aggregate storage configuration rejects malformed bounds and shares one typed default', () => {
  assert.equal(extensionStorageConfiguration({}).maximumBytes, 4 * 1024 ** 3);
  for (const value of ['', '0', '-1', '1.5', '1e9', ' 1048576', '1048576\n', '9007199254740993']) {
    assert.throws(() => extensionStorageConfiguration({ EXTENSION_STORAGE_MAX_BYTES: value }));
  }
  assert.throws(() => extensionStorageConfiguration({ EXTENSION_STORAGE_MAX_SESSIONS: '33' }));
});

test('physical occupancy plus unsettled reservations bound all writers, preserve charge on failure and recover after settled work', async () => {
  const item = await fixture();
  try {
    let finish!: () => void; const gate = new Promise<void>((resolve) => { finish = resolve; });
    let started!: () => void; const ready = new Promise<void>((resolve) => { started = resolve; });
    const pending = item.coordinator.withReservation(1024 ** 2, 1, async () => { started(); await gate; return 'settled'; });
    await ready; assert.equal(item.reservations.size, 1);
    await assert.rejects(item.coordinator.withReservation(1, 1, async () => assert.fail('over-capacity writer ran')), ExtensionStorageCapacityError);
    await assert.rejects(item.coordinator.recover(), /lock timeout/u);
    assert.equal(item.reservations.size, 1, 'blocked maintenance cannot release unsettled physical work');
    finish(); assert.equal(await pending, 'settled'); assert.equal(item.reservations.size, 0);
    await assert.rejects(item.coordinator.withReservation(5, 1, async () => { throw Object.assign(new Error('storage full'), { code: 'ENOSPC' }); }), /storage full/u);
    assert.equal(item.reservations.size, 0);
    await fs.writeFile(path.join(item.environment.EXTENSION_STORAGE_ROOT, 'unknown.bin'), Buffer.alloc(1024 ** 2));
    await assert.rejects(item.coordinator.withReservation(1, 1, async () => undefined), ExtensionStorageCapacityError);
    assert.equal((await item.coordinator.recover()).removed, 0, 'unknown files count toward quota and are preserved');
  } finally { await item.close(); }
});

test('recovery preserves shared durable rollback references and runtime pins, removes only bounded proven orphans and reconciles reboot reservations', async () => {
  const item = await fixture();
  const hash = 'a'.repeat(64); const object = `aa/${'a'.repeat(62)}`;
  const release = `installed/plugins/sample/1.0.0-${hash}`;
  try {
    await item.coordinator.withPin(async () => undefined);
    await fs.mkdir(path.join(item.environment.EXTENSION_STORAGE_ROOT, 'aa'), { recursive: true });
    await fs.writeFile(path.join(item.environment.EXTENSION_STORAGE_ROOT, object), 'shared archive');
    await fs.mkdir(path.join(item.environment.EXTENSION_STORAGE_ROOT, release), { recursive: true });
    await fs.writeFile(path.join(item.environment.EXTENSION_STORAGE_ROOT, release, 'server.mjs'), 'rollback bytes');
    item.references([{ family: 'plugins', key: 'sample', version: '1.0.0', artifact_object_key: object, artifact_sha256: hash },
      { family: 'themes', key: 'other', version: '1.0.0', artifact_object_key: object, artifact_sha256: hash }]);
    item.reservations.set('reboot', { bytes: 999, entries: 9 });
    assert.equal((await item.coordinator.recover()).removed, 0);
    assert.equal(item.reservations.size, 0);
    assert.equal(await fs.readFile(path.join(item.environment.EXTENSION_STORAGE_ROOT, object), 'utf8'), 'shared archive');
    await item.coordinator.retainRuntimeRelease(path.join(item.environment.EXTENSION_STORAGE_ROOT, release));
    item.references([]);
    assert.equal((await item.coordinator.recover()).removed, 1, 'unreferenced archive can be removed while runtime path stays pinned');
    assert.equal(await fs.readFile(path.join(item.environment.EXTENSION_STORAGE_ROOT, release, 'server.mjs'), 'utf8'), 'rollback bytes');
    const temporary = `installed/plugins/sample/.install-00000000-0000-4000-8000-000000000000`;
    await fs.mkdir(path.join(item.environment.EXTENSION_STORAGE_ROOT, temporary));
    await fs.writeFile(path.join(item.environment.EXTENSION_STORAGE_ROOT, temporary, 'partial'), 'unfinished extraction');
    assert.equal((await item.coordinator.recover()).removed, 1, 'abandoned extraction is recovered through exclusive ownership, not age');
    await assert.rejects(item.coordinator.retainRuntimeRelease(path.join(item.root, 'outside')), /ENOENT/u);
  } finally { await item.close(); }
});

test('database outage prevents destructive recovery and releases session admission for a fresh retry', async () => {
  const item = await fixture();
  try {
    item.fail(new Error('database offline'));
    await assert.rejects(item.coordinator.recover(), /database offline/u);
    assert.equal(item.reservations.size, 0);
    item.fail(); assert.equal((await item.coordinator.recover()).removed, 0);
    await item.coordinator.withReservation(1, 1, async (assertActive) => {
      item.clients.at(-1)!.emit('error', new Error('connection lost'));
      assert.throws(assertActive, ExtensionStorageUnavailableError);
    }).catch((error) => assert.ok(error instanceof ExtensionStorageUnavailableError));
    assert.equal(item.ownershipFailures(), 1);
  } finally { await item.close(); }
});

test('unsafe filesystem aliases fail inventory closed without removing outside data', async () => {
  const item = await fixture();
  const alias = path.join(item.environment.EXTENSION_STORAGE_ROOT, 'alias');
  try {
    await item.coordinator.withPin(async () => undefined);
    const outside = path.join(item.root, 'outside');
    await fs.mkdir(outside);
    await fs.writeFile(path.join(outside, 'retained'), 'outside authority');
    await fs.symlink(outside, alias, 'junction');
    await assert.rejects(item.coordinator.recover(), /unsafe entry/u);
    await assert.rejects(item.coordinator.withReservation(1, 1, async () => assert.fail('unsafe inventory admitted')), /unsafe entry/u);
    assert.equal(await fs.readFile(path.join(outside, 'retained'), 'utf8'), 'outside authority');
  } finally {
    await fs.rm(alias, { force: true });
    await item.close();
  }
});

test('session admission and shutdown retain unsettled physical work through timeout rather than recycling capacity', async () => {
  const item = await fixture();
  let replaced!: () => void; const replacement = new Promise<void>((resolve) => { replaced = resolve; });
  const coordinator = new ExtensionStorageCoordinator({ ...item.environment, EXTENSION_STORAGE_MAX_SESSIONS: '1',
    EXTENSION_STORAGE_OPERATION_TIMEOUT_MS: '50', EXTENSION_STORAGE_SETTLEMENT_GRACE_MS: '50' }, {
    createClient: item.createClient, ownershipLost: replaced,
  });
  let finish!: () => void; let started!: () => void;
  const ready = new Promise<void>((resolve) => { started = resolve; });
  const gate = new Promise<void>((resolve) => { finish = resolve; });
  const pending = coordinator.withReservation(1, 1, async () => { started(); await gate; });
  let closing: Promise<void> | undefined;
  let closed = false;
  try {
    await ready;
    await assert.rejects(coordinator.withPin(async () => undefined), ExtensionStorageUnavailableError);
    await replacement;
    closing = coordinator.close().then(() => { closed = true; });
    await Promise.resolve();
    assert.equal(closed, false, 'shutdown waits for the owning operation');
    await assert.rejects(coordinator.withPin(async () => undefined), ExtensionStorageUnavailableError);
    assert.equal(item.reservations.size, 1);
  } finally {
    finish(); await assert.rejects(pending, ExtensionStorageUnavailableError); await closing; await coordinator.close(); await item.close();
  }
});


test('runtime lifetime pins protect release paths from recovery in another coordinator until shutdown', async () => {
  const item = await fixture();
  const other = new ExtensionStorageCoordinator(item.environment, { createClient: item.createClient });
  const relative = `installed/plugins/sample/1.0.0-${'a'.repeat(64)}`;
  try {
    await item.coordinator.withPin(async () => undefined);
    const target = path.join(item.environment.EXTENSION_STORAGE_ROOT, relative);
    await fs.mkdir(target, { recursive: true }); await fs.writeFile(path.join(target, 'server.mjs'), 'runtime bytes');
    await item.coordinator.retainRuntimeRelease(target);
    assert.equal((await other.recover()).removed, 0);
    assert.equal(await fs.readFile(path.join(target, 'server.mjs'), 'utf8'), 'runtime bytes');
    await item.coordinator.close();
    assert.equal((await other.recover()).removed, 1);
    await assert.rejects(fs.lstat(target), /ENOENT/u);
  } finally { await other.close(); await item.close(); }
});

test('bounded recovery reclaims canonical crash remnants above entry quota without deleting unknown files', async () => {
  const item = await fixture();
  try {
    await item.coordinator.withPin(async () => undefined);
    const target = path.join(item.environment.EXTENSION_STORAGE_ROOT, 'installed/plugins/sample/.install-00000000-0000-4000-8000-000000000000');
    await fs.mkdir(target, { recursive: true });
    await Promise.all(Array.from({ length: 513 }, (_, index) => fs.writeFile(path.join(target, String(index)), 'x')));
    await assert.rejects(item.coordinator.withReservation(1, 1, async () => assert.fail('overquota writer ran')), ExtensionStorageCapacityError);
    assert.equal((await item.coordinator.recover()).removed, 1);
  } finally { await item.close(); }
});


test('concurrent duplicate runtime pin acquisition holds one session lock and shutdown awaits actual pin settlement', async () => {
  const item = await fixture();
  let finish!: () => void; const gate = new Promise<void>((resolve) => { finish = resolve; });
  let started!: () => void; const ready = new Promise<void>((resolve) => { started = resolve; });
  let first: Promise<void> | undefined; let duplicate: Promise<void> | undefined; let closing: Promise<void> | undefined;
  try {
    await item.coordinator.withPin(async () => undefined);
    const target = path.join(item.environment.EXTENSION_STORAGE_ROOT, `installed/plugins/sample/1.0.0-${'a'.repeat(64)}`);
    await fs.mkdir(target, { recursive: true });
    item.holdRuntime(gate, started);
    first = item.coordinator.retainRuntimeRelease(target);
    await ready;
    let admitted!: () => void; const admission = new Promise<void>((resolve) => { admitted = resolve; });
    duplicate = item.coordinator.withPin(async () => { admitted(); await item.coordinator.retainRuntimeRelease(target); });
    await admission;
    let closed = false;
    // The second owning scope is admitted synchronously before close freezes admission.
    closing = item.coordinator.close().then(() => { closed = true; });
    await Promise.resolve(); assert.equal(closed, false);
    finish(); await first; await duplicate; await closing;
    assert.equal(item.runtimeQueries(), 1);
    await assert.rejects(item.coordinator.retainRuntimeRelease(target), ExtensionStorageUnavailableError);
  } finally { finish(); await first?.catch(() => undefined); await duplicate?.catch(() => undefined); await closing; await item.close(); }
});
