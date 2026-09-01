import assert from 'node:assert/strict';
import test from 'node:test';
import type { AdminRequestContext } from '../admin-control/types.ts';
import { ScopedLifecycleAdmin, type LifecycleDefinition, type LifecycleRepository } from './admin.ts';
import type { LifecycleRow } from './resolve.ts';

const definition: LifecycleDefinition = {
  key: 'network-plugin',
  name: 'Network Plugin',
  summary: 'Available only at Network scope.',
  author: 'Platform Test Team',
  version: '1.0.0',
  hostApi: 1,
  allowedScopes: ['network'],
  dependencies: [],
};

const repository: LifecycleRepository = {
  list: async () => [],
  replaceStates: async () => undefined,
};

const context = {
  actor: { userId: '7', networkId: '2', siteAdmin: true },
  tenant: { network_id: '2', site_id: '9' },
} as AdminRequestContext;

test('lifecycle list hides extensions unavailable at a child scope', async () => {
  const service = new ScopedLifecycleAdmin([definition], repository, 'Plugin');
  const result = await service.list(context, { scopeType: 'site', networkId: '2', siteId: '9' }, {});
  assert.equal(result.items.length, 0);
});

test('parent availability controls child visibility', async () => {
  const rows: LifecycleRow[] = [
    { key: 'global-plugin', networkId: null, siteId: null, status: 'disabled' as const },
    { key: 'global-plugin', networkId: '2', siteId: null, status: 'enabled' as const },
  ];
  const global: LifecycleDefinition = { ...definition, key: 'global-plugin', allowedScopes: ['platform', 'network', 'site'] };
  const scopedRepository: LifecycleRepository = { list: async () => rows, replaceStates: async () => undefined };
  const service = new ScopedLifecycleAdmin([global], scopedRepository, 'Plugin');
  const adminContext = { ...context, actor: { ...context.actor, platformAdmin: true } } as AdminRequestContext;
  assert.equal((await service.list(adminContext, { scopeType: 'network', networkId: '2' }, {})).items.length, 0);
  rows[0] = { ...rows[0]!, status: 'enabled' };
  assert.equal((await service.list(adminContext, { scopeType: 'network', networkId: '2' }, {})).items.length, 1);
  rows[0] = { ...rows[0]!, status: 'enabled' };
  rows[1] = { ...rows[1]!, status: 'disabled' };
  assert.equal((await service.list(adminContext, { scopeType: 'site', networkId: '2', siteId: '9' }, {})).items.length, 0);
});

test('availability-only scopes use exact state filters for site-only Themes', async () => {
  const themeDefinition: LifecycleDefinition = { ...definition, key: 'theme', name: 'Theme', allowedScopes: ['platform', 'network', 'site'] };
  const repository: LifecycleRepository = {
    async list() { return [{ key: 'theme', networkId: null, siteId: null, status: 'enabled' }, { key: 'theme', networkId: '2', siteId: null, status: 'enabled' }]; },
    async replaceStates() {},
  };
  const adminContext = { ...context, actor: { ...context.actor, platformAdmin: true } } as AdminRequestContext;
  const service = new ScopedLifecycleAdmin([themeDefinition], repository, 'Theme', true, 'site-only');
  const page = await service.list(adminContext, { scopeType: 'network', networkId: '2' }, { state: 'enabled' });
  assert.equal(page.items.length, 1);
});

test('exclusive child Theme activation requires an available parent without activating it separately', async () => {
  const parent: LifecycleDefinition = { ...definition, key: 'parent-theme', name: 'Parent Theme', allowedScopes: ['site'] };
  const child: LifecycleDefinition = {
    ...definition,
    key: 'child-theme',
    name: 'Child Theme',
    allowedScopes: ['site'],
    dependencies: [{ key: parent.key, version: parent.version }],
  };
  let rows: LifecycleRow[] = [];
  let written: readonly { key: string; desiredState: string }[] = [];
  const mutableRepository: LifecycleRepository = {
    list: async () => rows,
    replaceStates: async (_scope, changes) => {
      written = changes;
      rows = changes.map((change) => ({
        key: change.key,
        networkId: change.scope.networkId ?? null,
        siteId: change.scope.siteId ?? null,
        status: change.desiredState === 'inherit' ? 'disabled' : change.desiredState,
      }));
    },
  };
  const service = new ScopedLifecycleAdmin([parent, child], mutableRepository, 'Theme', true, 'site-only', 'available');
  const selectedScope = { scopeType: 'site' as const, networkId: '2', siteId: '9' };
  const before = await service.get(context, selectedScope, child.key);
  const result = await service.updateState(context, selectedScope, child.key, {
    desired_state: 'enabled',
    revision: before.revision,
    scope: { scope_type: 'site' },
  });
  assert.deepEqual(written.map(({ key, desiredState }) => ({ key, desiredState })), [{ key: child.key, desiredState: 'enabled' }]);
  assert.equal(result.effectiveState, 'enabled');
  assert.equal(result.blockers.length, 0);
});
