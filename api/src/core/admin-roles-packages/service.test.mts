import { strict as assert } from 'node:assert';
import test from 'node:test';
import { RoleCapabilityRegistry } from '../roles/index.ts';
import { AdminRoleService } from './role-service.ts';
import { AdminPackageService } from './package-service.ts';
import type { AdminRequestContext, AdminRoleRepository, AdminScope, PackageCatalog, PackageLifecycleRow, PackageRepository, StoredRoleDefinitionRow } from './types.ts';
import type { CreateAdminRoleInput } from '@alumnicommons/api-client';
import { createCoreHooks } from '../extensions/core-hooks.ts';
import { profileRoleContribution } from '../../modules/profile/manifest.ts';

const scope: AdminScope = { scopeType: 'site', networkId: '1', siteId: '2' };
const context: AdminRequestContext = { tenant: { network_id: '1', network_name: 'Network', site_id: '2', site_name: 'Site', site_icon_url: null, url: 'http://example.test', scope: 'site', status: 'public', origin: 'http://example.test', path_prefix: '/' }, actor: { userId: '10', networkId: '1', siteAdmin: true } };

class MemoryRoleRepository implements AdminRoleRepository {
  rows: StoredRoleDefinitionRow[] = [
    { scope: { scopeType: 'platform' }, roleKey: 'user', state: 'defined', baseRoleKey: 'guest', default: true, name: 'User', description: 'Standard signed-in access.' },
    { scope: { scopeType: 'platform' }, roleKey: 'guest', state: 'defined', default: false, name: 'Guest', description: 'Temporary access.' },
    { scope: { scopeType: 'site', networkId: '1', siteId: '2' }, roleKey: 'custom.editor', state: 'defined', default: false, baseRoleKey: 'user', name: 'Editor', description: 'Writes content.' },
    { scope: { scopeType: 'site', networkId: '1', siteId: '2' }, roleKey: 'custom.visitor', state: 'defined', default: false, baseRoleKey: 'guest', name: 'Visitor', description: 'Guest-derived access.' },
  ];
  async read() { return { definitions: this.rows, overrides: [], assignments: [] }; }
  async create(scopeValue: AdminScope, key: string, input: CreateAdminRoleInput) { this.rows.push({ scope: scopeValue, roleKey: key, state: 'defined', default: input.is_default, baseRoleKey: input.base_role_key, name: input.name, description: input.description }); }
  async replace() {}
  async delete(_scope: AdminScope, key: string) { this.rows = this.rows.filter((row) => row.roleKey !== key); }
  async deleteMany(_scope: AdminScope, keys: readonly string[]) { this.rows = this.rows.filter((row) => !keys.includes(row.roleKey)); }
  async assign() {}
}

test('admin role service hides protected authorities and creates custom roles', async () => {
  const service = new AdminRoleService(new RoleCapabilityRegistry(), new MemoryRoleRepository());
  const page = await service.list(context, scope);
  assert.equal(page.items.some((item) => item.key === 'platform_admin'), false);
  const created = await service.create(context, scope, { scope_type: 'site', key: 'custom.editor', name: 'Editor', description: 'Writes content.', base_role_key: 'user', is_default: false });
  assert.equal(created.key, 'custom.editor');
  assert.equal(created.custom, true);
});

test('admin role service rejects stale revision before persistence', async () => {
  const service = new AdminRoleService(new RoleCapabilityRegistry(), new MemoryRoleRepository());
  await assert.rejects(() => service.update(context, scope, 'custom.editor', { scope_type: 'site', revision: 'A'.repeat(43), name: 'Editor', description: 'Writes content.', base_role_key: 'user', is_default: false, capabilities: [] }), { code: 'revision_conflict' });
});

test('custom roles inherit only their stored base-role lineage', async () => {
  const service = new AdminRoleService(new RoleCapabilityRegistry([profileRoleContribution]), new MemoryRoleRepository());
  const userBased = await service.get(context, scope, 'custom.editor');
  const guestBased = await service.get(context, scope, 'custom.visitor');
  const effective = (role: typeof userBased, capabilityKey: string, actionKey: string) => role.groups
    .flatMap((group) => group.capabilities)
    .find((capability) => capability.key === capabilityKey)?.actions
    .find((action) => action.key === actionKey)?.state.effective;

  assert.equal(effective(userBased, 'profile.profiles', 'edit_own'), true);
  assert.equal(effective(guestBased, 'profile.profiles', 'edit_own'), false);
});

test('admin role service bulk validates bounded deletes and assignments', async () => {
  const service = new AdminRoleService(new RoleCapabilityRegistry(), new MemoryRoleRepository());
  const deleted = await service.bulkDelete(context, scope, { scope_type: 'site', role_keys: ['custom.editor'] });
  assert.deepEqual(deleted, { deleted_role_keys: ['custom.editor'] });
  const assigned = await service.bulkAssign(context, scope, { scope_type: 'site', role_key: 'user', user_ids: ['8', '7'] });
  assert.deepEqual(assigned, { updated_user_ids: ['7', '8'], role_key: 'user' });
});

class MemoryPackageRepository implements PackageRepository {
  rows: PackageLifecycleRow[] = [{ networkId: null, siteId: null, packageKey: 'english', packageType: 'language', status: 'enabled' }];
  async list() { return this.rows; }
  async replaceStates(_requestedScope: AdminScope, changes: Parameters<PackageRepository['replaceStates']>[1]) {
    for (const change of changes) {
      this.rows = this.rows.filter((row) => !(row.packageKey === change.packageKey && row.networkId === (change.scope.networkId ?? null) && row.siteId === (change.scope.siteId ?? null)));
      if (change.desiredState !== 'inherit') this.rows.push({ networkId: change.scope.networkId ?? null, siteId: change.scope.siteId ?? null, packageKey: change.packageKey, packageType: change.packageType, status: change.desiredState });
    }
  }
}

const packageCatalog: PackageCatalog = { manifests: () => [{ key: 'english', type: 'language', name: 'English', summary: 'English language.', version: '1.0.0', hostApi: 1, allowedScopes: ['platform', 'network', 'site'], language: { locale: 'en', pathSegment: 'en' } }] };

test('admin package service resolves inherited state and bounded pagination', async () => {
  const service = new AdminPackageService(packageCatalog, new MemoryPackageRepository());
  const page = await service.list({ ...context, actor: { userId: '10', networkId: '1', networkAdmin: true } }, scope, { scope_type: 'site', limit: 50, offset: 0 });
  assert.equal(page.items[0]?.effective_state, 'enabled');
  assert.deepEqual(page.items[0]?.effective_source_scope, { scope_type: 'platform' });
});

test('admin package service exposes typed package filters without changing authority checks', async () => {
  const hooks = createCoreHooks([(scope) => {
    scope.addFilter('core.packages.list', (value) => ({
      ...value,
      items: value.items.map((item) => ({ ...item, summary: `${item.summary} filtered` })),
    }));
  }]);
  const service = new AdminPackageService(packageCatalog, new MemoryPackageRepository(), hooks);
  const page = await service.list({ ...context, actor: { userId: '10', networkId: '1', networkAdmin: true } }, scope, { scope_type: 'site', limit: 50, offset: 0 });
  assert.equal(page.items[0]?.summary, 'English language. filtered');
});

test('allows a Site override for a Network-activated module', async () => {
  const moduleCatalog: PackageCatalog = {
    manifests: () => [{ key: 'forms', type: 'module', name: 'Forms', summary: 'Forms.', version: '1.0.0', hostApi: 1, allowedScopes: ['network', 'site'] }],
  };
  const repository = new MemoryPackageRepository();
  repository.rows = [{ networkId: '1', siteId: null, packageKey: 'forms', packageType: 'module', status: 'enabled' }];
  const service = new AdminPackageService(moduleCatalog, repository);
  const item = (await service.list(context, scope, { scope_type: 'site', limit: 50, offset: 0 })).items[0]!;
  assert.equal(item.effective_state, 'enabled');
  assert.deepEqual(item.effective_source_scope, { scope_type: 'network', network_id: '1' });

  const updated = await service.updateState(context, scope, 'forms', {
    scope: { scope_type: 'site' },
    desired_state: 'disabled',
    revision: item.revision,
  });
  assert.equal(updated.exact_state, 'disabled');
  assert.equal(updated.effective_state, 'disabled');
  assert.deepEqual(updated.effective_source_scope, { scope_type: 'site', network_id: '1', site_id: '2' });
});

test('package lifecycle inherits Platform state and permits a Network override', async () => {
  const moduleCatalog: PackageCatalog = {
    manifests: () => [{ key: 'profile', type: 'module', name: 'Profile', summary: 'Profile.', version: '1.0.0', hostApi: 1, allowedScopes: ['platform', 'network'] }],
  };
  const repository = new MemoryPackageRepository();
  repository.rows = [{ networkId: null, siteId: null, packageKey: 'profile', packageType: 'module', status: 'enabled' }];
  const networkScope: AdminScope = { scopeType: 'network', networkId: '1' };
  const networkContext = { ...context, actor: { userId: '10', networkId: '1', networkAdmin: true } };
  const service = new AdminPackageService(moduleCatalog, repository);
  const inherited = (await service.list(networkContext, networkScope, { scope_type: 'network', limit: 50, offset: 0 })).items[0]!;

  assert.equal(inherited.exact_state, 'inherit');
  assert.equal(inherited.effective_state, 'enabled');
  assert.deepEqual(inherited.effective_source_scope, { scope_type: 'platform' });

  const updated = await service.updateState(networkContext, networkScope, 'profile', {
    scope: { scope_type: 'network' },
    desired_state: 'disabled',
    revision: inherited.revision,
  });
  assert.equal(updated.exact_state, 'disabled');
  assert.equal(updated.effective_state, 'disabled');
  assert.deepEqual(updated.effective_source_scope, { scope_type: 'network', network_id: '1' });
});

test('package dependency blockers resolve from the complete scoped lifecycle snapshot', async () => {
  const catalog: PackageCatalog = {
    manifests: () => [
      { key: 'delivery', type: 'module', name: 'Delivery', summary: 'Delivery.', version: '1.0.0', hostApi: 1, allowedScopes: ['site'] },
      { key: 'forms', type: 'module', name: 'Forms', summary: 'Forms.', version: '1.0.0', hostApi: 1, allowedScopes: ['site'], dependencies: [{ key: 'delivery', version: '1.0.0' }] },
    ],
  };
  const repository = new MemoryPackageRepository();
  repository.rows = [
    { networkId: '1', siteId: '2', packageKey: 'delivery', packageType: 'module', status: 'enabled' },
    { networkId: '1', siteId: '2', packageKey: 'forms', packageType: 'module', status: 'enabled' },
  ];
  const service = new AdminPackageService(catalog, repository);

  const items = (await service.list(context, scope, { scope_type: 'site', limit: 50, offset: 0 })).items;
  assert.deepEqual(items.find((item) => item.key === 'forms')?.blockers, []);
  assert.deepEqual(items.find((item) => item.key === 'delivery')?.blockers, [{
    code: 'active_dependent',
    message: 'An active package requires this package.',
    package_key: 'forms',
  }]);
});

test('package dependency blockers use the same nearest-scope override chain', async () => {
  const catalog: PackageCatalog = {
    manifests: () => [
      { key: 'delivery', type: 'module', name: 'Delivery', summary: 'Delivery.', version: '1.0.0', hostApi: 1, allowedScopes: ['platform', 'network', 'site'] },
      { key: 'forms', type: 'module', name: 'Forms', summary: 'Forms.', version: '1.0.0', hostApi: 1, allowedScopes: ['platform', 'network', 'site'], dependencies: [{ key: 'delivery', version: '1.0.0' }] },
    ],
  };
  const repository = new MemoryPackageRepository();
  repository.rows = [
    { networkId: null, siteId: null, packageKey: 'delivery', packageType: 'module', status: 'enabled' },
    { networkId: null, siteId: null, packageKey: 'forms', packageType: 'module', status: 'enabled' },
    { networkId: '1', siteId: '2', packageKey: 'delivery', packageType: 'module', status: 'disabled' },
  ];
  const service = new AdminPackageService(catalog, repository);

  const items = (await service.list(context, scope, { scope_type: 'site', limit: 50, offset: 0 })).items;
  assert.deepEqual(items.find((item) => item.key === 'forms')?.blockers, [{
    code: 'dependency_inactive',
    message: 'A required package is inactive.',
    package_key: 'delivery',
  }]);
});

test('enabling a package atomically enables inactive dependencies at the nearest permitted scope', async () => {
  const catalog: PackageCatalog = {
    manifests: () => [
      { key: 'delivery', type: 'module', name: 'Delivery', summary: 'Delivery.', version: '1.0.0', hostApi: 1, allowedScopes: ['platform', 'network'] },
      { key: 'forms', type: 'module', name: 'Forms', summary: 'Forms.', version: '1.0.0', hostApi: 1, allowedScopes: ['network'], dependencies: [{ key: 'delivery', version: '1.0.0' }] },
    ],
  };
  const repository = new MemoryPackageRepository();
  repository.rows = [
    { networkId: '1', siteId: null, packageKey: 'delivery', packageType: 'module', status: 'disabled' },
    { networkId: '1', siteId: null, packageKey: 'forms', packageType: 'module', status: 'disabled' },
  ];
  const networkScope: AdminScope = { scopeType: 'network', networkId: '1' };
  const networkContext = { ...context, actor: { userId: '10', networkId: '1', networkAdmin: true } };
  const service = new AdminPackageService(catalog, repository);
  const current = await service.get(networkContext, networkScope, 'forms');

  const updated = await service.updateState(networkContext, networkScope, 'forms', {
    scope: { scope_type: 'network' },
    desired_state: 'enabled',
    revision: current.revision,
  });

  assert.equal(updated.effective_state, 'enabled');
  assert.deepEqual(repository.rows.filter((row) => row.status === 'enabled').map((row) => row.packageKey).sort(), [
    'delivery',
    'forms',
  ]);
  assert.equal(repository.rows.find((row) => row.packageKey === 'delivery')?.networkId, '1');
});

test('dependency transitions distinguish enabling inheritance from disabling an active authority', async () => {
  const catalog: PackageCatalog = {
    manifests: () => [
      { key: 'delivery', type: 'module', name: 'Delivery', summary: 'Delivery.', version: '1.0.0', hostApi: 1, allowedScopes: ['network', 'site'] },
      { key: 'forms', type: 'module', name: 'Forms', summary: 'Forms.', version: '1.0.0', hostApi: 1, allowedScopes: ['site'], dependencies: [{ key: 'delivery', version: '1.0.0' }] },
    ],
  };
  const repository = new MemoryPackageRepository();
  repository.rows = [
    { networkId: '1', siteId: null, packageKey: 'delivery', packageType: 'module', status: 'enabled' },
    { networkId: '1', siteId: '2', packageKey: 'delivery', packageType: 'module', status: 'disabled' },
    { networkId: '1', siteId: '2', packageKey: 'forms', packageType: 'module', status: 'enabled' },
  ];
  const service = new AdminPackageService(catalog, repository);
  const disabled = await service.get(context, scope, 'delivery');

  const inherited = await service.updateState(context, scope, 'delivery', {
    scope: { scope_type: 'site' },
    desired_state: 'inherit',
    revision: disabled.revision,
  });
  assert.equal(inherited.effective_state, 'enabled');

  await assert.rejects(() => service.updateState(context, scope, 'delivery', {
    scope: { scope_type: 'site' },
    desired_state: 'disabled',
    revision: inherited.revision,
  }), { code: 'dependency_conflict' });
});

test('a lower-scope administrator cannot implicitly activate a dependency owned only by a higher scope', async () => {
  const catalog: PackageCatalog = {
    manifests: () => [
      { key: 'delivery', type: 'module', name: 'Delivery', summary: 'Delivery.', version: '1.0.0', hostApi: 1, allowedScopes: ['platform'] },
      { key: 'forms', type: 'module', name: 'Forms', summary: 'Forms.', version: '1.0.0', hostApi: 1, allowedScopes: ['network'], dependencies: [{ key: 'delivery', version: '1.0.0' }] },
    ],
  };
  const repository = new MemoryPackageRepository();
  repository.rows = [{ networkId: '1', siteId: null, packageKey: 'forms', packageType: 'module', status: 'disabled' }];
  const networkScope: AdminScope = { scopeType: 'network', networkId: '1' };
  const networkContext = { ...context, actor: { userId: '10', networkId: '1', networkAdmin: true } };
  const service = new AdminPackageService(catalog, repository);
  const current = await service.get(networkContext, networkScope, 'forms');

  await assert.rejects(() => service.updateState(networkContext, networkScope, 'forms', {
    scope: { scope_type: 'network' }, desired_state: 'enabled', revision: current.revision,
  }), { code: 'dependency_conflict' });
  assert.equal(repository.rows.some((row) => row.packageKey === 'delivery'), false);
});
