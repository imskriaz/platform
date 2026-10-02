import {
  ForbiddenRoleScopeError,
  InvalidRoleAuthorizationInputError,
} from './errors.ts';
import { RoleCapabilityRegistry, validRoleAction } from './registry.ts';
import {
  PROTECTED_ROLE_KEYS,
  type RoleAction,
  type RoleActor,
  type RoleKey,
  type RolePolicyReader,
  type RolePolicyStore,
  type RoleScope,
  type StoredRoleDefinition,
  type StoredRoleOverride,
} from './types.ts';
import type { TransactionContext } from '../../database/pool.ts';
import type { PoolClient } from 'pg';

type EffectiveRoleDefinition = {
  key: RoleKey;
  baseRoleKey?: RoleKey;
  default: boolean;
  reserved: boolean;
  pluginOwner?: string;
};

export class RoleAuthorizationService {
  private readonly registry: RoleCapabilityRegistry;
  private readonly store: RolePolicyStore;

  constructor(registry: RoleCapabilityRegistry, store: RolePolicyStore) {
    this.registry = registry;
    this.store = store;
  }

  async allowed(
    actor: RoleActor,
    scope: RoleScope,
    capabilityKey: string,
    action: RoleAction,
    transactionContext?: TransactionContext,
    client?: PoolClient,
  ): Promise<boolean> {
    validateAuthorizationInput(actor, scope, action);
    const capability = this.registry.capability(capabilityKey);
    if (!capability || !capability.scopes.includes(scope.scopeType)) return false;
    if (!capability.actions.some((definition) => definition.key === action)) return false;

    if (actor.platformAdmin) return true;
    if (actor.networkAdmin) {
      if (!actor.networkId || actor.networkId !== scope.networkId || scope.scopeType === 'platform') {
        throw new ForbiddenRoleScopeError();
      }
      return true;
    }

    return this.store.read(
      { actor, scope, ...(transactionContext ? { transactionContext } : {}), ...(client ? { client } : {}) },
      async (reader) => this.evaluateStoredPolicy(reader, actor.roleKey, scope, capabilityKey, action),
    );
  }

  async audienceRoleKeys(
    actor: RoleActor,
    scope: RoleScope,
    transactionContext?: TransactionContext,
    client?: PoolClient,
  ): Promise<readonly RoleKey[]> {
    validateActorAndScope(actor, scope);
    if (actor.platformAdmin) return this.registry.roleLineage(PROTECTED_ROLE_KEYS.platformAdmin);
    if (actor.networkAdmin) {
      if (!actor.networkId || actor.networkId !== scope.networkId || scope.scopeType === 'platform') {
        throw new ForbiddenRoleScopeError();
      }
      return this.registry.roleLineage(PROTECTED_ROLE_KEYS.networkAdmin);
    }
    return this.store.read(
      {
        actor,
        scope,
        ...(transactionContext ? { transactionContext } : {}),
        ...(client ? { client } : {}),
      },
      async (reader) => {
        const assignedRoleKey = actor.roleKey || (await reader.assignedRole());
        const definitions = effectiveRoleDefinitions(await reader.definitions(), scope);
        const roleKey = assignedRoleKey || defaultRoleKey(definitions);
        const definition = roleKey ? definitions.get(roleKey) : undefined;
        return definition ? definitionLineage(this.registry, definition) : [];
      },
    );
  }

  private async evaluateStoredPolicy(
    reader: RolePolicyReader,
    explicitRoleKey: RoleKey | undefined,
    scope: RoleScope,
    capabilityKey: string,
    action: RoleAction,
  ): Promise<boolean> {
    const assignedRoleKey = explicitRoleKey || (await reader.assignedRole());
    const definitions = effectiveRoleDefinitions(await reader.definitions(), scope);
    const roleKey = assignedRoleKey || defaultRoleKey(definitions);
    if (!roleKey) return false;

    const definition = definitions.get(roleKey);
    if (!definition) return false;
    if (definition.reserved) {
      return roleKey === PROTECTED_ROLE_KEYS.admin && scope.scopeType === 'site';
    }

    const lineage = definitionLineage(this.registry, definition);
    const overrides = await reader.overrides(lineage);
    return this.resolveWithLineage(scope, lineage, capabilityKey, action, overrides);
  }

  private resolveWithLineage(
    scope: RoleScope,
    lineage: readonly RoleKey[],
    capabilityKey: string,
    action: RoleAction,
    overrides: readonly StoredRoleOverride[],
  ): boolean {
    for (const roleKey of lineage) {
      if (this.resolveDirect(scope, roleKey, capabilityKey, action, overrides)) return true;
    }
    return false;
  }

  private resolveDirect(
    scope: RoleScope,
    roleKey: RoleKey,
    capabilityKey: string,
    action: RoleAction,
    overrides: readonly StoredRoleOverride[],
  ): boolean {
    let allowed = this.registry.defaultAllowed(roleKey, capabilityKey, action);
    for (const candidateScope of resolutionScopes(scope)) {
      for (const override of overrides) {
        if (
          override.roleKey === roleKey &&
          sameScope(override.scope, candidateScope) &&
          override.capabilityKey === capabilityKey &&
          override.action === action
        ) {
          allowed = override.effect;
        }
      }
    }
    return allowed;
  }
}

export function validRoleScope(scope: RoleScope): boolean {
  if (scope.scopeType === 'platform') return !scope.networkId && !scope.siteId;
  if (scope.scopeType === 'network') return positiveId(scope.networkId) && !scope.siteId;
  if (scope.scopeType === 'site') return positiveId(scope.networkId) && positiveId(scope.siteId);
  return false;
}

export function resolutionScopes(scope: RoleScope): readonly RoleScope[] {
  const scopes: RoleScope[] = [{ scopeType: 'platform' }];
  if (scope.scopeType === 'network' || scope.scopeType === 'site') {
    scopes.push({ scopeType: 'network', networkId: scope.networkId });
  }
  if (scope.scopeType === 'site') scopes.push({ ...scope });
  return scopes;
}

function validateAuthorizationInput(actor: RoleActor, scope: RoleScope, action: RoleAction): void {
  if (!validRoleAction(action)) {
    throw new InvalidRoleAuthorizationInputError();
  }
  validateActorAndScope(actor, scope);
}

function validateActorAndScope(actor: RoleActor, scope: RoleScope): void {
  if (!positiveId(actor.userId) || !validRoleScope(scope)) {
    throw new InvalidRoleAuthorizationInputError();
  }
}

function effectiveRoleDefinitions(
  rows: readonly StoredRoleDefinition[],
  scope: RoleScope,
): ReadonlyMap<RoleKey, EffectiveRoleDefinition> {
  const definitions = new Map<RoleKey, EffectiveRoleDefinition>();
  definitions.set(PROTECTED_ROLE_KEYS.admin, {
    key: PROTECTED_ROLE_KEYS.admin,
    default: false,
    reserved: true,
  });
  let effectiveDefaultRoleKey: RoleKey | undefined;

  const orderedRows = rows
    .filter((row) => resolutionScopes(scope).some((candidate) => sameScope(row.scope, candidate)))
    .map((row, index) => ({ row, index }))
    .sort((left, right) => scopeRank(left.row.scope) - scopeRank(right.row.scope) || left.index - right.index);
  for (const { row } of orderedRows) {
    if (row.roleKey === PROTECTED_ROLE_KEYS.admin) continue;
    if (row.state === 'deleted') {
      definitions.delete(row.roleKey);
    } else if (row.state === 'defined') {
      definitions.set(row.roleKey, {
        key: row.roleKey,
        baseRoleKey: row.baseRoleKey,
        default: false,
        reserved: false,
        ...(row.pluginOwner ? { pluginOwner: row.pluginOwner } : {}),
      });
      // Rows arrive Platform, root Network to child Network, then Site. A
      // narrower scope that declares a default replaces the broader default;
      // ordinary role redefinitions do not cancel inherited default policy.
      if (row.default) effectiveDefaultRoleKey = row.roleKey;
    }
  }
  const effectiveDefault = effectiveDefaultRoleKey === undefined
    ? undefined
    : definitions.get(effectiveDefaultRoleKey);
  if (effectiveDefault && !effectiveDefault.reserved) {
    definitions.set(effectiveDefault.key, { ...effectiveDefault, default: true });
  }
  return definitions;
}

function defaultRoleKey(definitions: ReadonlyMap<RoleKey, EffectiveRoleDefinition>): RoleKey | undefined {
  return [...definitions.values()].find((definition) => definition.default && !definition.reserved)?.key;
}

function definitionLineage(
  registry: RoleCapabilityRegistry,
  definition: EffectiveRoleDefinition,
): readonly RoleKey[] {
  if (definition.pluginOwner) return [definition.key];
  if (definition.baseRoleKey) {
    return [definition.key, ...registry.roleLineage(definition.baseRoleKey)];
  }
  if (registry.roleLineage(definition.key).length) return [definition.key];
  if (definition.key.startsWith('custom.')) return [definition.key];
  return [];
}

function sameScope(left: RoleScope, right: RoleScope): boolean {
  return (
    left.scopeType === right.scopeType &&
    (left.networkId ?? '') === (right.networkId ?? '') &&
    (left.siteId ?? '') === (right.siteId ?? '')
  );
}

function scopeRank(scope: RoleScope): number {
  if (scope.scopeType === 'platform') return 0;
  if (scope.scopeType === 'network') return 1;
  return 2;
}

function positiveId(value: string | undefined): boolean {
  return Boolean(value && /^[1-9][0-9]*$/u.test(value));
}
