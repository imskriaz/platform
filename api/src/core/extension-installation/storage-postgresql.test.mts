import assert from 'node:assert/strict';
import test from 'node:test';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Client } from 'pg';
import { ExtensionStorageCoordinator, ExtensionStorageCapacityError } from './storage.ts';

test('restricted PostgreSQL aggregate reservations survive concurrent coordinators until physical settlement', {
  skip: process.env.DATABASE_URL ? false : 'DATABASE_URL is required for storage admission acceptance.', timeout: 30_000,
}, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'platform-extension-storage-pg-'));
  const environment = { ...process.env, ASSET_STORAGE_ROOT: path.join(root, 'assets'), EXTENSION_STORAGE_ROOT: path.join(root, 'extensions'),
    MARKETPLACE_STORAGE_ROOT: path.join(root, 'publisher'), EXTENSION_STORAGE_MAX_BYTES: String(1024 ** 2), EXTENSION_STORAGE_LOCK_TIMEOUT_MS: '100' };
  const first = new ExtensionStorageCoordinator(environment); const second = new ExtensionStorageCoordinator(environment);
  let finish!: () => void; let pending: Promise<void> | undefined;
  try {
    await first.recover();
    const ordinary = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
    try {
      await ordinary.connect(); await ordinary.query('BEGIN'); await ordinary.query('SET LOCAL ROLE app_runtime');
      await ordinary.query("SELECT set_config('app.is_platform_admin','false',TRUE)");
      assert.equal((await ordinary.query('SELECT id FROM extension_storage_reservation')).rows.length, 0);
      await assert.rejects(ordinary.query("INSERT INTO extension_storage_reservation(id,storage_identity,reserved_bytes,reserved_entries) VALUES ('00000000-0000-4000-8000-000000000000',$1,1,1)", ['a'.repeat(64)]),
        (error: unknown) => (error as { code?: string }).code === '42501');
    } finally { await ordinary.query('ROLLBACK').catch(() => undefined); await ordinary.end(); }
    let started!: () => void; const ready = new Promise<void>((resolve) => { started = resolve; });
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    pending = first.withReservation(1024 ** 2, 1, async () => { started(); await gate; });
    await ready;
    await assert.rejects(second.withReservation(1, 1, async () => assert.fail('quota escaped concurrent owner')), ExtensionStorageCapacityError);
    await assert.rejects(second.recover(), (error: unknown) => (error as { code?: string }).code === '55P03');
    finish(); await pending; pending = undefined;
    await second.withReservation(3, 1, async () => { await fs.writeFile(path.join(environment.EXTENSION_STORAGE_ROOT, 'unknown.bin'), 'abc'); });
    const recovered = await second.recover(); assert.equal(recovered.bytes, 3); assert.equal(recovered.removed, 0);
    const runtimePath = path.join(environment.EXTENSION_STORAGE_ROOT, `installed/plugins/sample/1.0.0-${'a'.repeat(64)}`);
    await fs.mkdir(runtimePath, { recursive: true }); await fs.writeFile(path.join(runtimePath, 'server.mjs'), 'runtime');
    await first.retainRuntimeRelease(runtimePath);
    assert.equal((await second.recover()).removed, 0, 'another process cannot remove a runtime-owned release');
    await first.close();
    assert.equal((await second.recover()).removed, 1, 'settled runtime shutdown releases the cross-process pin');

    const orphan = path.join(environment.EXTENSION_STORAGE_ROOT, 'aa', 'a'.repeat(62));
    await fs.mkdir(path.dirname(orphan), { recursive: true }); await fs.writeFile(orphan, 'orphan');
    const remove = fs.rm;
    let deleting!: () => void; const deletionStarted = new Promise<void>((resolve) => { deleting = resolve; });
    let releaseDeletion!: () => void; const deletionGate = new Promise<void>((resolve) => { releaseDeletion = resolve; });
    fs.rm = (async (target, options) => { if (String(target) === orphan) { deleting(); await deletionGate; } return remove(target, options); }) as typeof fs.rm;
    const maintenance = second.recover();
    const writer = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
    try {
      await deletionStarted; await writer.connect(); await writer.query('BEGIN');
      await writer.query("SELECT set_config('app.is_platform_admin','true',TRUE)");
      await assert.rejects(writer.query('LOCK TABLE plugin_installation_releases IN ROW EXCLUSIVE MODE NOWAIT'),
        (error: unknown) => (error as { code?: string }).code === '55P03');
    } finally {
      await writer.query('ROLLBACK').catch(() => undefined); await writer.end();
      releaseDeletion(); await maintenance; fs.rm = remove;
    }

  } finally {
    finish?.(); await pending?.catch(() => undefined);
    await first.close(); await second.close();
    assert.ok(path.resolve(root).startsWith(`${path.resolve(os.tmpdir())}${path.sep}platform-extension-storage-pg-`));
    await fs.rm(root, { recursive: true, force: true });
  }
});
