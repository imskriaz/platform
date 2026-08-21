import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { AdminPolicyConflictError, AdminPolicyDependencyError, AdminPolicyInputError, AdminPolicyNotFoundError } from './errors.ts';
import type { AdminRequestContext, AdminRoleRepository, AdminScope, StoredRoleDefinitionRow, TransactionRunner } from './types.ts';
import type { CreateAdminRoleInput, UpdateAdminRoleInput } from '@alumnicommons/api-client';
import type { StoredRoleOverride } from '../roles/types.ts';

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
};
type OverrideRow = { scope_type: AdminScope['scopeType']; network_id: string | null; site_id: string | null; role_key: string; capability_key: string; capability_action: string; effect: boolean };
type AssignmentRow = { role_key: string; count: string };

export class PostgreSQLAdminRoleRepository implements AdminRoleRepository {
  private readonly runTransaction: TransactionRunner;
  constructor(runTransaction: TransactionRunner = withTransaction) { this.runTransaction = runTransaction; }

  async read(scope: AdminScope, context: AdminRequestContext) {
    return this.runTransaction(roleContext(scope, context), async (client) => {
      const [definitions, overrides, assignments] = await Promise.all([
        client.query<DefinitionRow>(`
          SELECT role.scope_type, role.network_id::TEXT AS network_id, role.site_id::TEXT AS site_id,
                 role.role_key, role.definition_state, role.name, role.description, role.base_role_key,
                 role.is_default,
                 (SELECT COUNT(*)::TEXT FROM role_assignments assignment WHERE assignment.role_id=role.id
                   AND (($3='platform') OR ($3='network' AND assignment.network_id=$1::BIGINT)
                     OR ($3='site' AND assignment.network_id=$1::BIGINT AND assignment.site_id=$2::BIGINT))) AS assignment_count
          FROM roles role
          WHERE role.scope_type='platform'
             OR (role.scope_type='network' AND role.network_id=$1::BIGINT)
             OR (role.scope_type='site' AND role.network_id=$1::BIGINT AND role.site_id=$2::BIGINT)
          ORDER BY role.role_key, CASE role.scope_type WHEN 'platform' THEN 0 WHEN 'network' THEN 1 ELSE 2 END
          LIMIT 10001`, [scope.networkId ?? null, scope.siteId ?? null, scope.scopeType]),
        client.query<OverrideRow>(`
          SELECT role.scope_type, role.network_id::TEXT AS network_id, role.site_id::TEXT AS site_id,
                 role.role_key, decision.capability_key, decision.capability_action, decision.effect
          FROM roles role JOIN role_capabilities decision ON decision.role_id=role.id
          WHERE role.scope_type='platform'
             OR (role.scope_type='network' AND role.network_id=$1::BIGINT)
             OR (role.scope_type='site' AND role.network_id=$1::BIGINT AND role.site_id=$2::BIGINT)
          ORDER BY role.role_key, decision.capability_key, decision.capability_action LIMIT 100001`, [scope.networkId ?? null, scope.siteId ?? null]),
        client.query<AssignmentRow>(`SELECT role.role_key, COUNT(*)::TEXT AS count FROM role_assignments assignment JOIN roles role ON role.id=assignment.role_id WHERE ($1='platform' OR ($1='network' AND assignment.network_id=$2::BIGINT) OR ($1='site' AND assignment.network_id=$2::BIGINT AND assignment.site_id=$3::BIGINT)) GROUP BY role.role_key`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null]),
      ]);
      if (definitions.rows.length > 10_000 || overrides.rows.length > 100_000) throw new Error('Role policy exceeds the supported limit.');
      return {
        definitions: definitions.rows.map((row) => ({ scope: rowScope(row), roleKey: row.role_key, state: row.definition_state, default: row.is_default, ...(row.base_role_key ? { baseRoleKey: row.base_role_key } : {}), ...(row.name !== null ? { name: row.name } : {}), ...(row.description !== null ? { description: row.description } : {}), assignmentCount: parseCount(row.assignment_count) })),
        overrides: overrides.rows.map((row) => ({ scope: rowScope(row), roleKey: row.role_key, capabilityKey: row.capability_key, action: row.capability_action, effect: row.effect })),
        assignments: assignments.rows.map((row) => ({ roleKey: row.role_key, count: parseCount(row.count) })),
      };
    });
  }

  async create(scope: AdminScope, key: string, input: CreateAdminRoleInput, context: AdminRequestContext): Promise<void> {
    await this.runTransaction(roleContext(scope, context), async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`roles:${scope.scopeType}:${scope.networkId ?? ''}:${scope.siteId ?? ''}`]);
      if (input.is_default) {
        await client.query(`UPDATE roles SET is_default=FALSE WHERE scope_type=$1 AND network_id IS NOT DISTINCT FROM $2::BIGINT AND site_id IS NOT DISTINCT FROM $3::BIGINT AND definition_state='defined'`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null]);
      }
      const result = await client.query(`INSERT INTO roles(scope_type,network_id,site_id,role_key,definition_state,name,description,base_role_key,is_default) VALUES($1,$2::BIGINT,$3::BIGINT,$4,'defined',$5,$6,$7,$8) ON CONFLICT DO NOTHING`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, key, input.name, input.description, input.base_role_key, input.is_default]);
      if (result.rowCount !== 1) throw new AdminPolicyConflictError('The role already exists.');
    });
  }

  async replace(scope: AdminScope, key: string, input: UpdateAdminRoleInput, overrides: readonly StoredRoleOverride[], context: AdminRequestContext): Promise<void> {
    await this.runTransaction(roleContext(scope, context), async (client) => {
      const current = await client.query<{ id: string; updated_at: Date }>(`SELECT id::TEXT AS id, updated_at FROM roles WHERE scope_type=$1 AND network_id IS NOT DISTINCT FROM $2::BIGINT AND site_id IS NOT DISTINCT FROM $3::BIGINT AND role_key=$4 AND definition_state='defined' FOR UPDATE`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, key]);
      if (!current.rows[0]) throw new AdminPolicyNotFoundError('The role is not available at this scope.');
      if (input.is_default) {
        await client.query(`UPDATE roles SET is_default=FALSE WHERE scope_type=$1 AND network_id IS NOT DISTINCT FROM $2::BIGINT AND site_id IS NOT DISTINCT FROM $3::BIGINT AND definition_state='defined' AND id<>$4::BIGINT`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, current.rows[0].id]);
      }
      const update = await client.query(`UPDATE roles SET name=$6, description=$7, base_role_key=$8, is_default=$9, definition_state='defined' WHERE id=$1::BIGINT AND updated_at=$2`, [current.rows[0].id, current.rows[0].updated_at, scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, input.name, input.description, input.base_role_key, input.is_default]);
      if (update.rowCount !== 1) throw new AdminPolicyConflictError();
      await client.query('DELETE FROM role_capabilities WHERE role_id=$1::BIGINT', [current.rows[0].id]);
      for (const override of overrides) await client.query('INSERT INTO role_capabilities(role_id,capability_key,capability_action,effect) VALUES($1::BIGINT,$2,$3,$4)', [current.rows[0].id, override.capabilityKey, override.action, override.effect]);
    });
  }

  async delete(scope: AdminScope, key: string, context: AdminRequestContext): Promise<void> {
    await this.runTransaction(roleContext(scope, context), async (client) => {
      const result = await client.query<{ id: string; is_default: boolean }>(`SELECT role.id::TEXT AS id, role.is_default FROM roles role WHERE role.scope_type=$1 AND role.network_id IS NOT DISTINCT FROM $2::BIGINT AND role.site_id IS NOT DISTINCT FROM $3::BIGINT AND role.role_key=$4 AND role.definition_state='defined' AND NOT role.is_default AND NOT EXISTS (SELECT 1 FROM role_assignments assignment WHERE assignment.role_id=role.id) AND NOT EXISTS (SELECT 1 FROM roles dependent WHERE dependent.base_role_key=role.role_key AND dependent.definition_state='defined' AND (dependent.scope_type=role.scope_type OR dependent.network_id=role.network_id)) FOR UPDATE`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, key]);
      if (result.rows[0]) {
        await client.query(`UPDATE roles SET definition_state='deleted',name=NULL,description=NULL,base_role_key=NULL,is_default=FALSE WHERE id=$1::BIGINT`, [result.rows[0].id]);
      } else {
        const inherited = await client.query<{ role_key: string }>(`SELECT role_key FROM roles WHERE role_key=$1 AND definition_state='defined' AND (scope_type='platform' OR (scope_type='network' AND network_id=$2::BIGINT) OR (scope_type='site' AND network_id=$2::BIGINT AND site_id=$3::BIGINT)) LIMIT 1`, [key, scope.networkId ?? null, scope.siteId ?? null]);
        if (!inherited.rows[0]) throw new AdminPolicyNotFoundError('The role is not available at this scope.');
        await client.query(`INSERT INTO roles(scope_type,network_id,site_id,role_key,definition_state) VALUES($1,$2::BIGINT,$3::BIGINT,$4,'deleted') ON CONFLICT(scope_type,network_id,site_id,role_key) DO UPDATE SET definition_state='deleted',name=NULL,description=NULL,base_role_key=NULL,is_default=FALSE`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, key]);
      }
    });
  }

  async deleteMany(scope: AdminScope, keys: readonly string[], context: AdminRequestContext): Promise<void> {
    await this.runTransaction(roleContext(scope, context), async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`roles:${scope.scopeType}:${scope.networkId ?? ''}:${scope.siteId ?? ''}`]);
      const result = await client.query<{ id: string }>(`SELECT role.id::TEXT AS id FROM roles role WHERE role.scope_type=$1 AND role.network_id IS NOT DISTINCT FROM $2::BIGINT AND role.site_id IS NOT DISTINCT FROM $3::BIGINT AND role.role_key=ANY($4::TEXT[]) AND role.definition_state='defined' AND NOT role.is_default AND NOT EXISTS (SELECT 1 FROM role_assignments assignment WHERE assignment.role_id=role.id) AND NOT EXISTS (SELECT 1 FROM roles dependent WHERE dependent.base_role_key=role.role_key AND dependent.definition_state='defined' AND (dependent.scope_type=role.scope_type OR dependent.network_id=role.network_id)) FOR UPDATE`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, [...keys]]);
      await client.query(`UPDATE roles SET definition_state='deleted',name=NULL,description=NULL,base_role_key=NULL,is_default=FALSE WHERE id=ANY($1::BIGINT[])`, [result.rows.map((row) => row.id)]);
      for (const key of keys) {
        const inherited = await client.query<{ id: string }>(`SELECT id::TEXT AS id FROM roles WHERE role_key=$1 AND definition_state='defined' AND (scope_type='platform' OR (scope_type='network' AND network_id=$2::BIGINT) OR (scope_type='site' AND network_id=$2::BIGINT AND site_id=$3::BIGINT)) LIMIT 1`, [key, scope.networkId ?? null, scope.siteId ?? null]);
        if (!inherited.rows[0]) throw new AdminPolicyDependencyError('One or more roles cannot be deleted.');
        if (!result.rows.some((row) => row.id === inherited.rows[0]?.id)) await client.query(`INSERT INTO roles(scope_type,network_id,site_id,role_key,definition_state) VALUES($1,$2::BIGINT,$3::BIGINT,$4,'deleted') ON CONFLICT(scope_type,network_id,site_id,role_key) DO UPDATE SET definition_state='deleted',name=NULL,description=NULL,base_role_key=NULL,is_default=FALSE`, [scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, key]);
      }
    });
  }

  async assign(scope: AdminScope, roleKey: string, userIds: readonly string[], context: AdminRequestContext): Promise<void> {
    await this.runTransaction(roleContext(scope, context), async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`roles:${scope.scopeType}:${scope.networkId ?? ''}:${scope.siteId ?? ''}`]);
      const role = await client.query<{ id: string; scope_type: string; network_id: string; site_id: string | null }>(`SELECT id::TEXT AS id, scope_type, network_id::TEXT AS network_id, site_id::TEXT AS site_id FROM roles WHERE role_key=$1 AND definition_state='defined' AND (scope_type='platform' OR (scope_type='network' AND network_id=$2::BIGINT) OR (scope_type='site' AND network_id=$2::BIGINT AND site_id=$3::BIGINT)) ORDER BY CASE scope_type WHEN 'site' THEN 0 WHEN 'network' THEN 1 ELSE 2 END LIMIT 1`, [roleKey, scope.networkId ?? null, scope.siteId ?? null]);
      if (!role.rows[0]) throw new AdminPolicyNotFoundError('The role is not available.');
      const membership = await client.query<{ user_id: string }>(`SELECT DISTINCT membership.user_id::TEXT AS user_id FROM user_data membership JOIN users account ON account.id=membership.user_id WHERE membership.record_type='membership' AND membership.network_id=$1::BIGINT AND membership.status='active' AND membership.role<>'administrator' AND NOT account.is_platform_admin AND membership.user_id=ANY($2::BIGINT[])`, [scope.networkId, [...userIds]]);
      if (membership.rows.length !== userIds.length) throw new AdminPolicyInputError('One or more users cannot receive this role.');
      await client.query(`INSERT INTO role_assignments(user_id,role_id,scope_type,network_id,site_id) SELECT value::BIGINT,$1::BIGINT,$2,$3::BIGINT,$4::BIGINT FROM unnest($5::TEXT[]) value ON CONFLICT(scope_type,network_id,site_id,user_id) DO UPDATE SET role_id=EXCLUDED.role_id,updated_at=now()`, [role.rows[0].id, scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, [...userIds]]);
    });
  }
}

function roleContext(scope: AdminScope, context: AdminRequestContext): TransactionContext { return { ...context.transactionContext, networkId: scope.networkId, siteId: scope.siteId, userId: context.actor.userId, platformAdmin: context.actor.platformAdmin ?? false, networkAdmin: context.actor.networkAdmin ?? false, siteAdmin: context.actor.siteAdmin ?? false }; }
function rowScope(row: { scope_type: AdminScope['scopeType']; network_id: string | null; site_id: string | null }): AdminScope { return { scopeType: row.scope_type, ...(row.network_id ? { networkId: row.network_id } : {}), ...(row.site_id ? { siteId: row.site_id } : {}) }; }
function parseCount(value: string): number { const number = Number(value); if (!Number.isSafeInteger(number) || number < 0) throw new Error('Database count is invalid.'); return number; }
