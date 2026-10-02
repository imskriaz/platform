import type { PoolClient } from 'pg';
import type { InstalledPluginContributions } from '../plugins/contributions.ts';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { parseDatabaseCount } from '../pagination.ts';
import { AdminPolicyConflictError, AdminPolicyDependencyError, AdminPolicyInputError, AdminPolicyNotFoundError } from './errors.ts';
import type { AdminRequestContext, AdminRoleRepository, AdminScope, RoleMutationSnapshot, StoredRoleDefinitionRow, TransactionRunner } from './types.ts';
import type { CreateAdminRoleInput, UpdateAdminRoleInput } from '@platform/api-client';
import type { StoredRoleOverride } from '../roles/types.ts';
import { RoleAuthorizationService, RoleCapabilityRegistry, PostgreSQLRolePolicyStore } from '../roles/index.ts';
import { AdminPolicyForbiddenError } from './errors.ts';

type DefinitionRow = {
  scope_type: AdminScope['scopeType'];
  network_id: string | null;
  site_id: string | null;
  role_key: string;
  definition_state: StoredRoleDefinitionRow['state'];
  name: string | null;
  description: string | null;
  base_role_key: string | null;
  is_default: boolean;
  assignment_count: string;
  plugin_owner: string | null;
  plugin_materialized: boolean;
};
type OverrideRow = { scope_type: AdminScope['scopeType']; network_id: string | null; site_id: string | null; role_key: string; capability_key: string; capability_action: string; effect: boolean };
type AssignmentRow = { role_key: string; count: string };

export class PostgreSQLAdminRoleRepository implements AdminRoleRepository {
  private readonly runTransaction: TransactionRunner;
  private readonly contributions?: InstalledPluginContributions;
  private readonly authorization: RoleAuthorizationService;
  constructor(runTransaction: TransactionRunner = withTransaction, contributions?: InstalledPluginContributions, authorization?: RoleAuthorizationService) { this.runTransaction = runTransaction; this.contributions = contributions; this.authorization = authorization ?? new RoleAuthorizationService(new RoleCapabilityRegistry(), new PostgreSQLRolePolicyStore(undefined, contributions)); }

  async read(scope: AdminScope, context: AdminRequestContext) {
    return this.runTransaction(roleContext(scope, context), async (client) => {
      const definitions = await client.query<DefinitionRow>(`
          SELECT role.scope_type,
                 CASE WHEN role.scope_type='network' THEN $1::TEXT ELSE role.network_id::TEXT END AS network_id,
                 role.site_id::TEXT AS site_id,
                 role.role_key, role.definition_state, role.name, role.description, role.base_role_key,
                 role.plugin_owner,
                 (role.scope_type=$3 AND role.network_id IS NOT DISTINCT FROM $1::BIGINT AND role.site_id IS NOT DISTINCT FROM $2::BIGINT) AS plugin_materialized,
                 role.is_default,
                 (SELECT COUNT(*)::TEXT FROM role_assignments assignment WHERE assignment.role_id=role.id
                   AND (($3='platform')
                     OR ($3='network' AND EXISTS (
                       SELECT 1 FROM network_ancestor_chain($1::BIGINT) assignment_ancestor
                       WHERE assignment_ancestor.network_id=assignment.network_id
                     ))
                     OR ($3='site' AND assignment.network_id=$1::BIGINT AND assignment.site_id=$2::BIGINT))) AS assignment_count
          FROM roles role
          LEFT JOIN network_ancestor_chain($1::BIGINT) ancestor
            ON role.scope_type='network' AND ancestor.network_id=role.network_id
          WHERE role.scope_type='platform'
             OR (role.scope_type='network' AND ancestor.network_id IS NOT NULL)
             OR (role.scope_type='site' AND role.network_id=$1::BIGINT AND role.site_id=$2::BIGINT)
          ORDER BY role.role_key, CASE role.scope_type WHEN 'platform' THEN 0 WHEN 'network' THEN 1 ELSE 2 END,
                   ancestor.depth NULLS LAST
          LIMIT 10001`, [scope.networkId ?? null, scope.siteId ?? null, scope.scopeType]);
      const overrides = await client.query<OverrideRow>(`
          SELECT role.scope_type,
                 CASE WHEN role.scope_type='network' THEN $1::TEXT ELSE role.network_id::TEXT END AS network_id,
                 role.site_id::TEXT AS site_id,
                 role.role_key, decision.capability_key, decision.capability_action, decision.effect
          FROM roles role JOIN role_capabilities decision ON decision.role_id=role.id
          LEFT JOIN network_ancestor_chain($1::BIGINT) ancestor
            ON role.scope_type='network' AND ancestor.network_id=role.network_id
          WHERE role.scope_type='platform'
             OR (role.scope_type='network' AND ancestor.network_id IS NOT NULL)
             OR (role.scope_type='site' AND role.network_id=$1::BIGINT AND role.site_id=$2::BIGINT)
          ORDER BY role.role_key,
                   CASE role.scope_type WHEN 'platform' THEN 0 WHEN 'network' THEN 1 ELSE 2 END,
                   ancestor.depth NULLS LAST,
                   decision.capability_key, decision.capability_action
          LIMIT 100001`, [scope.networkId ?? null, scope.siteId ?? null]);
      const assignments = await client.query<AssignmentRow>(`
        SELECT role.role_key, COUNT(*)::TEXT AS count
        FROM role_assignments assignment
        JOIN roles role ON role.id=assignment.role_id
        LEFT JOIN network_ancestor_chain($2::BIGINT) ancestor
          ON assignment.scope_type='network' AND ancestor.network_id=assignment.network_id
        WHERE ($1='platform'
          OR ($1='network' AND ancestor.network_id IS NOT NULL)
          OR ($1='site' AND assignment.network_id=$2::BIGINT AND assignment.site_id=$3::BIGINT))
        GROUP BY role.role_key`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null]);
      if (definitions.rows.length > 10_000 || overrides.rows.length > 100_000) throw new Error('Role policy exceeds the supported limit.');
      const roleRows = definitions.rows.map((row) => ({ scope: rowScope(row), roleKey: row.role_key, state: row.definition_state, default: row.is_default, ...(row.plugin_owner ? { pluginOwner: row.plugin_owner, pluginMaterialized: row.plugin_materialized } : {}), ...(row.base_role_key ? { baseRoleKey: row.base_role_key } : {}), ...(row.name !== null ? { name: row.name } : {}), ...(row.description !== null ? { description: row.description } : {}), assignmentCount: parseDatabaseCount(row.assignment_count) }));
      return {
        definitions: this.contributions ? await this.contributions.effectiveRoles(scope, client, roleRows) : roleRows.filter((row) => !row.pluginOwner),
        overrides: overrides.rows.map((row) => ({ scope: rowScope(row), roleKey: row.role_key, capabilityKey: row.capability_key, action: row.capability_action, effect: row.effect })),
        assignments: assignments.rows.map((row) => ({ roleKey: row.role_key, count: parseDatabaseCount(row.count) })),
      };
    });
  }

  async create(scope: AdminScope, key: string, input: CreateAdminRoleInput, context: AdminRequestContext): Promise<void> {
    await this.runTransaction(roleContext(scope, context), async (client) => {
      await this.lockManagedMutation(client, scope, context);
      await lockRoleHierarchy(client, scope, false);
      if (input.is_default) {
        await client.query(`UPDATE roles SET is_default=FALSE WHERE scope_type=$1 AND network_id IS NOT DISTINCT FROM $2::BIGINT AND site_id IS NOT DISTINCT FROM $3::BIGINT AND definition_state='defined'`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null]);
      }
      const result = await client.query(`INSERT INTO roles(scope_type,network_id,site_id,role_key,definition_state,name,description,base_role_key,is_default) VALUES($1,$2::BIGINT,$3::BIGINT,$4,'defined',$5,$6,$7,$8) ON CONFLICT DO NOTHING`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, key, input.name, input.description, input.base_role_key, input.is_default]);
      if (result.rowCount !== 1) throw new AdminPolicyConflictError('The role already exists.');
    });
  }

  async replace(
    scope: AdminScope,
    key: string,
    input: UpdateAdminRoleInput,
    overrides: readonly StoredRoleOverride[],
    expected: RoleMutationSnapshot,
    context: AdminRequestContext,
  ): Promise<void> {
    await this.runTransaction(roleContext(scope, context), async (client) => {
      await this.lockManagedMutation(client, scope, context);
      const declaredRole = this.contributions?.roleOwner(key) ? (await this.contributions.roles(scope, client)).find((role) => role.roleKey === key) : undefined;
      if (this.contributions?.roleOwner(key) && !declaredRole) throw new AdminPolicyNotFoundError('The role is not available.');
      if (declaredRole && (input.is_default || input.base_role_key !== null || input.name !== declaredRole.name || input.description !== declaredRole.description)) throw new AdminPolicyInputError('The Plugin role declaration cannot be changed.');
      await lockRoleHierarchy(client, scope, false);
      let locked = await readRoleMutationSnapshot(client, scope, key, expected.roleKeys);
      if (this.contributions) locked = { ...locked, definitions: (await this.contributions.effectiveRoles(scope, client, locked.definitions)).filter((role) => role.roleKey === key) };
      if (!sameRoleMutationSnapshot(locked, expected)) throw new AdminPolicyConflictError();
      const current = await client.query<{ id: string; updated_at: Date }>(`SELECT id::TEXT AS id, updated_at FROM roles WHERE scope_type=$1 AND network_id IS NOT DISTINCT FROM $2::BIGINT AND site_id IS NOT DISTINCT FROM $3::BIGINT AND role_key=$4 FOR UPDATE`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, key]);
      if (input.is_default) {
        await client.query(`UPDATE roles SET is_default=FALSE WHERE scope_type=$1 AND network_id IS NOT DISTINCT FROM $2::BIGINT AND site_id IS NOT DISTINCT FROM $3::BIGINT AND definition_state='defined' AND ($4::BIGINT IS NULL OR id<>$4::BIGINT)`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, current.rows[0]?.id ?? null]);
      }
      const roleId = current.rows[0]
        ? (await client.query<{ id: string }>(`
            UPDATE roles
            SET name=$3, description=$4, base_role_key=$5, is_default=$6, definition_state='defined'
            WHERE id=$1::BIGINT AND updated_at=$2
            RETURNING id::TEXT AS id`, [current.rows[0].id, current.rows[0].updated_at,
          declaredRole ? null : input.name, declaredRole ? null : input.description, input.base_role_key, input.is_default])).rows[0]?.id
        : (await client.query<{ id: string }>(`
            INSERT INTO roles (
              scope_type, network_id, site_id, role_key, definition_state,
              name, description, base_role_key, is_default, plugin_owner
            ) VALUES ($1,$2::BIGINT,$3::BIGINT,$4,'defined',$5,$6,$7,$8,$9)
            RETURNING id::TEXT AS id`, [scope.scopeType, scope.networkId ?? null,
          scope.siteId ?? null, key, declaredRole ? null : input.name, declaredRole ? null : input.description,
          input.base_role_key, input.is_default, declaredRole?.pluginOwner ?? null])).rows[0]?.id;
      if (!roleId) throw new AdminPolicyConflictError();
      await client.query('DELETE FROM role_capabilities WHERE role_id=$1::BIGINT', [roleId]);
      for (const override of overrides) await client.query('INSERT INTO role_capabilities(role_id,capability_key,capability_action,effect) VALUES($1::BIGINT,$2,$3,$4)', [roleId, override.capabilityKey, override.action, override.effect]);
    });
  }

  async delete(scope: AdminScope, key: string, context: AdminRequestContext): Promise<void> {
    await this.runTransaction(roleContext(scope, context), async (client) => {
      await this.lockManagedMutation(client, scope, context);
      const owned = this.contributions?.roleOwner(key);
      if (owned && !(await this.contributions!.roles(scope, client)).some((role) => role.roleKey === key)) throw new AdminPolicyNotFoundError();
      await lockRoleHierarchy(client, scope, false);
      const deletion = await inspectRoleDeletion(client, scope, key);
      if (owned) await client.query('DELETE FROM roles WHERE id=$1::BIGINT AND plugin_owner=$2', [deletion.exactId, owned]);
      else await writeRoleTombstone(client, scope, key, deletion.exactId);
    });
  }

  async deleteMany(scope: AdminScope, keys: readonly string[], context: AdminRequestContext): Promise<void> {
    await this.runTransaction(roleContext(scope, context), async (client) => {
      await this.lockManagedMutation(client, scope, context);
      const declared = this.contributions ? await this.contributions.roles(scope, client) : [];
      for (const key of keys) if (this.contributions?.roleOwner(key) && !declared.some((role) => role.roleKey === key)) throw new AdminPolicyNotFoundError();
      await lockRoleHierarchy(client, scope, false);
      const deletions = new Map<string, string | null>();
      for (const key of keys) {
        const deletion = await inspectRoleDeletion(client, scope, key);
        deletions.set(key, deletion.exactId);
      }
      for (const key of keys) {
        const owner = this.contributions?.roleOwner(key);
        if (owner) await client.query('DELETE FROM roles WHERE id=$1::BIGINT AND plugin_owner=$2', [deletions.get(key) ?? null, owner]);
        else await writeRoleTombstone(client, scope, key, deletions.get(key) ?? null);
      }
    });
  }

  async assign(scope: AdminScope, roleKey: string, userIds: readonly string[], context: AdminRequestContext): Promise<void> {
    await this.runTransaction(roleContext(scope, context), async (client) => {
      await this.lockManagedMutation(client, scope, context);
      for (const userId of [...userIds].sort()) await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1::TEXT,0))", [`plugin-task-requester:${userId}`]);
      const owned = this.contributions?.roleOwner(roleKey);
      const declared = owned ? (await this.contributions!.roles(scope, client)).find((role) => role.roleKey === roleKey) : undefined;
      if (owned && !declared) throw new AdminPolicyNotFoundError();
      await lockRoleHierarchy(client, scope, true);
      if (declared) await client.query(`INSERT INTO roles(scope_type,network_id,site_id,role_key,definition_state,plugin_owner)
        VALUES($1,$2::BIGINT,$3::BIGINT,$4,'defined',$5) ON CONFLICT(scope_type,network_id,site_id,role_key) DO NOTHING`,
      [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, roleKey, owned]);
      const role = await client.query<{ id: string; scope_type: string; network_id: string; site_id: string | null }>(`
        SELECT role.id::TEXT AS id, role.scope_type,
               role.network_id::TEXT AS network_id, role.site_id::TEXT AS site_id
        FROM roles AS role
        LEFT JOIN network_ancestor_chain($2::BIGINT) AS ancestor
          ON role.scope_type='network' AND ancestor.network_id=role.network_id
        WHERE role.role_key=$1 AND role.definition_state='defined'
          AND (role.scope_type='platform'
            OR (role.scope_type='network' AND ancestor.network_id IS NOT NULL)
            OR (role.scope_type='site' AND role.network_id=$2::BIGINT AND role.site_id=$3::BIGINT))
        ORDER BY CASE role.scope_type WHEN 'site' THEN 0 WHEN 'network' THEN 1 ELSE 2 END,
                 ancestor.depth DESC NULLS LAST
        LIMIT 1`, [roleKey, scope.networkId ?? null, scope.siteId ?? null]);
      if (!role.rows[0]) throw new AdminPolicyNotFoundError('The role is not available.');
      const membership = await client.query<{ user_id: string }>(`
        SELECT DISTINCT membership.user_id::TEXT AS user_id
        FROM effective_network_memberships($1::BIGINT) AS membership
        JOIN users account ON account.id=membership.user_id
        WHERE membership.membership_status='active'
          AND membership.network_role<>'administrator'
          AND NOT account.is_platform_admin
          AND membership.user_id=ANY($2::BIGINT[])`, [scope.networkId, [...userIds]]);
      if (membership.rows.length !== userIds.length) throw new AdminPolicyInputError('One or more users cannot receive this role.');
      await client.query(`INSERT INTO role_assignments(user_id,role_id,scope_type,network_id,site_id) SELECT value::BIGINT,$1::BIGINT,$2,$3::BIGINT,$4::BIGINT FROM unnest($5::TEXT[]) value ON CONFLICT(scope_type,network_id,site_id,user_id) DO UPDATE SET role_id=EXCLUDED.role_id,updated_at=now()`, [role.rows[0].id, scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, [...userIds]]);
    });
  }

  private async lockManagedMutation(client: PoolClient, scope: AdminScope, context: AdminRequestContext): Promise<void> {
    await lockRolePolicyMutation(client);
    if (!context.actor.userId) throw new AdminPolicyForbiddenError();
    const rows = (await client.query<{ platform_admin: boolean; network_admin: boolean }>('SELECT * FROM lock_current_requester($1::BIGINT,$2::BIGINT,$3::BIGINT)', [context.actor.userId, scope.networkId ?? null, scope.siteId ?? null])).rows;
    const current = rows[0];
    if (rows.length !== 1 || typeof current?.platform_admin !== 'boolean' || typeof current.network_admin !== 'boolean') throw new AdminPolicyForbiddenError();
    await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.is_network_admin',$2,true),set_config('app.is_site_admin','false',true)", [String(current.platform_admin),String(current.network_admin)]);
    if (!current.platform_admin && !(scope.scopeType !== 'platform' && current.network_admin)
      && (scope.scopeType !== 'site' || !(await this.authorization.audienceRoleKeys({ userId: context.actor.userId, networkId: scope.networkId }, scope, context.transactionContext, client)).includes('admin'))) throw new AdminPolicyForbiddenError();
    if (scope.scopeType === 'site') await client.query("SELECT set_config('app.is_site_admin','true',true)");
  }
}

async function readRoleMutationSnapshot(
  client: PoolClient,
  scope: AdminScope,
  roleKey: string,
  roleKeys: readonly string[],
): Promise<RoleMutationSnapshot> {
  const definitions = await client.query<Omit<DefinitionRow, 'assignment_count'>>(`
    SELECT role.scope_type,
           CASE WHEN role.scope_type='network' THEN $1::TEXT ELSE role.network_id::TEXT END AS network_id,
           role.site_id::TEXT AS site_id,
           role_key, definition_state, name, description, base_role_key, is_default, plugin_owner,
           (role.scope_type=$4 AND role.network_id IS NOT DISTINCT FROM $1::BIGINT AND role.site_id IS NOT DISTINCT FROM $2::BIGINT) AS plugin_materialized
    FROM roles AS role
    LEFT JOIN network_ancestor_chain($1::BIGINT) ancestor
      ON role.scope_type='network' AND ancestor.network_id=role.network_id
    WHERE role.role_key=$3
      AND (role.scope_type='platform'
        OR (role.scope_type='network' AND ancestor.network_id IS NOT NULL)
        OR (role.scope_type='site' AND role.network_id=$1::BIGINT AND role.site_id=$2::BIGINT))
    ORDER BY role.role_key,
             CASE role.scope_type WHEN 'platform' THEN 0 WHEN 'network' THEN 1 ELSE 2 END,
             ancestor.depth NULLS LAST
    FOR UPDATE OF role`, [scope.networkId ?? null, scope.siteId ?? null, roleKey, scope.scopeType]);
  const overrides = await client.query<OverrideRow>(`
    SELECT role.scope_type,
           CASE WHEN role.scope_type='network' THEN $1::TEXT ELSE role.network_id::TEXT END AS network_id,
           role.site_id::TEXT AS site_id,
           role.role_key, decision.capability_key, decision.capability_action, decision.effect
    FROM roles role
    JOIN role_capabilities decision ON decision.role_id=role.id
    LEFT JOIN network_ancestor_chain($1::BIGINT) ancestor
      ON role.scope_type='network' AND ancestor.network_id=role.network_id
    WHERE role.role_key=ANY($3::TEXT[])
      AND (role.scope_type='platform'
        OR (role.scope_type='network' AND ancestor.network_id IS NOT NULL)
        OR (role.scope_type='site' AND role.network_id=$1::BIGINT AND role.site_id=$2::BIGINT))
    ORDER BY role.role_key,
             CASE role.scope_type WHEN 'platform' THEN 0 WHEN 'network' THEN 1 ELSE 2 END,
             ancestor.depth NULLS LAST,
             decision.capability_key, decision.capability_action
    FOR UPDATE OF role, decision`, [scope.networkId ?? null, scope.siteId ?? null, [...roleKeys]]);
  return {
    roleKeys: [...roleKeys],
    definitions: definitions.rows.map((row) => ({
      scope: rowScope(row),
      roleKey: row.role_key,
      state: row.definition_state,
      default: row.is_default,
      ...(row.plugin_owner ? { pluginOwner: row.plugin_owner, pluginMaterialized: row.plugin_materialized } : {}),
      ...(row.base_role_key ? { baseRoleKey: row.base_role_key } : {}),
      ...(row.name !== null ? { name: row.name } : {}),
      ...(row.description !== null ? { description: row.description } : {}),
    })),
    overrides: overrides.rows.map((row) => ({
      scope: rowScope(row),
      roleKey: row.role_key,
      capabilityKey: row.capability_key,
      action: row.capability_action,
      effect: row.effect,
    })),
  };
}

async function inspectRoleDeletion(
  client: PoolClient,
  scope: AdminScope,
  key: string,
): Promise<{ exactId: string | null }> {
  const inspected = await client.query<{
    source_role_id: string | null;
    source_definition_state: StoredRoleDefinitionRow['state'] | null;
    source_is_default: boolean;
    has_assignment: boolean;
    has_membership_plan: boolean;
    has_dependent_role: boolean;
  }>(`
    SELECT source_role_id::TEXT AS source_role_id,
           source_definition_state,
           source_is_default,
           has_assignment,
           has_membership_plan,
           has_dependent_role
    FROM inspect_role_deletion_dependencies($1,$2::BIGINT,$3::BIGINT,$4)
  `, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, key]);
  const conflict = inspected.rows[0];
  if (!conflict?.source_role_id || conflict.source_definition_state !== 'defined') {
    throw new AdminPolicyNotFoundError('The role is not available at this scope.');
  }
  if (conflict.source_is_default) throw new AdminPolicyDependencyError('The default role cannot be deleted.');
  if (conflict.has_assignment || conflict.has_membership_plan || conflict.has_dependent_role) {
    throw new AdminPolicyDependencyError('The role is still in use.');
  }

  // The inspection owns the exclusive database dependency lock before this
  // row lock is taken. Dependency writers acquire the locks in the opposite
  // statement order, so taking the row first could deadlock with an update.
  const exact = await client.query<{ id: string; definition_state: StoredRoleDefinitionRow['state'] }>(`
    SELECT id::TEXT AS id, definition_state
    FROM roles
    WHERE scope_type=$1
      AND network_id IS NOT DISTINCT FROM $2::BIGINT
      AND site_id IS NOT DISTINCT FROM $3::BIGINT
      AND role_key=$4
    FOR UPDATE`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, key]);
  if (exact.rows[0]?.definition_state === 'deleted') {
    throw new AdminPolicyNotFoundError('The role is not available at this scope.');
  }
  return { exactId: exact.rows[0]?.id ?? null };
}

async function writeRoleTombstone(client: PoolClient, scope: AdminScope, key: string, exactId: string | null): Promise<void> {
  if (exactId) {
    const result = await client.query(`
      UPDATE roles
      SET definition_state='deleted', name=NULL, description=NULL, base_role_key=NULL, is_default=FALSE
      WHERE id=$1::BIGINT AND definition_state<>'deleted'`, [exactId]);
    if (result.rowCount !== 1) throw new AdminPolicyConflictError();
    return;
  }
  const result = await client.query(`
    INSERT INTO roles(scope_type,network_id,site_id,role_key,definition_state)
    VALUES($1,$2::BIGINT,$3::BIGINT,$4,'deleted')
    ON CONFLICT(scope_type,network_id,site_id,role_key) DO NOTHING`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, key]);
  if (result.rowCount !== 1) throw new AdminPolicyConflictError();
}

async function lockRoleHierarchy(client: PoolClient, scope: AdminScope, shared: boolean): Promise<void> {
  if (scope.scopeType === 'platform') {
    await advisoryLock(client, 'roles:platform', shared);
    return;
  }
  await advisoryLock(client, 'roles:platform', true);
  const ancestors = await client.query<{ network_id: string }>(`
    SELECT network_id::TEXT FROM network_ancestor_chain($1::BIGINT) ORDER BY depth
  `, [scope.networkId]);
  for (const ancestor of ancestors.rows) {
    await advisoryLock(
      client,
      `roles:network:${ancestor.network_id}`,
      scope.scopeType === 'site' || ancestor.network_id !== scope.networkId || shared,
    );
  }
  if (scope.scopeType === 'network') {
    return;
  }
  await advisoryLock(client, `roles:site:${scope.networkId}:${scope.siteId}`, shared);
}

async function advisoryLock(client: PoolClient, key: string, shared: boolean): Promise<void> {
  const functionName = shared ? 'pg_advisory_xact_lock_shared' : 'pg_advisory_xact_lock';
  await client.query(`SELECT ${functionName}(hashtextextended($1::TEXT, 0))`, [key]);
}

async function lockRolePolicyMutation(client: PoolClient): Promise<void> {
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended('plugin-task-policy',0))");
}

function sameRoleMutationSnapshot(left: RoleMutationSnapshot, right: RoleMutationSnapshot): boolean {
  return JSON.stringify(canonicalRoleMutationSnapshot(left)) === JSON.stringify(canonicalRoleMutationSnapshot(right));
}

function canonicalRoleMutationSnapshot(snapshot: RoleMutationSnapshot): unknown {
  return {
    roleKeys: [...snapshot.roleKeys].sort(),
    definitions: snapshot.definitions.map((definition) => [
      definition.scope.scopeType,
      definition.scope.networkId ?? null,
      definition.scope.siteId ?? null,
      definition.roleKey,
      definition.state,
      definition.name ?? null,
      definition.description ?? null,
      definition.baseRoleKey ?? null,
      definition.default,
      definition.pluginOwner ?? null,
      definition.pluginVersion ?? null,
      definition.pluginGeneration ?? null,
      definition.pluginMaterialized ?? null,
    ]).sort(compareCanonicalRows),
    overrides: snapshot.overrides.map((override) => [
      override.scope.scopeType,
      override.scope.networkId ?? null,
      override.scope.siteId ?? null,
      override.roleKey,
      override.capabilityKey,
      override.action,
      override.effect,
    ]).sort(compareCanonicalRows),
  };
}

function compareCanonicalRows(left: readonly unknown[], right: readonly unknown[]): number {
  return JSON.stringify(left).localeCompare(JSON.stringify(right));
}

function roleContext(scope: AdminScope, context: AdminRequestContext): TransactionContext { return { ...context.transactionContext, networkId: scope.networkId, siteId: scope.siteId, userId: context.actor.userId, platformAdmin: context.actor.platformAdmin ?? false, networkAdmin: context.actor.networkAdmin ?? false, siteAdmin: context.actor.siteAdmin ?? false }; }
function rowScope(row: { scope_type: AdminScope['scopeType']; network_id: string | null; site_id: string | null }): AdminScope { return { scopeType: row.scope_type, ...(row.network_id ? { networkId: row.network_id } : {}), ...(row.site_id ? { siteId: row.site_id } : {}) }; }
