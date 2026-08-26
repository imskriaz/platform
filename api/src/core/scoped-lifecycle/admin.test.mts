import assert from 'node:assert/strict';
import test from 'node:test';
import type { AdminRequestContext } from '../admin-control/types.ts';
import { ScopedLifecycleAdmin, type LifecycleDefinition, type LifecycleRepository } from './admin.ts';

const definition: LifecycleDefinition = {
  key: 'network-plugin',
  name: 'Network Plugin',
  summary: 'Available only at Network scope.',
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

test('lifecycle list exposes an unsupported scope before interaction', async () => {
  const service = new ScopedLifecycleAdmin([definition], repository, 'Plugin');
  const result = await service.list(context, { scopeType: 'site', networkId: '2', siteId: '9' }, {});
  assert.equal(result.items[0]?.blockers[0]?.code, 'scope_not_supported');
});
