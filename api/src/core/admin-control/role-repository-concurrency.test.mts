import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { AdminPolicyConflictError, AdminPolicyDependencyError } from './errors.ts';
import { PostgreSQLAdminRoleRepository } from './role-repository.ts';
import type { AdminRequestContext, AdminScope, RoleMutationSnapshot } from './types.ts';

const scope: AdminScope = { scopeType: 'site', networkId: '7', siteId: '9' };
const context: AdminRequestContext = {
  tenant: {} as never,
  actor: { userId: '2', networkId: '7', siteAdmin: true },
};

test('current manager revocation aborts before contribution or role row effects', async () => {
  const queries: string[] = [];
  const client = { query: async (sql: string) => { queries.push(sql); return { rows: [],rowCount:0 }; } } as unknown as PoolClient;
  const repository = new PostgreSQLAdminRoleRepository(async (_context,operation)=>operation(client));
  await assert.rejects(repository.create(scope,'custom.reviewer',{scope_type:'site',key:'custom.reviewer',name:'Reviewer',description:'',base_role_key:'guest',is_default:false},context), {code:'capability_required'});
  assert.match(queries[0]!,/plugin-task-policy/u); assert.match(queries[1]!,/lock_current_requester/u);
  assert.equal(queries.some((sql)=>/^\s*(INSERT|UPDATE|DELETE)/u.test(sql)),false);
});

test('role replacement validates the locked hierarchy snapshot before writing', async () => {
  const queries: Array<{ sql: string; values: readonly unknown[] }> = [];
  const writes: string[] = [];
  const client = {
    query: async (sql: string, values: readonly unknown[] = []) => {
      queries.push({ sql, values });
      if (sql.includes('lock_current_requester')) return { rows: [{ platform_admin: true, network_admin: false }] };
      if (sql.trim().startsWith('SELECT network_id::TEXT FROM network_ancestor_chain')) {
        return { rows: [{ network_id: '7' }] };
      }
      if (sql.includes('SELECT role.scope_type') && sql.includes('role.role_key=$3')) {
        return { rows: [{
          scope_type: 'site', network_id: '7', site_id: '9', role_key: 'custom.editor',
          definition_state: 'defined', name: 'Changed', description: 'Writes content.',
          base_role_key: 'user', is_default: false,
        }] };
      }
      if (sql.includes('JOIN role_capabilities')) return { rows: [] };
      if (/^\s*(?:INSERT|UPDATE|DELETE)\b/u.test(sql)) writes.push(sql);
      return { rows: [], rowCount: 1 };
    },
  } as unknown as PoolClient;
  const repository = new PostgreSQLAdminRoleRepository(async (_transactionContext, operation) => operation(client));
  const expected: RoleMutationSnapshot = {
    roleKeys: ['custom.editor', 'user', 'guest'],
    definitions: [{
      scope,
      roleKey: 'custom.editor',
      state: 'defined',
      default: false,
      baseRoleKey: 'user',
      name: 'Editor',
      description: 'Writes content.',
    }],
    overrides: [],
  };

  await assert.rejects(
    repository.replace(
      scope,
      'custom.editor',
      {
        scope_type: 'site', revision: 'A'.repeat(43), name: 'Editor', description: 'Writes content.',
        base_role_key: 'user', is_default: false, capabilities: [],
      },
      [],
      expected,
      context,
    ),
    AdminPolicyConflictError,
  );

  const hierarchy = queries.filter((query) => typeof query.values[0] === 'string' && query.values[0].startsWith('roles:'));
  assert.deepEqual(hierarchy.map((query) => query.values[0]), [
    'roles:platform',
    'roles:network:7',
    'roles:site:7:9',
  ]);
  assert.match(queries[0]!.sql, /pg_advisory_xact_lock\(hashtextextended\('plugin-task-policy'/u);
  assert.match(hierarchy[0]!.sql, /pg_advisory_xact_lock_shared/u);
  assert.match(hierarchy[2]!.sql, /pg_advisory_xact_lock\(/u);
  assert.deepEqual(writes, []);
});

test('role deletion delegates complete hierarchy inspection to the protected database helper', async () => {
  const queries: Array<{ sql: string; values: readonly unknown[] }> = [];
  const client = {
    query: async (sql: string, values: readonly unknown[] = []) => {
      queries.push({ sql, values });
      if (sql.includes('lock_current_requester')) return { rows: [{ platform_admin: true, network_admin: false }] };
      if (sql.includes('SELECT id::TEXT AS id, definition_state')) {
        return { rows: [{ id: '33', definition_state: 'defined' }] };
      }
      if (sql.includes('inspect_role_deletion_dependencies')) {
        return { rows: [{
          source_role_id: '33',
          source_definition_state: 'defined',
          source_is_default: false,
          has_assignment: false,
          has_membership_plan: false,
          has_dependent_role: true,
        }] };
      }
      return { rows: [], rowCount: 1 };
    },
  } as unknown as PoolClient;
  const repository = new PostgreSQLAdminRoleRepository(async (_transactionContext, operation) => operation(client));

  await assert.rejects(repository.delete(scope, 'user', context), AdminPolicyDependencyError);

  const dependencyQuery = queries.find((query) => query.sql.includes('inspect_role_deletion_dependencies'))!;
  assert.deepEqual(dependencyQuery.values, ['site', '7', '9', 'user']);
});

test('role deletion treats membership plan references as dependencies', async () => {
  const client = {
    query: async (sql: string) => {
      if (sql.includes('lock_current_requester')) return { rows: [{ platform_admin: true, network_admin: false }] };
      if (sql.includes('SELECT id::TEXT AS id, definition_state')) {
        return { rows: [{ id: '33', definition_state: 'defined' }] };
      }
      if (sql.includes('inspect_role_deletion_dependencies')) {
        return { rows: [{
          source_role_id: '33',
          source_definition_state: 'defined',
          source_is_default: false,
          has_assignment: false,
          has_membership_plan: true,
          has_dependent_role: false,
        }] };
      }
      return { rows: [], rowCount: 1 };
    },
  } as unknown as PoolClient;
  const repository = new PostgreSQLAdminRoleRepository(async (_transactionContext, operation) => operation(client));

  await assert.rejects(repository.delete(scope, 'custom.member', context), AdminPolicyDependencyError);
});

test('role deletion acquires the dependency lock before locking the definition row', async () => {
  const statements: string[] = [];
  const client = {
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('lock_current_requester')) return { rows: [{ platform_admin: true, network_admin: false }] };
      if (sql.includes('inspect_role_deletion_dependencies')) {
        return { rows: [{
          source_role_id: '33',
          source_definition_state: 'defined',
          source_is_default: false,
          has_assignment: false,
          has_membership_plan: false,
          has_dependent_role: false,
        }] };
      }
      if (sql.includes('SELECT id::TEXT AS id, definition_state')) {
        return { rows: [{ id: '33', definition_state: 'defined' }] };
      }
      return { rows: [], rowCount: 1 };
    },
  } as unknown as PoolClient;
  const repository = new PostgreSQLAdminRoleRepository(async (_transactionContext, operation) => operation(client));

  await repository.delete(scope, 'custom.member', context);

  assert.ok(
    statements.findIndex((sql) => sql.includes('inspect_role_deletion_dependencies'))
      < statements.findIndex((sql) => sql.includes('SELECT id::TEXT AS id, definition_state')),
  );
});

test('role dependency migration bypasses hidden descendant rows only through an authorized helper', () => {
  const migration = readFileSync(
    new URL('../../../db/migrations/00019_role_dependency_integrity.sql', import.meta.url),
    'utf8',
  );

  assert.match(migration, /inspect_role_deletion_dependencies\([\s\S]*SECURITY DEFINER/u);
  assert.match(migration, /SET row_security = off/u);
  assert.match(migration, /role deletion inspection is not authorized/u);
  assert.match(migration, /network_ancestor_chain_raw/u);
  assert.match(migration, /WITH RECURSIVE affected_networks/u);
  assert.match(migration, /FROM role_assignments AS assignment/u);
  assert.match(migration, /FROM user_membership_plans AS plan/u);
  assert.match(migration, /base_source\.id = resolved_role\.id/u);
  assert.match(migration, /pg_advisory_xact_lock\(1380929362, 1\)/u);
  assert.match(migration, /REVOKE ALL ON FUNCTION inspect_role_deletion_dependencies/u);
});
