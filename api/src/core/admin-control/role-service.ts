import { createHash } from 'node:crypto';
import type { AdminRole, AdminRolePage, AdminRoleSummary, BulkAssignAdminRoleInput, BulkAssignAdminRoleResult, BulkDeleteAdminRolesInput, BulkDeleteAdminRolesResult, CreateAdminRoleInput, UpdateAdminRoleInput } from '@platform/api-client';
import { RoleCapabilityRegistry, PROTECTED_ROLE_KEYS, resolutionScopes, validRoleScope, type RoleCapability, type RoleScope, type StoredRoleOverride } from '../roles/index.ts';
import type { AdminActor, AdminRequestContext, AdminRoleRepository, RoleMutationSnapshot, StoredRoleDefinitionRow } from './types.ts';
import { AdminPolicyConflictError, AdminPolicyDependencyError, AdminPolicyForbiddenError, AdminPolicyInputError, AdminPolicyNotFoundError } from './errors.ts';

const ROLE_KEY = /^(?:admin|user|guest|[a-z][a-z0-9]*(?:-[a-z0-9]+)*\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*)$/u;
const CUSTOM_ROLE_KEY = /^custom\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const REVISION = /^[A-Za-z0-9_-]{43}$/u;

export class AdminRoleService {
  private readonly registry: RoleCapabilityRegistry;
  private readonly repository: AdminRoleRepository;

  constructor(registry: RoleCapabilityRegistry, repository: AdminRoleRepository) {
    this.registry = registry;
    this.repository = repository;
  }

  async list(context: AdminRequestContext, scope: RoleScope): Promise<AdminRolePage> {
    const state = await this.readManaged(context, scope);
    return { items: state.definitions.map((definition) => this.toSummary(scope, definition, state.overrides, state.assignments)) };
  }

  async get(context: AdminRequestContext, scope: RoleScope, key: string): Promise<AdminRole> {
    const state = await this.readManaged(context, scope);
    const definition = state.definitions.find((candidate) => candidate.roleKey === key);
    if (!definition || this.isHidden(key)) throw new AdminPolicyNotFoundError('The role is not available.');
    return this.toDetail(scope, definition, state.overrides, state.assignments);
  }

  async create(context: AdminRequestContext, scope: RoleScope, input: CreateAdminRoleInput): Promise<AdminRole> {
    ensureManagementActor(context.actor, scope);
    validateScope(scope);
    validateRoleInput(input.key, input.name, input.description, input.base_role_key);
    if (!CUSTOM_ROLE_KEY.test(input.key)) throw new AdminPolicyInputError('Only custom roles can be created.');
    await this.repository.create(scope, input.key, input, context);
    return this.get(context, scope, input.key);
  }

  async update(context: AdminRequestContext, scope: RoleScope, key: string, input: UpdateAdminRoleInput): Promise<AdminRole> {
    ensureManagementActor(context.actor, scope);
    validateScope(scope);
    if (!REVISION.test(input.revision)) throw new AdminPolicyInputError('The role revision is invalid.');
    if (this.isProtected(key)) throw new AdminPolicyForbiddenError();
    const normalizedInput: UpdateAdminRoleInput = {
      ...input,
      base_role_key: key === PROTECTED_ROLE_KEYS.user ? 'guest' : key === PROTECTED_ROLE_KEYS.guest ? null : input.base_role_key,
    };
    validateRoleInput(key, normalizedInput.name, normalizedInput.description, normalizedInput.base_role_key);
    const persisted = await this.repository.read(scope, context);
    const definitions = visibleDefinitions(this.registry, scope, persisted.definitions);
    const definition = definitions.find((candidate) => candidate.roleKey === key);
    if (!definition || this.isHidden(key)) throw new AdminPolicyNotFoundError('The role is not available.');
    const current = this.toDetail(scope, definition, persisted.overrides, persisted.assignments);
    if (definition.pluginOwner && (normalizedInput.name !== definition.name || normalizedInput.description !== definition.description || normalizedInput.base_role_key !== null || normalizedInput.is_default)) throw new AdminPolicyInputError('The Plugin role declaration cannot be changed.');
    if (!current.editable) throw new AdminPolicyForbiddenError();
    if (current.default && !input.is_default) throw new AdminPolicyDependencyError('The current default role must be replaced before it can be changed.');
    if (current.revision !== normalizedInput.revision) throw new AdminPolicyConflictError();
    const overrides = this.toOverrides(scope, key, normalizedInput.capabilities);
    await this.repository.replace(scope, key, normalizedInput, overrides, this.mutationSnapshot(definition, persisted), context);
    return this.get(context, scope, key);
  }

  async delete(context: AdminRequestContext, scope: RoleScope, key: string): Promise<void> {
    ensureManagementActor(context.actor, scope);
    validateScope(scope);
    if (this.isProtected(key)) throw new AdminPolicyForbiddenError();
    const current = await this.get(context, scope, key);
    if (!current.deletable) {
      if (current.default) throw new AdminPolicyDependencyError('The default role cannot be deleted.');
      throw new AdminPolicyDependencyError('The role is still in use.');
    }
    await this.repository.delete(scope, key, context);
  }

  async bulkDelete(context: AdminRequestContext, scope: RoleScope, input: BulkDeleteAdminRolesInput): Promise<BulkDeleteAdminRolesResult> {
    ensureManagementActor(context.actor, scope);
    validateScope(scope);
    if (input.scope_type !== scope.scopeType || input.role_keys.length < 1 || input.role_keys.length > 100) throw new AdminPolicyInputError('The role deletion list is invalid.');
    const keys = [...new Set(input.role_keys)].sort();
    if (keys.length !== input.role_keys.length || keys.some((key) => this.isProtected(key))) throw new AdminPolicyInputError('The role deletion list is invalid.');
    const state = await this.readManaged(context, scope);
    for (const key of keys) {
      const definition = state.definitions.find((candidate) => candidate.roleKey === key);
      if (!definition) throw new AdminPolicyNotFoundError('The role is not available.');
      const assignmentCount = state.assignments.find((row) => row.roleKey === key)?.count ?? definition.assignmentCount ?? 0;
      if (definition.default) throw new AdminPolicyDependencyError('The default role cannot be deleted.');
      if (assignmentCount > 0) throw new AdminPolicyDependencyError('The role is still in use.');
      if (definition.pluginOwner && (!definition.pluginMaterialized || !sameScope(definition.scope, scope))) throw new AdminPolicyDependencyError('The Plugin role has no local decisions to remove.');
    }
    await this.repository.deleteMany(scope, keys, context);
    return { deleted_role_keys: keys };
  }

  async bulkAssign(context: AdminRequestContext, scope: RoleScope, input: BulkAssignAdminRoleInput): Promise<BulkAssignAdminRoleResult> {
    ensureManagementActor(context.actor, scope);
    validateScope(scope);
    if (input.scope_type !== scope.scopeType || (scope.scopeType !== 'network' && scope.scopeType !== 'site') || input.role_key === PROTECTED_ROLE_KEYS.guest || input.user_ids.length < 1 || input.user_ids.length > 100) throw new AdminPolicyInputError('The role assignment input is invalid.');
    const userIds = [...new Set(input.user_ids)];
    if (userIds.length !== input.user_ids.length || userIds.some((id) => !positiveId(id))) throw new AdminPolicyInputError('The role assignment input is invalid.');
    const state = await this.readManaged(context, scope);
    const definition = state.definitions.find((candidate) => candidate.roleKey === input.role_key);
    if (!definition || (definition.roleKey === PROTECTED_ROLE_KEYS.admin && scope.scopeType !== 'site')) throw new AdminPolicyNotFoundError('The role is not available.');
    await this.repository.assign(scope, input.role_key, userIds.sort(), context);
    return { updated_user_ids: userIds.sort(), role_key: input.role_key };
  }

  private async readManaged(context: AdminRequestContext, scope: RoleScope): Promise<Awaited<ReturnType<AdminRoleRepository['read']>>> {
    ensureManagementActor(context.actor, scope);
    validateScope(scope);
    const state = await this.repository.read(scope, context);
    return { ...state, definitions: visibleDefinitions(this.registry, scope, state.definitions) };
  }

  private toSummary(scope: RoleScope, definition: StoredRoleDefinitionRow, overrides: readonly StoredRoleOverride[], assignments: readonly { roleKey: string; count: number }[]): AdminRoleSummary {
    const detail = this.toDetail(scope, definition, overrides, assignments);
    const { selected_scope: _selectedScope, groups: _groups, ...summary } = detail;
    return summary;
  }

  private toDetail(scope: RoleScope, definition: StoredRoleDefinitionRow, overrides: readonly StoredRoleOverride[], assignments: readonly { roleKey: string; count: number }[]): AdminRole {
    const reserved = definition.roleKey === PROTECTED_ROLE_KEYS.admin;
    const capabilities = this.registry.capabilities(scope.scopeType);
    const groups = capabilityGroups(this.registry, capabilities, scope, definition, overrides, reserved);
    const allowedActionCount = groups.reduce((sum, group) => sum + group.capabilities.reduce((nested: number, capability: { actions: { state: { effective: boolean } }[] }) => nested + capability.actions.filter((action) => action.state.effective).length, 0), 0);
    const assignmentCount = assignments.find((row) => row.roleKey === definition.roleKey)?.count ?? definition.assignmentCount ?? 0;
    const result: AdminRole = {
      key: definition.roleKey,
      name: definition.name ?? (reserved ? 'Administrator' : definition.roleKey),
      description: definition.description ?? (reserved ? 'Full administration authority for the current surface.' : ''),
      reserved,
      editable: !reserved,
      custom: definition.roleKey.startsWith('custom.'),
      ...(definition.pluginOwner ? { plugin_owner: definition.pluginOwner, text_domain: definition.textDomain } : {}),
      deletable: !reserved && !definition.default && assignmentCount === 0 && (!definition.pluginOwner || Boolean(definition.pluginMaterialized) && sameScope(definition.scope, scope)),
      default: definition.default,
      base_role_key: definition.baseRoleKey ?? null,
      assignment_count: assignmentCount,
      capability_count: capabilities.length,
      allowed_action_count: allowedActionCount,
      source: reserved ? 'reserved' : sourceFor(scope, definition, overrides),
      revision: roleRevision({ definition, scope, overrides: relevantOverrides(this.registry, definition, overrides) }),
      selected_scope: scope.scopeType,
      groups,
    };
    return result;
  }

  private toOverrides(scope: RoleScope, key: string, updates: UpdateAdminRoleInput['capabilities']): StoredRoleOverride[] {
    if (updates.length > 500) throw new AdminPolicyInputError('Too many capability updates.');
    const capabilities = new Map(this.registry.capabilities(scope.scopeType).map((capability) => [capability.key, capability]));
    if (updates.length !== capabilities.size) throw new AdminPolicyInputError('The complete capability set is required.');
    const output: StoredRoleOverride[] = [];
    const seen = new Set<string>();
    for (const update of updates) {
      if (seen.has(update.key)) throw new AdminPolicyInputError('Capability updates must be unique.');
      seen.add(update.key);
      const capability = capabilities.get(update.key);
      if (!capability || update.actions.length !== capability.actions.length) throw new AdminPolicyInputError('The complete action set is required.');
      const actions = new Set(capability.actions.map((action) => action.key));
      const seenActions = new Set<string>();
      for (const action of update.actions) {
        if (seenActions.has(action.key) || !actions.has(action.key)) throw new AdminPolicyInputError('Capability actions must be unique and declared.');
        seenActions.add(action.key);
        if (action.state !== 'inherit') output.push({ scope, roleKey: key, capabilityKey: update.key, action: action.key, effect: action.state === 'allow' });
      }
    }
    return output;
  }

  private mutationSnapshot(
    definition: StoredRoleDefinitionRow,
    persisted: Awaited<ReturnType<AdminRoleRepository['read']>>,
  ): RoleMutationSnapshot {
    const roleKeys = roleLineage(this.registry, definition);
    return {
      roleKeys,
      definitions: persisted.definitions.filter((candidate) => candidate.roleKey === definition.roleKey),
      overrides: persisted.overrides.filter((override) => roleKeys.includes(override.roleKey)),
    };
  }

  private isProtected(key: string): boolean { return key === PROTECTED_ROLE_KEYS.platformAdmin || key === PROTECTED_ROLE_KEYS.networkAdmin || key === PROTECTED_ROLE_KEYS.admin; }
  private isHidden(key: string): boolean { return key === PROTECTED_ROLE_KEYS.platformAdmin || key === PROTECTED_ROLE_KEYS.networkAdmin; }
}

function visibleDefinitions(registry: RoleCapabilityRegistry, scope: RoleScope, rows: readonly StoredRoleDefinitionRow[]): StoredRoleDefinitionRow[] {
  const byRole = new Map<string, StoredRoleDefinitionRow>();
  for (const row of [...rows].sort((a, b) => scopeRank(a.scope) - scopeRank(b.scope))) {
    if (!sameScopeResolution(row.scope, scope)) continue;
    if (row.roleKey === PROTECTED_ROLE_KEYS.platformAdmin || row.roleKey === PROTECTED_ROLE_KEYS.networkAdmin) continue;
    if (row.state === 'deleted') byRole.delete(row.roleKey);
    else if (row.state === 'defined') byRole.set(row.roleKey, { ...row });
  }
  if (!byRole.has(PROTECTED_ROLE_KEYS.admin)) byRole.set(PROTECTED_ROLE_KEYS.admin, { scope: { scopeType: 'platform' }, roleKey: PROTECTED_ROLE_KEYS.admin, state: 'defined', default: false, baseRoleKey: PROTECTED_ROLE_KEYS.user, name: 'Administrator', description: 'Full administration authority for the current surface.' });
  for (const role of registry.visibleRoles()) {
    if (role.key === PROTECTED_ROLE_KEYS.admin) continue;
    if (!byRole.has(role.key)) byRole.set(role.key, { scope: { scopeType: 'platform' }, roleKey: role.key, state: 'defined', default: false, baseRoleKey: role.key === PROTECTED_ROLE_KEYS.user ? PROTECTED_ROLE_KEYS.guest : undefined, name: role.name, description: role.description });
  }
  const result = [...byRole.values()].filter((row) => !row.roleKey.startsWith('custom.') || CUSTOM_ROLE_KEY.test(row.roleKey)).sort((a, b) => (a.name ?? a.roleKey).localeCompare(b.name ?? b.roleKey));
  if (result.length > 500) throw new AdminPolicyInputError('The role catalog exceeds the supported limit.');
  return result;
}

type AdminRoleGroup = AdminRole['groups'][number];
type AdminRolePermissionState = AdminRoleGroup['capabilities'][number]['actions'][number]['state'];

function capabilityGroups(registry: RoleCapabilityRegistry, capabilities: readonly RoleCapability[], scope: RoleScope, definition: StoredRoleDefinitionRow, overrides: readonly StoredRoleOverride[], reserved: boolean): AdminRole['groups'] {
  const byGroup = new Map<string, AdminRoleGroup>();
  for (const capability of capabilities) {
    const actions = capability.actions.map((action) => ({ key: action.key, name: action.name, description: action.description ?? '', state: permissionState(registry, scope, definition, capability, action.key, overrides, reserved) }));
    const group = byGroup.get(capability.groupKey) ?? { key: capability.groupKey, name: registry.groups().find((candidate) => candidate.key === capability.groupKey)?.name ?? capability.groupKey, description: registry.groups().find((candidate) => candidate.key === capability.groupKey)?.description ?? '', capabilities: [] };
    const declaredGroup = registry.groups().find((candidate) => candidate.key === capability.groupKey);
    if (declaredGroup?.textDomain) group.text_domain = declaredGroup.textDomain;
    group.capabilities.push({ key: capability.key, name: capability.name, description: capability.description, actions });
    byGroup.set(capability.groupKey, group);
  }
  return [...byGroup.values()];
}

function permissionState(registry: RoleCapabilityRegistry, scope: RoleScope, definition: StoredRoleDefinitionRow, capability: RoleCapability, action: string, overrides: readonly StoredRoleOverride[], reserved: boolean): AdminRolePermissionState {
  if (reserved) return { effective: true, exact_state: 'inherit', source: 'reserved', inherited_effective: true, inherited_source: 'reserved' };
  const lineage = roleLineage(registry, definition);
  const role = lineage[0] ?? definition.roleKey;
  const own = directPermission(registry, scope, role, capability, action, overrides);
  const inherited = lineage.slice(1).map((candidate) => directPermission(registry, scope, candidate, capability, action, overrides)).find((value) => value.effective);
  return { effective: own.effective || Boolean(inherited?.effective), exact_state: own.exact_state, source: own.source, inherited_effective: Boolean(inherited?.effective), inherited_source: inherited?.source === 'network' ? 'network' : inherited?.source === 'platform' ? 'platform' : 'core' };
}

function directPermission(registry: RoleCapabilityRegistry, scope: RoleScope, role: string, capability: RoleCapability, action: string, overrides: readonly StoredRoleOverride[]): { effective: boolean; exact_state: AdminRolePermissionState['exact_state']; source: AdminRolePermissionState['source'] } {
  let effective = registry.defaultAllowed(role, capability.key, action);
  let source: AdminRolePermissionState['source'] = 'core';
  let exact_state: AdminRolePermissionState['exact_state'] = 'inherit';
  for (const candidate of resolutionScopes(scope)) {
    const value = overrides.find((row) => row.roleKey === role && row.capabilityKey === capability.key && row.action === action && sameScope(row.scope, candidate));
    if (!value) continue;
    effective = value.effect;
    source = candidate.scopeType;
    if (sameScope(candidate, scope)) exact_state = value.effect ? 'allow' : 'deny';
  }
  return { effective, exact_state, source };
}

function roleLineage(registry: RoleCapabilityRegistry, definition: Pick<StoredRoleDefinitionRow, 'roleKey' | 'baseRoleKey'>): string[] {
  if (!definition.roleKey.startsWith('custom.')) {
    return [definition.roleKey, ...registry.roleLineage(definition.roleKey).filter((key) => key !== definition.roleKey)];
  }
  if (definition.baseRoleKey === PROTECTED_ROLE_KEYS.user) {
    return [definition.roleKey, PROTECTED_ROLE_KEYS.user, PROTECTED_ROLE_KEYS.guest];
  }
  if (definition.baseRoleKey === PROTECTED_ROLE_KEYS.guest) {
    return [definition.roleKey, PROTECTED_ROLE_KEYS.guest];
  }
  return [definition.roleKey];
}

function relevantOverrides(registry: RoleCapabilityRegistry, definition: Pick<StoredRoleDefinitionRow, 'roleKey' | 'baseRoleKey'>, overrides: readonly StoredRoleOverride[]): StoredRoleOverride[] {
  const lineage = new Set(roleLineage(registry, definition));
  return overrides.filter((override) => lineage.has(override.roleKey));
}

function sourceFor(scope: RoleScope, definition: StoredRoleDefinitionRow, overrides: readonly StoredRoleOverride[]): AdminRole['source'] {
  if (overrides.some((row) => row.roleKey === definition.roleKey && sameScope(row.scope, scope))) return scope.scopeType;
  if (definition.scope.scopeType === scope.scopeType) return scope.scopeType;
  return 'inherited';
}

function roleRevision(value: unknown): string { return createHash('sha256').update(JSON.stringify(value)).digest('base64url'); }
function ensureManagementActor(actor: AdminActor, scope: RoleScope): void {
  if (!actor.userId) throw new AdminPolicyForbiddenError();
  if (actor.platformAdmin) return;
  if (!actor.networkId || actor.networkId !== scope.networkId || scope.scopeType === 'platform') throw new AdminPolicyForbiddenError();
  if (actor.networkAdmin) return;
  if (scope.scopeType !== 'site' || !actor.siteAdmin) throw new AdminPolicyForbiddenError();
}
function validateScope(scope: RoleScope): void {
  if (!validRoleScope(scope)) throw new AdminPolicyInputError('The selected scope is invalid.');
}
function validateRoleInput(key: string, name: string, description: string, base: string | null): void {
  if (!ROLE_KEY.test(key) || key.length > 80 || name.trim() !== name || !name || [...name].length > 120 || description.trim() !== description || [...description].length > 500 || (base !== null && base !== 'user' && base !== 'guest')) throw new AdminPolicyInputError();
}
function positiveId(value: string | undefined): boolean { return Boolean(value && /^[1-9][0-9]*$/u.test(value)); }
function sameScope(left: RoleScope, right: RoleScope): boolean { return left.scopeType === right.scopeType && (left.networkId ?? '') === (right.networkId ?? '') && (left.siteId ?? '') === (right.siteId ?? ''); }
function sameScopeResolution(row: RoleScope, selected: RoleScope): boolean { return resolutionScopes(selected).some((scope) => sameScope(scope, row)); }
function scopeRank(scope: RoleScope): number { return scope.scopeType === 'platform' ? 0 : scope.scopeType === 'network' ? 1 : 2; }
