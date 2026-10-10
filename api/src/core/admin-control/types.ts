import type {
  AdminRole,
  AdminRolePage,
  CreateAdminRoleInput,
  UpdateAdminRoleInput,
} from '@platform/api-client';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleActor, RoleScope, StoredRoleDefinition, StoredRoleOverride } from '../roles/types.ts';
import type { DiagnosticLogger } from '../observability/logging.ts';

export type { AdminRole, AdminRolePage, CreateAdminRoleInput, UpdateAdminRoleInput };

export type AdminScope = RoleScope;

export type AdminActor = RoleActor;

export type AdminRequestContext = {
  tenant: TenantContext;
  actor: AdminActor;
  transactionContext?: TransactionContext;
  requestId?: string;
  deadlineAt?: number;
  signal?: AbortSignal;
  diagnostics?: Pick<DiagnosticLogger, 'record'>;
};

export type RoleAssignmentCount = {
  roleKey: string;
  count: number;
};

export type AdminRoleRepository = {
  read(scope: AdminScope, context: AdminRequestContext): Promise<{
    definitions: readonly StoredRoleDefinitionRow[];
    overrides: readonly StoredRoleOverride[];
    assignments: readonly RoleAssignmentCount[];
  }>;
  create(scope: AdminScope, key: string, input: CreateAdminRoleInput, context: AdminRequestContext): Promise<void>;
  replace(
    scope: AdminScope,
    key: string,
    input: UpdateAdminRoleInput,
    overrides: readonly StoredRoleOverride[],
    expected: RoleMutationSnapshot,
    context: AdminRequestContext,
  ): Promise<void>;
  delete(scope: AdminScope, key: string, context: AdminRequestContext): Promise<void>;
  deleteMany(scope: AdminScope, keys: readonly string[], context: AdminRequestContext): Promise<void>;
  assign(scope: AdminScope, roleKey: string, userIds: readonly string[], context: AdminRequestContext): Promise<void>;
};

export type RoleMutationSnapshot = {
  roleKeys: readonly string[];
  definitions: readonly StoredRoleDefinitionRow[];
  overrides: readonly StoredRoleOverride[];
};

export type StoredRoleDefinitionRow = StoredRoleDefinition & {
  name?: string;
  description?: string;
  assignmentCount?: number;
  updatedAt?: string;
};

export type TransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;
