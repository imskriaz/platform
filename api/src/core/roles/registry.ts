import { InvalidRoleAuthorizationInputError } from './errors.ts';
import {
  PROTECTED_ROLE_KEYS,
  type RoleAction,
  type RoleActionDefinition,
  type RoleCapability,
  type RoleCapabilityContribution,
  type RoleCapabilityGroup,
  type RoleDefinition,
  type RoleKey,
  type RoleScopeType,
} from './types.ts';

const MAX_CONTRIBUTIONS = 1_000;
const MAX_GROUPS_PER_CONTRIBUTION = 100;
const MAX_CAPABILITIES_PER_CONTRIBUTION = 500;
const MAX_ACTIONS_PER_CAPABILITY = 100;
const REGISTRY_KEY_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*)*$/u;
const ACTION_KEY_PATTERN = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/u;

export class RoleCapabilityRegistry {
  private readonly rolesByKey = new Map<RoleKey, RoleDefinition>();
  private readonly groupsByKey = new Map<string, RoleCapabilityGroup>();
  private readonly capabilitiesByKey = new Map<string, RoleCapability>();
  private readonly orderedRoles: RoleDefinition[] = [];
  private readonly orderedGroups: RoleCapabilityGroup[] = [];

  constructor(contributions: readonly RoleCapabilityContribution[] = []) {
    if (contributions.length > MAX_CONTRIBUTIONS) {
      throw invalidRegistry('Role capability registry exceeds 1000 contributions.');
    }
    for (const role of coreRoleDefinitions()) {
      this.rolesByKey.set(role.key, role);
      this.orderedRoles.push(role);
    }
    this.add(coreRoleCapabilityContribution());
    for (const contribution of contributions) this.add(contribution);
    for (const capability of this.capabilitiesByKey.values()) {
      if (!this.groupsByKey.has(capability.groupKey)) {
        throw invalidRegistry(
          `Capability "${capability.key}" references unavailable group "${capability.groupKey}".`,
        );
      }
    }
    this.orderedGroups.sort((left, right) => left.order - right.order || left.key.localeCompare(right.key));
  }

  visibleRoles(): readonly RoleDefinition[] {
    return this.orderedRoles.filter((role) => !role.hidden).map(copyRoleDefinition);
  }

  role(key: RoleKey): RoleDefinition | undefined {
    const role = this.rolesByKey.get(key);
    return role ? copyRoleDefinition(role) : undefined;
  }

  groups(): readonly RoleCapabilityGroup[] {
    return this.orderedGroups.map(copyGroup);
  }

  capabilities(scope?: RoleScopeType): readonly RoleCapability[] {
    return [...this.capabilitiesByKey.values()]
      .filter((capability) => !scope || capability.scopes.includes(scope))
      .sort((left, right) => left.key.localeCompare(right.key))
      .map(copyCapability);
  }

  capability(key: string): RoleCapability | undefined {
    const capability = this.capabilitiesByKey.get(key);
    return capability ? copyCapability(capability) : undefined;
  }

  defaultAllowed(role: RoleKey, capabilityKey: string, action: RoleAction): boolean {
    const capability = this.capabilitiesByKey.get(capabilityKey);
    return capability?.defaults?.[role]?.includes(action) ?? false;
  }

  roleLineage(role: RoleKey): readonly RoleKey[] {
    const hierarchy: RoleKey[] = [
      PROTECTED_ROLE_KEYS.platformAdmin,
      PROTECTED_ROLE_KEYS.networkAdmin,
      PROTECTED_ROLE_KEYS.admin,
      PROTECTED_ROLE_KEYS.user,
      PROTECTED_ROLE_KEYS.guest,
    ];
    const position = hierarchy.indexOf(role);
    return position < 0 ? [] : hierarchy.slice(position);
  }

  private add(contribution: RoleCapabilityContribution): void {
    const owner = contribution.owner.trim();
    if (owner !== contribution.owner || owner.length > 160 || !REGISTRY_KEY_PATTERN.test(owner)) {
      throw invalidRegistry(`Role capability contribution has invalid owner "${contribution.owner}".`);
    }
    const groups = contribution.groups ?? [];
    const capabilities = contribution.capabilities ?? [];
    if (
      groups.length > MAX_GROUPS_PER_CONTRIBUTION ||
      capabilities.length > MAX_CAPABILITIES_PER_CONTRIBUTION
    ) {
      throw invalidRegistry(`Role capability contribution "${owner}" exceeds its bounded size.`);
    }
    const namespace = `${owner}.`;
    for (const group of groups) {
      validateDefinition(group.key, group.name, group.description);
      if (!group.key.startsWith(namespace)) {
        throw invalidRegistry(`Capability group "${group.key}" must use owner namespace "${namespace}".`);
      }
      if (this.groupsByKey.has(group.key)) {
        throw invalidRegistry(`Duplicate capability group "${group.key}".`);
      }
      const stored = copyGroup(group);
      this.groupsByKey.set(stored.key, stored);
      this.orderedGroups.push(stored);
    }
    for (const capability of capabilities) {
      validateDefinition(capability.key, capability.name, capability.description);
      if (
        !capability.key.startsWith(namespace) ||
        !capability.groupKey.startsWith(namespace) ||
        !REGISTRY_KEY_PATTERN.test(capability.groupKey)
      ) {
        throw invalidRegistry(`Capability "${capability.key}" requires a grouped namespaced key.`);
      }
      if (this.capabilitiesByKey.has(capability.key)) {
        throw invalidRegistry(`Duplicate capability "${capability.key}".`);
      }
      validateCapability(capability);
      this.capabilitiesByKey.set(capability.key, copyCapability(capability));
    }
  }
}

export function coreRoleCapabilityContribution(): RoleCapabilityContribution {
  const site: readonly RoleScopeType[] = ['site'];
  const networkAndSite: readonly RoleScopeType[] = ['network', 'site'];
  const everyScope: readonly RoleScopeType[] = ['platform', 'network', 'site'];
  const user = PROTECTED_ROLE_KEYS.user;
  return {
    owner: 'core',
    groups: [
      { key: 'core.content', name: 'Content', description: 'Publishing and media capabilities.', order: 100 },
      { key: 'core.people', name: 'People', description: 'Directory and personal information capabilities.', order: 200 },
      { key: 'core.system', name: 'Administration', description: 'Configuration and administration capabilities.', order: 300 },
    ],
    capabilities: [
      capability('core.posts', 'core.content', 'Posts', 'Create and manage posts.', site, publishingActions(), { [user]: ['read_own', 'read_others'] }),
      capability('core.pages', 'core.content', 'Pages', 'Create and manage pages.', site, publishingActions(), { [user]: ['read_own', 'read_others'] }),
      capability('core.comments', 'core.content', 'Comments', 'Participate in conversations and moderate comments.', site,
        actions('read', 'create', 'edit_own', 'edit_others', 'moderate', 'delete', 'manage_meta', 'react', 'subscribe'),
        { [user]: ['create', 'edit_own', 'react', 'subscribe'] }),
      capability('core.taxonomy', 'core.content', 'Categories and tags', 'Organize posts with Network categories and tags.', site, actions('view', 'manage'), { [user]: ['view'] }),
      capability('core.assets', 'core.content', 'Media and files', 'Upload and manage Site images and files.', site, actions('view', 'upload', 'edit', 'delete')),
      capability('core.directory', 'core.people', 'Member directory', 'View and manage the member directory.', networkAndSite, actions('view', 'manage'), { [user]: ['view'] }),
      capability('core.settings', 'core.system', 'Settings', 'Manage configuration for the current scope.', everyScope, actions('view', 'manage')),
      capability('core.roles', 'core.system', 'Roles', 'Manage role capability policy.', everyScope, actions('view', 'manage')),
      capability('core.sites', 'core.system', 'Sites', 'Manage Sites in the current Network.', ['network'], actions('view', 'create', 'edit', 'delete')),
      capability('core.networks', 'core.system', 'Networks', 'Manage Networks across the Platform.', ['platform'], actions('view', 'create', 'edit', 'delete')),
      capability('core.network-subscriptions', 'core.system', 'Network subscriptions', 'Manage organization plans and Network subscription lifecycle.', ['platform', 'network'], actions('view', 'manage')),
      capability('core.plugins', 'core.system', 'Plugins', 'Manage Plugins for the current scope.', everyScope, actions('view', 'manage')),
      capability('core.themes', 'core.system', 'Themes', 'Manage Themes for the current scope.', everyScope, actions('view', 'manage')),
      capability('core.languages', 'core.system', 'Languages', 'Manage Languages for the current scope.', everyScope, actions('view', 'manage')),
      capability('core.database', 'core.system', 'Database', 'Inspect Platform database diagnostics.', ['platform'], actions('view')),
    ],
  };
}

export function validRoleAction(action: RoleAction): boolean {
  return action.length <= 80 && ACTION_KEY_PATTERN.test(action);
}

function coreRoleDefinitions(): readonly RoleDefinition[] {
  return [
    { key: PROTECTED_ROLE_KEYS.platformAdmin, name: 'Platform Admin', description: 'Reserved Platform administration authority.', reserved: true, hidden: true },
    { key: PROTECTED_ROLE_KEYS.networkAdmin, name: 'Network Admin', description: 'Reserved Network administration authority.', reserved: true, hidden: true },
    { key: PROTECTED_ROLE_KEYS.admin, name: 'Administrator', description: 'Full administration authority for the current surface.', reserved: true, hidden: false },
    { key: PROTECTED_ROLE_KEYS.user, name: 'User', description: 'Standard signed-in access.', reserved: false, hidden: false },
    { key: PROTECTED_ROLE_KEYS.guest, name: 'Guest', description: 'Default policy for temporary Site access; guest sessions are not enabled yet.', reserved: false, hidden: false },
  ];
}

function actions(...keys: readonly RoleAction[]): readonly RoleActionDefinition[] {
  return keys.map((key, order) => ({ key, name: actionName(key), order }));
}

function publishingActions(): readonly RoleActionDefinition[] {
  return actions('read_own', 'read_others', 'read_private', 'create', 'edit_own', 'edit_others', 'delete_own', 'delete_others', 'publish');
}

function actionName(key: string): string {
  const words = key.replaceAll('_', ' ');
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

function capability(
  key: string,
  groupKey: string,
  name: string,
  description: string,
  scopes: readonly RoleScopeType[],
  definitions: readonly RoleActionDefinition[],
  defaults: Readonly<Partial<Record<RoleKey, readonly RoleAction[]>>> = {},
): RoleCapability {
  return { key, groupKey, name, description, scopes, actions: definitions, defaults };
}

function validateDefinition(key: string, name: string, description: string): void {
  if (key.length > 160 || !REGISTRY_KEY_PATTERN.test(key)) {
    throw invalidRegistry(`Invalid role capability registry key "${key}".`);
  }
  if (
    !name ||
    name !== name.trim() ||
    codePointLength(name) > 120 ||
    description !== description.trim() ||
    codePointLength(description) > 500
  ) {
    throw invalidRegistry(`Definition "${key}" has invalid display text.`);
  }
}

function validateCapability(capability: RoleCapability): void {
  if (!capability.actions.length || capability.actions.length > MAX_ACTIONS_PER_CAPABILITY) {
    throw invalidRegistry(`Capability "${capability.key}" requires one to 100 actions.`);
  }
  const actionKeys = new Set<RoleAction>();
  for (const action of capability.actions) {
    if (
      !validRoleAction(action.key) ||
      actionKeys.has(action.key) ||
      !action.name ||
      action.name !== action.name.trim() ||
      codePointLength(action.name) > 120 ||
      (action.description ?? '') !== (action.description ?? '').trim() ||
      codePointLength(action.description ?? '') > 500
    ) {
      throw invalidRegistry(`Capability "${capability.key}" has invalid action "${action.key}".`);
    }
    actionKeys.add(action.key);
  }
  const scopes = new Set(capability.scopes);
  if (!scopes.size || scopes.size !== capability.scopes.length || scopes.size > 3) {
    throw invalidRegistry(`Capability "${capability.key}" has invalid or repeated scopes.`);
  }
  for (const scope of scopes) {
    if (!['platform', 'network', 'site'].includes(scope)) {
      throw invalidRegistry(`Capability "${capability.key}" has invalid scope "${scope}".`);
    }
  }
  for (const [role, defaults] of Object.entries(capability.defaults ?? {})) {
    if (role !== PROTECTED_ROLE_KEYS.user && role !== PROTECTED_ROLE_KEYS.guest) {
      throw invalidRegistry(`Capability "${capability.key}" defines defaults for reserved role "${role}".`);
    }
    const seen = new Set<RoleAction>();
    for (const action of defaults ?? []) {
      if (!actionKeys.has(action) || seen.has(action)) {
        throw invalidRegistry(`Capability "${capability.key}" has invalid or repeated default action "${action}".`);
      }
      seen.add(action);
    }
  }
}

function copyRoleDefinition(role: RoleDefinition): RoleDefinition {
  return { ...role };
}

function copyGroup(group: RoleCapabilityGroup): RoleCapabilityGroup {
  return { ...group };
}

function copyCapability(capability: RoleCapability): RoleCapability {
  const defaults: Partial<Record<RoleKey, readonly RoleAction[]>> = {};
  for (const [role, roleActions] of Object.entries(capability.defaults ?? {})) {
    defaults[role] = [...(roleActions ?? [])];
  }
  return {
    ...capability,
    scopes: [...capability.scopes],
    actions: capability.actions.map((action) => ({ ...action })),
    defaults,
  };
}

function codePointLength(value: string): number {
  return [...value].length;
}

function invalidRegistry(message: string): InvalidRoleAuthorizationInputError {
  return new InvalidRoleAuthorizationInputError(message);
}
