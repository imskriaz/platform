import type {
  AdminPackage,
  AdminPackagePage,
  AdminRole,
  AdminRolePage,
  CreateAdminRoleInput,
  PackageScope,
  UpdateAdminPackageStateInput,
  UpdateAdminRoleInput,
} from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleActor, RoleCapability, RoleScope, StoredRoleDefinition, StoredRoleOverride } from '../roles/types.ts';

export type { AdminPackage, AdminPackagePage, AdminRole, AdminRolePage, CreateAdminRoleInput, PackageScope, UpdateAdminPackageStateInput, UpdateAdminRoleInput };

export type AdminScope = RoleScope;

export type AdminActor = RoleActor;

export type AdminRequestContext = {
  tenant: TenantContext;
  actor: AdminActor;
  transactionContext?: TransactionContext;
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

export type PackageManifest = {
  key: string;
  type: 'module' | 'theme' | 'language';
  name: string;
  summary: string;
  version: string;
  hostApi: number;
  allowedScopes: readonly ('platform' | 'network' | 'site')[];
  dependencies?: readonly { key: string; version: string }[];
  language?: { locale: string; pathSegment: string };
};

export type PackageLifecycleRow = {
  networkId: string | null;
  siteId: string | null;
  /** Root-to-leaf position for Network rows returned for a descendant scope. */
  networkDepth?: number;
  packageKey: string;
  packageType: string;
  status: 'enabled' | 'disabled';
  updatedAt?: string;
};

export type PackageStateChange = {
  scope: AdminScope;
  packageKey: string;
  packageType: PackageManifest['type'];
  desiredState: 'inherit' | 'enabled' | 'disabled';
};

export type PackageRepository = {
  list(scope: AdminScope, context: AdminRequestContext): Promise<readonly PackageLifecycleRow[]>;
  replaceStates(
    requestedScope: AdminScope,
    changes: readonly PackageStateChange[],
    revision: string,
    expectedRows: readonly PackageLifecycleRow[],
    context: AdminRequestContext,
  ): Promise<void>;
};

export type PackageCatalog = {
  manifests(): readonly PackageManifest[];
};

export type TransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;
