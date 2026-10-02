import { strict as assert } from 'node:assert';
import test from 'node:test';
import { RoleCapabilityRegistry } from '../roles/index.ts';
import { AdminRoleService } from './role-service.ts';
import type { AdminRequestContext, AdminRoleRepository, AdminScope, StoredRoleDefinitionRow } from './types.ts';
import type { CreateAdminRoleInput } from '@platform/api-client';
import { profileRoleContribution } from '../../plugins/profile/manifest.ts';

const scope: AdminScope = { scopeType: 'site', networkId: '1', siteId: '2' };
const context: AdminRequestContext = { tenant: { network_id: '1', network_name: 'Network', site_id: '2', site_name: 'Site', site_icon_url: null, url: 'http://example.test', scope: 'site', status: 'public', origin: 'http://example.test', path_prefix: '/' }, actor: { userId: '10', networkId: '1', siteAdmin: true } };

class MemoryRoleRepository implements AdminRoleRepository {
  rows: StoredRoleDefinitionRow[] = [
    { scope: { scopeType: 'platform' }, roleKey: 'user', state: 'defined', baseRoleKey: 'guest', default: true, name: 'User', description: 'Standard signed-in access.' },
    { scope: { scopeType: 'platform' }, roleKey: 'guest', state: 'defined', default: false, name: 'Guest', description: 'Temporary access.' },
    { scope, roleKey: 'custom.editor', state: 'defined', default: false, baseRoleKey: 'user', name: 'Editor', description: 'Writes content.' },
    { scope, roleKey: 'custom.visitor', state: 'defined', default: false, baseRoleKey: 'guest', name: 'Visitor', description: 'Guest-derived access.' },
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
  const effective = (role: typeof userBased, capabilityKey: string, actionKey: string) => role.groups.flatMap((group) => group.capabilities).find((capability) => capability.key === capabilityKey)?.actions.find((action) => action.key === actionKey)?.state.effective;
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

test('Plugin roles expose owner catalog identity while keeping declared labels, base and default immutable', async () => {
  const repository = new MemoryRoleRepository();
  repository.rows.push({ scope, roleKey: 'sample.reviewer', state: 'defined', default: false, name: 'Reviewer', description: 'Review entries.', pluginOwner: 'sample', textDomain: 'sample', pluginVersion: '1.0.0', pluginGeneration: '1', pluginMaterialized: false });
  const service = new AdminRoleService(new RoleCapabilityRegistry(), repository);
  const role = await service.get(context, scope, 'sample.reviewer');
  assert.equal(role.plugin_owner, 'sample'); assert.equal(role.text_domain, 'sample');
  assert.equal(role.editable, true); assert.equal(role.deletable, false); assert.equal(role.allowed_action_count, 0);
  const input = { scope_type: 'site' as const, revision: role.revision, name: role.name, description: role.description, base_role_key: null, is_default: false, capabilities: role.groups.flatMap((group) => group.capabilities.map((capability) => ({ key: capability.key, actions: capability.actions.map((action) => ({ key: action.key, state: 'inherit' as const })) }))) };
  for (const change of [{ name: 'Changed' }, { description: 'Changed' }, { is_default: true }, { base_role_key: 'user' }]) await assert.rejects(service.update(context, scope, role.key, { ...input, ...change }), { code: 'invalid_request' });
  await service.update(context, scope, role.key, input);
  await assert.rejects(service.bulkDelete(context, scope, { scope_type: 'site', role_keys: [role.key] }), { code: 'dependency_conflict' });
});
