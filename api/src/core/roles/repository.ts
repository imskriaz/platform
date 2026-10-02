import type { PoolClient } from 'pg';
import type { InstalledPluginContributions } from '../plugins/contributions.ts';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { InvalidRoleScopeError, RolePolicyLimitError } from './errors.ts';
import {
  type RoleActor,
  type RoleKey,
  type RolePolicyReader,
  type RolePolicyReadRequest,
  type RolePolicyStore,
  type RoleScope,
  type StoredRoleDefinition,
  type StoredRoleOverride,
} from './types.ts';

const MAX_DEFINITION_ROWS = 10_000;
const MAX_OVERRIDE_ROWS = 10_000;

type QueryClient = Pick<PoolClient, 'query'>;
export type RoleTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

type DefinitionRow = {
  scope_type: RoleScope['scopeType'];
  network_id: string;
  site_id: string;
  role_key: string;
  definition_state: StoredRoleDefinition['state'];
  base_role_key: string;
  is_default: boolean;
  plugin_owner: string | null;
};

type OverrideRow = {
  scope_type: RoleScope['scopeType'];
  network_id: string;
  site_id: string;
  role_key: string;
  capability_key: string;
  capability_action: string;
  effect: boolean;
};

export class PostgreSQLRolePolicyStore implements RolePolicyStore {
  private readonly transactionRunner: RoleTransactionRunner;
  private readonly contributions?: InstalledPluginContributions;

  constructor(transactionRunner: RoleTransactionRunner = withTransaction, contributions?: InstalledPluginContributions) {
    this.transactionRunner = transactionRunner;
    this.contributions = contributions;
  }

  async read<T>(
    request: RolePolicyReadRequest,
    operation: (reader: RolePolicyReader) => Promise<T>,
  ): Promise<T> {
    if (request.client) {
      await validateStoredScope(request.client, request.scope);
      return operation(new PostgreSQLRolePolicyReader(request.client, request.actor, request.scope, this.contributions));
    }
    const context = roleTransactionContext(
      request.actor,
      request.scope,
      request.transactionContext,
    );
    return this.transactionRunner(context, async (client) => {
      await validateStoredScope(client, request.scope);
      return operation(new PostgreSQLRolePolicyReader(client, request.actor, request.scope, this.contributions));
    });
  }
}

export function roleTransactionContext(
  actor: RoleActor,
  scope: RoleScope,
  base: TransactionContext = {},
): TransactionContext {
  return {
    ...base,
    networkId: !actor.platformAdmin && actor.networkId ? actor.networkId : scope.networkId,
    siteId: scope.siteId,
    userId: actor.userId,
    platformAdmin: actor.platformAdmin ?? false,
    networkAdmin: actor.networkAdmin ?? false,
    siteAdmin: actor.siteAdmin ?? false,
  };
}

class PostgreSQLRolePolicyReader implements RolePolicyReader {
  private readonly client: PoolClient;
  private readonly actor: RoleActor;
  private readonly scope: RoleScope;
  private readonly contributions?: InstalledPluginContributions;

  constructor(client: PoolClient, actor: RoleActor, scope: RoleScope, contributions?: InstalledPluginContributions) {
    this.client = client;
    this.actor = actor;
    this.scope = scope;
    this.contributions = contributions;
  }

  async assignedRole(): Promise<RoleKey | undefined> {
    const result = await this.client.query<{ role_key: string }>(`
      SELECT role.role_key
      FROM role_assignments AS assignment
      JOIN roles AS role ON role.id = assignment.role_id
      LEFT JOIN network_ancestor_chain($2::BIGINT) AS ancestor
        ON assignment.scope_type = 'network'
       AND assignment.network_id = ancestor.network_id
      WHERE assignment.user_id = $1::BIGINT
        AND (
          assignment.assignment_source = 'manual'
          OR EXISTS (
            SELECT 1
            FROM user_memberships AS source_membership
            WHERE source_membership.id = assignment.source_user_membership_id
              AND source_membership.network_id = assignment.network_id
              AND source_membership.user_id = assignment.user_id
              AND source_membership.status = 'active'
              AND source_membership.started_at <= NOW()
              AND (source_membership.expires_at IS NULL OR source_membership.expires_at > NOW())
          )
        )
        AND (
          (
            assignment.scope_type = 'site'
            AND $4 = 'site'
            AND assignment.network_id = $2::BIGINT
            AND assignment.site_id = $3::BIGINT
          )
          OR (
            assignment.scope_type = 'network'
            AND ancestor.network_id IS NOT NULL
          )
        )
      ORDER BY CASE assignment.scope_type WHEN 'site' THEN 0 ELSE 1 END,
               ancestor.depth DESC NULLS LAST
      LIMIT 1
    `, [this.actor.userId, nullableId(this.scope.networkId), nullableId(this.scope.siteId), this.scope.scopeType]);
    return result.rows[0]?.role_key;
  }

  async definitions(): Promise<readonly StoredRoleDefinition[]> {
    const result = await this.client.query<DefinitionRow>(`
      SELECT role.scope_type,
             CASE
               WHEN role.scope_type = 'network' THEN COALESCE($1::TEXT, '')
               ELSE COALESCE(role.network_id::TEXT, '')
             END AS network_id,
             COALESCE(role.site_id::TEXT, '') AS site_id,
             role.role_key,
             role.plugin_owner,
             role.definition_state,
             COALESCE(role.base_role_key, '') AS base_role_key,
             role.is_default
      FROM roles AS role
      LEFT JOIN network_ancestor_chain($1::BIGINT) AS ancestor
        ON role.scope_type = 'network'
       AND role.network_id = ancestor.network_id
      WHERE role.scope_type = 'platform'
         OR (
           role.scope_type = 'network'
           AND role.site_id IS NULL
           AND ancestor.network_id IS NOT NULL
         )
         OR (
           role.scope_type = 'site'
           AND role.network_id = $1::BIGINT
           AND role.site_id = $2::BIGINT
         )
      ORDER BY CASE role.scope_type WHEN 'platform' THEN 0 WHEN 'network' THEN 1 ELSE 2 END,
               ancestor.depth NULLS LAST,
               role.role_key
      LIMIT 10001
    `, [nullableId(this.scope.networkId), nullableId(this.scope.siteId)]);
    if (result.rows.length > MAX_DEFINITION_ROWS) {
      throw new RolePolicyLimitError('Role definition row limit exceeded.');
    }
    const rows = result.rows.map((row): StoredRoleDefinition => ({
      scope: scopeFromRow(row),
      roleKey: row.role_key,
      state: row.definition_state,
      ...(row.base_role_key ? { baseRoleKey: row.base_role_key } : {}),
      default: row.is_default,
      ...(row.plugin_owner ? { pluginOwner: row.plugin_owner } : {}),
    }));
    return this.contributions ? this.contributions.effectiveRoles(this.scope, this.client, rows) : rows.filter((row) => !row.pluginOwner);
  }

  async overrides(roleKeys: readonly RoleKey[]): Promise<readonly StoredRoleOverride[]> {
    if (!roleKeys.length) return [];
    const result = await this.client.query<OverrideRow>(`
      SELECT role.scope_type,
             CASE
               WHEN role.scope_type = 'network' THEN COALESCE($2::TEXT, '')
               ELSE COALESCE(role.network_id::TEXT, '')
             END AS network_id,
             COALESCE(role.site_id::TEXT, '') AS site_id,
             role.role_key,
             decision.capability_key,
             decision.capability_action,
             decision.effect
      FROM roles AS role
      JOIN role_capabilities AS decision ON decision.role_id = role.id
      LEFT JOIN network_ancestor_chain($2::BIGINT) AS ancestor
        ON role.scope_type = 'network'
       AND role.network_id = ancestor.network_id
      WHERE role.role_key = ANY($1::TEXT[])
        AND (
          role.scope_type = 'platform'
          OR (
            role.scope_type = 'network'
           AND role.site_id IS NULL
            AND ancestor.network_id IS NOT NULL
          )
          OR (
            role.scope_type = 'site'
            AND role.network_id = $2::BIGINT
            AND role.site_id = $3::BIGINT
          )
        )
      ORDER BY role.role_key,
               CASE role.scope_type WHEN 'platform' THEN 0 WHEN 'network' THEN 1 ELSE 2 END,
               ancestor.depth NULLS LAST,
               decision.capability_key,
               decision.capability_action
      LIMIT 10001
    `, [[...roleKeys], nullableId(this.scope.networkId), nullableId(this.scope.siteId)]);
    if (result.rows.length > MAX_OVERRIDE_ROWS) {
      throw new RolePolicyLimitError('Role override row limit exceeded.');
    }
    return result.rows.map((row) => ({
      scope: scopeFromRow(row),
      roleKey: row.role_key,
      capabilityKey: row.capability_key,
      action: row.capability_action,
      effect: row.effect,
    }));
  }
}

async function validateStoredScope(client: QueryClient, scope: RoleScope): Promise<void> {
  if (scope.scopeType === 'platform') return;
  const result = scope.scopeType === 'network'
    ? await client.query<{ exists: boolean }>(
        'SELECT EXISTS (SELECT 1 FROM networks WHERE id = $1::BIGINT) AS exists',
        [scope.networkId],
      )
    : await client.query<{ exists: boolean }>(
        'SELECT EXISTS (SELECT 1 FROM sites WHERE network_id = $1::BIGINT AND id = $2::BIGINT) AS exists',
        [scope.networkId, scope.siteId],
      );
  if (!result.rows[0]?.exists) throw new InvalidRoleScopeError();
}

function scopeFromRow(row: { scope_type: RoleScope['scopeType']; network_id: string; site_id: string }): RoleScope {
  return {
    scopeType: row.scope_type,
    ...(row.network_id ? { networkId: row.network_id } : {}),
    ...(row.site_id ? { siteId: row.site_id } : {}),
  };
}

function nullableId(value: string | undefined): string | null {
  return value || null;
}
