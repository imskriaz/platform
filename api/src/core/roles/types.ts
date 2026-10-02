import type { TransactionContext } from '../../database/pool.ts';
import type { PoolClient } from 'pg';

export const ROLE_SCOPE_TYPES = ['platform', 'network', 'site'] as const;
export type RoleScopeType = (typeof ROLE_SCOPE_TYPES)[number];

export const PROTECTED_ROLE_KEYS = {
  platformAdmin: 'platform_admin',
  networkAdmin: 'network_admin',
  admin: 'admin',
  user: 'user',
  guest: 'guest',
} as const;

export type RoleKey = string;
export type RoleAction = string;

export type RoleScope = {
  scopeType: RoleScopeType;
  networkId?: string;
  siteId?: string;
};

export type RoleActor = {
  userId: string;
  networkId?: string;
  platformAdmin?: boolean;
  networkAdmin?: boolean;
  siteAdmin?: boolean;
  roleKey?: RoleKey;
};

export type RoleActionDefinition = {
  key: RoleAction;
  name: string;
  description?: string;
  order: number;
};

export type RoleDefinition = {
  key: RoleKey;
  name: string;
  description: string;
  reserved: boolean;
  hidden: boolean;
};

export type RoleCapabilityGroup = {
  key: string;
  name: string;
  description: string;
  order: number;
  textDomain?: string;
};

export type RoleCapability = {
  key: string;
  groupKey: string;
  name: string;
  description: string;
  scopes: readonly RoleScopeType[];
  actions: readonly RoleActionDefinition[];
  defaults?: Readonly<Partial<Record<RoleKey, readonly RoleAction[]>>>;
};

export type RoleCapabilityContribution = {
  owner: string;
  groups?: readonly RoleCapabilityGroup[];
  capabilities?: readonly RoleCapability[];
};

export type StoredRoleDefinition = {
  scope: RoleScope;
  roleKey: RoleKey;
  state: 'inherit' | 'defined' | 'deleted';
  baseRoleKey?: RoleKey;
  default: boolean;
  pluginOwner?: string;
  pluginVersion?: string;
  pluginGeneration?: string;
  pluginMaterialized?: boolean;
  textDomain?: string;
};

export type StoredRoleOverride = {
  scope: RoleScope;
  roleKey: RoleKey;
  capabilityKey: string;
  action: RoleAction;
  effect: boolean;
};

export type RolePolicyReadRequest = {
  actor: RoleActor;
  scope: RoleScope;
  transactionContext?: TransactionContext;
  client?: PoolClient;
};

export interface RolePolicyReader {
  assignedRole(): Promise<RoleKey | undefined>;
  definitions(): Promise<readonly StoredRoleDefinition[]>;
  overrides(roleKeys: readonly RoleKey[]): Promise<readonly StoredRoleOverride[]>;
}

export interface RolePolicyStore {
  read<T>(
    request: RolePolicyReadRequest,
    operation: (reader: RolePolicyReader) => Promise<T>,
  ): Promise<T>;
}
