import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { parsePluginManifest } from '@platform/extensions';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import { closeDatabasePool, withTransaction } from '../../database/pool.ts';
import { applicationManifest } from './application-test-fixture.mts';
import { PluginApplicationTaskService } from './application-tasks.ts';
import { CompiledPluginRegistry } from './registry.ts';
import type { IsolatedPluginProcess } from './supervisor.ts';
import type { PluginTransactionRunner } from './types.ts';

test('Plugin scheduling skips ineligible Sites, preserves inherited activation and advances bounded visits after reboot', {
  skip: !process.env.DATABASE_URL || !process.env.MIGRATION_DATABASE_URL || process.env.PLATFORM_PLUGIN_SCHEDULE_TEST_DISPOSABLE !== '1',
  timeout: 120_000,
}, async () => {
  const fixture = await openPostgreSQLTestDatabase();
  const previousURL = process.env.DATABASE_URL;
  process.env.DATABASE_URL = fixture.runtimeConnectionString;
  const owner = fixture.owner;
  const suffix = randomUUID().replaceAll('-', '');
  const firstTask = applicationManifest.runtime!.tasks[0]!;
  const manifest = parsePluginManifest({ ...applicationManifest, allowedScopes: ['network', 'site'],
    runtime: { ...applicationManifest.runtime!, tasks: [firstTask, { ...firstTask, key: 'text-analysis.second' }] } });
  let invoked = 0;
  const processStub = { registration: { protocolVersion: 2, key: manifest.key, version: manifest.version,
    notificationDrivers: [], managedConnections: [], contractDescriptors: [], application: manifest.application, runtime: manifest.runtime },
    ping: async () => {}, stop: async () => {}, invoke: async () => { invoked++; throw new Error('Scheduling must not invoke Plugin code.'); } } as IsolatedPluginProcess;
  const catalog = new CompiledPluginRegistry([], [{ manifest, process: processStub }]);
  async function owning<T>(operation: (client: typeof owner) => Promise<T>): Promise<T> {
    await owner.query('BEGIN');
    try {
      await owner.query("SELECT set_config('app.is_platform_admin','true',true),set_config('app.task_worker','true',true)");
      const result = await operation(owner); await owner.query('COMMIT'); return result;
    } catch (error) { await owner.query('ROLLBACK'); throw error; }
  }
  try {
    const setup = await owning(async client => {
      const user = (await client.query("INSERT INTO users(email,display_name) VALUES($1,'Scheduler fixture') RETURNING id::TEXT", [`scheduler-${suffix}@example.invalid`])).rows[0]!.id as string;
      const parent = (await client.query("INSERT INTO networks(name) VALUES('Scheduler parent') RETURNING id::TEXT")).rows[0]!.id as string;
      const bootstrap = (await client.query("INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,'Bootstrap',$2,true,'public') RETURNING id::TEXT", [parent, `https://scheduler-parent-${suffix}.example.invalid`])).rows[0]!.id as string;
      const network = (await client.query("INSERT INTO networks(name,parent_network_id) VALUES('Scheduler child',$1) RETURNING id::TEXT", [parent])).rows[0]!.id as string;
      const sites: string[] = [];
      for (let index = 0; index < 18; index++) sites.push((await client.query(
        "INSERT INTO sites(network_id,name,url,is_primary,status) VALUES($1,$2,$3,$4,$5) RETURNING id::TEXT",
        [network, `Scheduler ${index}`, `https://scheduler-${suffix}-${index}.example.invalid`, index === 0, index === 17 ? 'private' : 'public'])).rows[0]!.id as string);
      await client.query('INSERT INTO plugin_installations(plugin_key,marketplace_slug) VALUES($1,$1)', [manifest.key]);
      await client.query(`INSERT INTO plugin_installation_releases(plugin_key,marketplace_release_id,version,artifact_object_key,artifact_sha256,manifest,state,installed_by_user_id,activated_at)
        VALUES($1,'1',$2,$3,$4,$5::JSONB,'active',$6,NOW())`, [manifest.key, manifest.version, `aa/${'a'.repeat(62)}`, 'a'.repeat(64), JSON.stringify(manifest), user]);
      await client.query("INSERT INTO plugins(network_id,plugin_key,status) VALUES($1,$2,'enabled')", [parent, manifest.key]);
      await client.query("INSERT INTO plugins(network_id,site_id,plugin_key,status) VALUES($1,$2,$3,'disabled')", [parent, bootstrap, manifest.key]);
      for (const site of sites.slice(0, 17)) await client.query("INSERT INTO plugins(network_id,site_id,plugin_key,status) VALUES($1,$2,$3,'disabled')", [network, site, manifest.key]);
      return { parent, network, sites, bootstrap };
    });
    let deleteOnVisit: string | undefined = setup.sites[1];
    let failEnqueue = false;
    let enqueueCount = 0;
    const transaction: PluginTransactionRunner = async (context, operation) => {
      if (context.siteId === deleteOnVisit) {
        const id = deleteOnVisit; deleteOnVisit = undefined;
        await owning(client => client.query('DELETE FROM sites WHERE id=$1 AND network_id=$2', [id, setup.network]));
      }
      return withTransaction(context, client => operation(new Proxy(client, { get(target, key) {
        if (key !== 'query') { const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value; }
        return async (...args: unknown[]) => {
          const result = await Reflect.apply(target.query, target, args);
          if (failEnqueue && String(args[0]).includes('INSERT INTO background_tasks') && ++enqueueCount === 2) throw Object.assign(new Error('Injected storage-full after the second real queue write'), { code: '53100' });
          return result;
        };
      } }) as PoolClient));
    };
    const service = () => new PluginApplicationTaskService(() => catalog, {}, transaction);
    const jobs = () => owning(async client => (await client.query("SELECT site_id::TEXT,task_type,payload,plugin_origin FROM background_tasks WHERE task_type='plugins.dispatch' ORDER BY id")).rows);
    const cursors = () => owning(async client => (await client.query('SELECT site_id::TEXT,task_index,plugin_version,plugin_generation::TEXT,updated_at FROM plugin_task_schedule_cursors WHERE owner_key=$1 ORDER BY site_id', [manifest.key])).rows);
    assert.equal(await service().scheduleDue(60_000), 0);
    const skipped = await cursors(); assert.equal(skipped.length, 15);
    for (const cursor of skipped) assert.deepEqual([cursor.task_index, cursor.plugin_version, cursor.plugin_generation], [0, null, null]);
    assert.equal(skipped.some(cursor => cursor.site_id === setup.sites[1]), false, 'A deleted Site must not leave an invalid cursor.');
    assert.equal(await service().scheduleDue(60_000), 2, 'A reboot must reach the eligible Site beyond the inactive page.');
    assert.equal(await service().scheduleDue(60_001), 0);
    assert.deepEqual((await jobs()).map(job => [job.site_id, job.plugin_origin]), [[setup.sites[17], 'scheduled'], [setup.sites[17], 'scheduled']]);
    await owning(client => client.query("UPDATE plugins SET status='enabled' WHERE network_id=$1 AND site_id=$2 AND plugin_key=$3", [setup.network, setup.sites[0], manifest.key]));
    for (let pulse = 0; pulse < 3; pulse++) await service().scheduleDue(120_000);
    assert.equal((await jobs()).filter(job => job.site_id === setup.sites[0]).length, 2, 'Explicit Site reactivation restarts at task zero.');
    const beforeParentDisabled = await jobs();
    await owning(client => client.query("UPDATE plugins SET status='disabled' WHERE network_id=$1 AND site_id IS NULL AND plugin_key=$2", [setup.parent, manifest.key]));
    for (let pulse = 0; pulse < 3; pulse++) await service().scheduleDue(180_000);
    const afterParentDisabled = await jobs();
    assert.deepEqual(afterParentDisabled.filter(job => job.site_id === setup.sites[17]), beforeParentDisabled.filter(job => job.site_id === setup.sites[17]), 'The private Site without an override must inherit the disabled parent Network.');
    assert.equal(afterParentDisabled.filter(job => job.site_id === setup.sites[0]).length, 4, 'An explicit enabled Site overrides the disabled parent Network.');
    await owning(client => client.query("UPDATE plugins SET status='disabled' WHERE network_id=$1 AND site_id=$2 AND plugin_key=$3", [setup.network, setup.sites[0], manifest.key]));
    const beforeDisabled = await jobs();
    for (let pulse = 0; pulse < 3; pulse++) assert.equal(await service().scheduleDue(240_000), 0);
    assert.deepEqual(await jobs(), beforeDisabled, 'Inherited and explicit disabled Sites must enqueue no new work.');
    await owning(client => client.query("UPDATE plugins SET status='enabled' WHERE network_id=$1 AND site_id IS NULL AND plugin_key=$2", [setup.parent, manifest.key]));
    await owning(client => client.query("UPDATE plugins SET status='enabled' WHERE network_id=$1 AND site_id=$2 AND plugin_key=$3", [setup.network, setup.sites[0], manifest.key]));
    await owning(client => client.query("UPDATE plugin_task_schedule_cursors SET updated_at='-infinity' WHERE owner_key=$1 AND site_id=$2", [manifest.key, setup.sites[0]]));
    const beforeFailure = await jobs();
    const cursorBefore = (await cursors()).find(cursor => cursor.site_id === setup.sites[0]);
    failEnqueue = true;
    await assert.rejects(service().scheduleDue(300_000), error => error instanceof Error && 'code' in error && error.code === '53100');
    assert.deepEqual(await jobs(), beforeFailure, 'Both real queue writes must roll back on the second storage failure.');
    assert.deepEqual((await cursors()).find(cursor => cursor.site_id === setup.sites[0]), cursorBefore, 'Storage failures must not replace valid retry progress with a skip.');
    failEnqueue = false;
    assert.equal(await service().scheduleDue(300_000) >= 2, true);
    const afterRetry = await jobs();
    assert.equal(afterRetry.filter(job => job.site_id === setup.sites[0]).length, 6);
    const cancelled = new AbortController(); cancelled.abort(new Error('Cancelled'));
    await assert.rejects(service().scheduleDue(360_000, cancelled.signal), /Cancelled/u);
    assert.deepEqual(await jobs(), afterRetry);
    assert.equal(invoked, 0, 'This acceptance must never invoke Plugin code or external services.');
  } finally {
    try { await closeDatabasePool(); }
    finally {
      if (previousURL === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previousURL;
      await fixture.close();
    }
  }
});
