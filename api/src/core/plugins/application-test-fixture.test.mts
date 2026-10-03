import assert from 'node:assert/strict';
import test from 'node:test';
import { PostgreSQLPluginActivationRepository } from './activation.ts';
import { applicationDatabase, applicationManifest } from './application-test-fixture.mts';

test('activation CTE returns lifecycle rows rather than its nested ancestor projection', async () => {
  const db = applicationDatabase();
  const repository = new PostgreSQLPluginActivationRepository([applicationManifest], db.runTransaction);
  const scope = { scopeType: 'site' as const, networkId: '1', siteId: '2' };
  assert.equal(await repository.enabled(scope, applicationManifest), true);
  assert.deepEqual(await repository.enabledKeys(scope), ['text-analysis']);
  db.options.enabled = false;
  assert.equal(await repository.enabled(scope, applicationManifest), false);
  assert.deepEqual(await repository.enabledKeys(scope), []);
  db.options.enabled = true;
  assert.equal(await db.runTransaction({}, (client) => repository.enabled(scope, applicationManifest, client)), true);
  db.options.siteIds = ['2', '3'];
  assert.equal(await repository.enabled({ ...scope, siteId: '3' }, applicationManifest), true);
  assert.equal(await repository.enabled({ ...scope, siteId: '4' }, applicationManifest), false);
  assert.equal(await repository.enabled({ ...scope, networkId: '9' }, applicationManifest), false);
});

test('fixture checks trusted lifetime before work and before settlement, restoring writes on failure', async () => {
  const db = applicationDatabase(); let operations = 0;
  const aborted = new AbortController(); aborted.abort(new Error('cancelled before work'));
  await assert.rejects(db.runTransaction({ signal: aborted.signal }, async () => { operations += 1; }), /cancelled before work/u);
  assert.equal(operations, 0);
  for (const failure of ['signal', 'guard', 'storage'] as const) {
    const controller = new AbortController(); let active = true;
    await assert.rejects(db.runTransaction({ signal: controller.signal, assertActive: () => {
      if (!active) throw new Error('retired during settlement');
    } }, async (client) => {
      await client.query('INSERT INTO background_tasks', ['plugins.dispatch', 'server', '{}', '1', '2', 5, 3, null, failure]);
      if (failure === 'signal') controller.abort(new Error('cancelled during settlement'));
      if (failure === 'guard') active = false;
      if (failure === 'storage') throw new Error('storage unavailable');
    }), /cancelled during settlement|retired during settlement|storage unavailable/u);
    assert.deepEqual(db.jobs(), []);
  }
  await db.runTransaction({}, async (client) => {
    await client.query('INSERT INTO background_tasks', ['plugins.dispatch', 'server', '{}', '1', '2', 5, 3, null, 'fresh']);
  });
  assert.equal(db.jobs().length, 1);
});
