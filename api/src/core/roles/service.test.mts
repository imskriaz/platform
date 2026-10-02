import assert from 'node:assert/strict';
import test from 'node:test';
import { ForbiddenRoleScopeError, InvalidRoleAuthorizationInputError } from './errors.ts';
import { RoleCapabilityRegistry } from './registry.ts';
import { RoleAuthorizationService } from './service.ts';
import type {
  RoleKey,
  RolePolicyReadRequest,
  RolePolicyReader,
  RolePolicyStore,
  StoredRoleDefinition,
  StoredRoleOverride,
} from './types.ts';

class MemoryRolePolicyStore implements RolePolicyStore, RolePolicyReader {
  assigned?: RoleKey;
  definitionRows: StoredRoleDefinition[] = [
    { scope: { scopeType: 'platform' }, roleKey: 'user', state: 'defined', baseRoleKey: 'guest', default: true },
    { scope: { scopeType: 'platform' }, roleKey: 'guest', state: 'defined', default: false },
  ];
  overrideRows: StoredRoleOverride[] = [];
  requests: RolePolicyReadRequest[] = [];

  async read<T>(request: RolePolicyReadRequest, operation: (reader: RolePolicyReader) => Promise<T>): Promise<T> {
    this.requests.push(request);
    return operation(this);
  }

  async assignedRole(): Promise<RoleKey | undefined> {
    return this.assigned;
  }

  async definitions(): Promise<readonly StoredRoleDefinition[]> {
    return this.definitionRows;
  }

  async overrides(roleKeys: readonly RoleKey[]): Promise<readonly StoredRoleOverride[]> {
    return this.overrideRows.filter((row) => roleKeys.includes(row.roleKey));
  }
}

function testService(store = new MemoryRolePolicyStore()): [RoleAuthorizationService, MemoryRolePolicyStore] {
  return [new RoleAuthorizationService(new RoleCapabilityRegistry(), store), store];
}

test('Plugin roles receive no guest/user/admin default grants and resolve only explicit current owner policy', async () => {
  const [service, store] = testService();
  const scope = { scopeType: 'site' as const, networkId: '2', siteId: '3' };
  const actor = { userId: '42', networkId: '2' };
  store.assigned = 'sample.reviewer';
  store.definitionRows.push({ scope, roleKey: 'sample.reviewer', state: 'defined', default: false, pluginOwner: 'sample' });
  assert.equal(await service.allowed(actor, scope, 'core.posts', 'read_own'), false);
  assert.deepEqual(await service.audienceRoleKeys(actor, scope), ['sample.reviewer']);
  store.overrideRows.push({ scope, roleKey: 'sample.reviewer', capabilityKey: 'core.posts', action: 'read_own', effect: true });
  assert.equal(await service.allowed(actor, scope, 'core.posts', 'read_own'), true);
  store.definitionRows = store.definitionRows.filter((role) => !role.pluginOwner);
  assert.equal(await service.allowed(actor, scope, 'core.posts', 'read_own'), false);
  assert.deepEqual(await service.audienceRoleKeys(actor, scope), []);
});

test('uses assigned and default policy with Platform, Network, and Site overrides', async () => {
  const [service, store] = testService();
  const actor = { userId: '42', networkId: '2' };

  assert.equal(await service.allowed(actor, { scopeType: 'network', networkId: '2' }, 'core.directory', 'view'), true);

  store.overrideRows = [
    { scope: { scopeType: 'platform' }, roleKey: 'user', capabilityKey: 'core.directory', action: 'view', effect: false },
    { scope: { scopeType: 'network', networkId: '2' }, roleKey: 'user', capabilityKey: 'core.directory', action: 'view', effect: true },
    { scope: { scopeType: 'site', networkId: '2', siteId: '3' }, roleKey: 'user', capabilityKey: 'core.directory', action: 'view', effect: false },
  ];
  assert.equal(await service.allowed(actor, { scopeType: 'network', networkId: '2' }, 'core.directory', 'view'), true);
  assert.equal(await service.allowed(actor, { scopeType: 'site', networkId: '2', siteId: '3' }, 'core.directory', 'view'), false);
});

test('custom roles inherit only their stored base-role lineage', async () => {
  const [service, store] = testService();
  store.assigned = 'custom.visitor';
  store.definitionRows.push({
    scope: { scopeType: 'platform' },
    roleKey: 'custom.visitor',
    state: 'defined',
    baseRoleKey: 'guest',
    default: false,
  });

  assert.equal(
    await service.allowed(
      { userId: '42', networkId: '2' },
      { scopeType: 'network', networkId: '2' },
      'core.directory',
      'view',
    ),
    false,
  );

  store.overrideRows.push({
    scope: { scopeType: 'network', networkId: '2' },
    roleKey: 'custom.visitor',
    capabilityKey: 'core.directory',
    action: 'view',
    effect: true,
  });
  assert.equal(
    await service.allowed(
      { userId: '42', networkId: '2' },
      { scopeType: 'network', networkId: '2' },
      'core.directory',
      'view',
    ),
    true,
  );
});

test('returns effective audience role lineage from the same policy authority', async () => {
  const [service, store] = testService();
  store.assigned = 'custom.member';
  store.definitionRows.push({
    scope: { scopeType: 'network', networkId: '2' },
    roleKey: 'custom.member',
    state: 'defined',
    baseRoleKey: 'user',
    default: false,
  });
  assert.deepEqual(
    await service.audienceRoleKeys(
      { userId: '42', networkId: '2' },
      { scopeType: 'site', networkId: '2', siteId: '3' },
    ),
    ['custom.member', 'user', 'guest'],
  );
  assert.deepEqual(
    await service.audienceRoleKeys(
      { userId: '42', networkId: '2', networkAdmin: true },
      { scopeType: 'site', networkId: '2', siteId: '3' },
    ),
    ['network_admin', 'admin', 'user', 'guest'],
  );
});

test('nearest Network definition and capability override win across a hierarchy', async () => {
  const [service, store] = testService();
  store.assigned = 'custom.member';
  store.definitionRows.push(
    {
      scope: { scopeType: 'network', networkId: '8' },
      roleKey: 'custom.member',
      state: 'defined',
      baseRoleKey: 'guest',
      default: false,
    },
    {
      scope: { scopeType: 'network', networkId: '8' },
      roleKey: 'custom.member',
      state: 'defined',
      baseRoleKey: 'user',
      default: false,
    },
  );
  store.overrideRows.push(
    {
      scope: { scopeType: 'network', networkId: '8' },
      roleKey: 'custom.member',
      capabilityKey: 'core.directory',
      action: 'view',
      effect: false,
    },
    {
      scope: { scopeType: 'network', networkId: '8' },
      roleKey: 'custom.member',
      capabilityKey: 'core.directory',
      action: 'view',
      effect: true,
    },
  );

  assert.equal(await service.allowed(
    { userId: '42', networkId: '8' },
    { scopeType: 'network', networkId: '8' },
    'core.directory',
    'view',
  ), true);
});

test('the nearest declared default replaces Platform and ancestor defaults without an invariant failure', async () => {
  const [service, store] = testService();
  store.definitionRows.push(
    {
      scope: { scopeType: 'network', networkId: '8' },
      roleKey: 'custom.root-default', state: 'defined', baseRoleKey: 'guest', default: true,
    },
    {
      scope: { scopeType: 'network', networkId: '8' },
      roleKey: 'custom.child-default', state: 'defined', baseRoleKey: 'guest', default: true,
    },
    {
      scope: { scopeType: 'site', networkId: '8', siteId: '9' },
      roleKey: 'custom.site-default', state: 'defined', baseRoleKey: 'guest', default: true,
    },
  );
  store.overrideRows.push(
    {
      scope: { scopeType: 'network', networkId: '8' },
      roleKey: 'user', capabilityKey: 'core.directory', action: 'view', effect: false,
    },
    {
      scope: { scopeType: 'network', networkId: '8' },
      roleKey: 'custom.child-default', capabilityKey: 'core.directory', action: 'view', effect: true,
    },
    {
      scope: { scopeType: 'site', networkId: '8', siteId: '9' },
      roleKey: 'custom.site-default', capabilityKey: 'core.directory', action: 'view', effect: true,
    },
  );

  assert.equal(await service.allowed(
    { userId: '42', networkId: '8' },
    { scopeType: 'network', networkId: '8' },
    'core.directory',
    'view',
  ), true);

  assert.equal(await service.allowed(
    { userId: '42', networkId: '8' },
    { scopeType: 'site', networkId: '8', siteId: '9' },
    'core.directory',
    'view',
  ), true);
});

test('a direct deny cannot remove access inherited from a lower protected role', async () => {
  const registry = new RoleCapabilityRegistry([{
    owner: 'public-content',
    groups: [{ key: 'public-content.access', name: 'Access', description: 'Public access.', order: 400 }],
    capabilities: [{
      key: 'public-content.view',
      groupKey: 'public-content.access',
      name: 'View',
      description: 'View public content.',
      scopes: ['site'],
      actions: [{ key: 'view', name: 'View', order: 0 }],
      defaults: { guest: ['view'] },
    }],
  }]);
  const store = new MemoryRolePolicyStore();
  store.overrideRows = [{
    scope: { scopeType: 'site', networkId: '2', siteId: '3' },
    roleKey: 'user',
    capabilityKey: 'public-content.view',
    action: 'view',
    effect: false,
  }];
  const service = new RoleAuthorizationService(registry, store);

  assert.equal(await service.allowed(
    { userId: '42', networkId: '2' },
    { scopeType: 'site', networkId: '2', siteId: '3' },
    'public-content.view',
    'view',
  ), true);
});

test('authority bypass is fail-closed for unknown capabilities and cross-scope use', async () => {
  const [service, store] = testService();
  const site = { scopeType: 'site' as const, networkId: '2', siteId: '3' };

  assert.equal(await service.allowed({ userId: '1', platformAdmin: true }, site, 'unknown.capability', 'view'), false);
  assert.equal(await service.allowed({ userId: '1', platformAdmin: true }, site, 'core.posts', 'publish'), true);
  assert.equal(store.requests.length, 0);
  await assert.rejects(
    service.allowed({ userId: '2', networkId: '9', networkAdmin: true }, site, 'core.posts', 'publish'),
    ForbiddenRoleScopeError,
  );
  await assert.rejects(
    service.allowed(
      { userId: '2', networkId: '2', networkAdmin: true },
      { scopeType: 'platform' },
      'core.networks',
      'view',
    ),
    ForbiddenRoleScopeError,
  );
});

test('Administrator assignment grants only Site capabilities', async () => {
  const [service, store] = testService();
  store.assigned = 'admin';
  const actor = { userId: '42', networkId: '2' };

  assert.equal(await service.allowed(actor, { scopeType: 'site', networkId: '2', siteId: '3' }, 'core.posts', 'publish'), true);
  assert.equal(await service.allowed(actor, { scopeType: 'network', networkId: '2' }, 'core.directory', 'manage'), false);
});

test('validates identities, scope shape, and action keys before reading policy', async () => {
  const [service, store] = testService();
  await assert.rejects(
    service.allowed({ userId: '0' }, { scopeType: 'platform' }, 'core.networks', 'view'),
    InvalidRoleAuthorizationInputError,
  );
  await assert.rejects(
    service.allowed({ userId: '1' }, { scopeType: 'site', networkId: '2' }, 'core.posts', 'read_own'),
    InvalidRoleAuthorizationInputError,
  );
  await assert.rejects(
    service.allowed({ userId: '1' }, { scopeType: 'platform' }, 'core.networks', 'not-valid!'),
    InvalidRoleAuthorizationInputError,
  );
  assert.equal(store.requests.length, 0);
});
