import assert from 'node:assert/strict';
import test from 'node:test';
import { NetworkManagementForbiddenError, NetworkManagementInputError, NetworkManagementRevisionConflictError, NetworkManagementService } from './network-management.ts';

const tenant = { network_id: '10', site_id: '20' } as never;
const site = {
  name: 'Community',
  url: 'community.localhost:3000',
  url_aliases: ['www.community.localhost:3000'],
  url_redirects: [],
  tagline: 'A community',
  administration_email: 'admin@example.com',
  phone: '+8801712345678',
  status: 'private' as const,
  locale: 'en-US',
  timezone: 'Asia/Dhaka',
  date_format: 'yyyy-MM-dd',
  icon_asset_id: null,
};

test('creates a Network and permanent root Site in one platform RLS transaction', async () => {
  const statements: { sql: string; values?: readonly unknown[] }[] = [];
  let context: Record<string, unknown> | undefined;
  const service = new NetworkManagementService(async (value, operation) => {
    context = value;
    return operation({
      query: async (sql: string, values?: readonly unknown[]) => {
        statements.push({ sql, values });
        if (sql.includes('FOR SHARE')) return { rowCount: 1, rows: [{ status: 'active' }] };
        if (sql.trimStart().startsWith('INSERT INTO networks')) return { rowCount: 1, rows: [{ id: '11' }] };
        if (sql.trimStart().startsWith('INSERT INTO sites')) return { rowCount: 1, rows: [{ id: '21' }] };
        return { rowCount: 1, rows: [] };
      },
    } as never);
  });

  const result = await service.createNetwork(tenant, { userId: '7', platformAdmin: true }, {
    name: 'Network',
    phone: '+8801712345678',
    default_locale: 'en-US',
    default_timezone: 'Asia/Dhaka',
    parent_network_id: '2',
    root_site: site,
  });

  assert.deepEqual(result, { id: '11' });
  assert.deepEqual(context, { networkId: '10', siteId: '20', userId: '7', platformAdmin: true, networkAdmin: false });
  const siteInsert = statements.find((statement) => statement.sql.trimStart().startsWith('INSERT INTO sites'));
  const networkInsert = statements.find((statement) => statement.sql.trimStart().startsWith('INSERT INTO networks'));
  assert.deepEqual(networkInsert?.values, ['Network', '+8801712345678', 'en-US', 'Asia/Dhaka', '2']);
  assert.deepEqual(siteInsert?.values, [
    '11', 'Community', 'http://community.localhost:3000', true, 'private', 'en-US',
  ]);
  assert.doesNotMatch(siteInsert?.sql ?? '', /access_mode/u);
});

test('updates a Network parent idempotently after transactional hierarchy validation', async () => {
  const statements: { sql: string; values?: readonly unknown[] }[] = [];
  const service = new NetworkManagementService(async (_context, operation) => operation({
    query: async (sql: string, values?: readonly unknown[]) => {
      statements.push({ sql, values });
      if (sql.includes('FROM networks') && sql.includes('FOR UPDATE')) {
        return { rowCount: 1, rows: [{ id: '11', parent_network_id: null, revision: '3' }] };
      }
      if (sql.includes('FROM networks') && sql.includes('FOR SHARE')) {
        return { rowCount: 1, rows: [{ status: 'active' }] };
      }
      if (sql.includes('FROM network_ancestor_chain')) {
        return { rowCount: 1, rows: [{ cycle: false }] };
      }
      if (sql.includes('network_reparent_blocker')) {
        return { rowCount: 1, rows: [{ blocker: null }] };
      }
      return { rowCount: 1, rows: [] };
    },
  } as never));

  const result = await service.updateNetwork(tenant, { userId: '7', platformAdmin: true }, '11', {
    revision: '3',
    name: 'Child Network',
    phone: '',
    status: 'active',
    default_locale: 'en-US',
    default_timezone: 'Asia/Dhaka',
    parent_network_id: '2',
  });

  assert.deepEqual(result, { id: '11' });
  assert.equal(statements[0]?.sql, "SELECT pg_advisory_xact_lock(hashtextextended('plugin-task-policy',0))");
  assert.equal(statements[1]?.sql, 'SELECT pg_advisory_xact_lock(1095649614, 1)');
  const update = statements.find((statement) => statement.sql.trimStart().startsWith('UPDATE networks'));
  assert.deepEqual(update?.values, ['11', 'Child Network', '', 'active', 'en-US', 'Asia/Dhaka', '2', '3']);
});

test('rejects a stale Network update before validating or mutating hierarchy state', async () => {
  const statements: string[] = [];
  const service = new NetworkManagementService(async (_context, operation) => operation({
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('FOR UPDATE')) {
        return { rowCount: 1, rows: [{ id: '11', parent_network_id: '2', revision: '4' }] };
      }
      return { rowCount: 1, rows: [] };
    },
  } as never));

  await assert.rejects(
    service.updateNetwork(tenant, { userId: '7', platformAdmin: true }, '11', {
      revision: '3', name: 'Stale', phone: '', status: 'active', default_locale: 'en-US',
      default_timezone: 'Asia/Dhaka', parent_network_id: '2',
    }),
    NetworkManagementRevisionConflictError,
  );
  assert.equal(statements.some((sql) => sql.includes('network_reparent_blocker')), false);
  assert.equal(statements.some((sql) => sql.trimStart().startsWith('UPDATE networks')), false);
});

test('rejects self-parenting, inactive parents, and descendant cycles', async (testing) => {
  const input = {
    revision: '3',
    name: 'Network', phone: '', status: 'active' as const, default_locale: 'en-US',
    default_timezone: 'Asia/Dhaka', parent_network_id: '11',
  };
  const selfService = new NetworkManagementService(async (_context, operation) => operation({
    query: async (sql: string) => sql.includes('FOR UPDATE')
      ? { rowCount: 1, rows: [{ id: '11', parent_network_id: null, revision: '3' }] }
      : { rowCount: 1, rows: [] },
  } as never));
  await testing.test('self parent', async () => {
    await assert.rejects(
      selfService.updateNetwork(tenant, { userId: '7', platformAdmin: true }, '11', input),
      NetworkManagementInputError,
    );
  });

  const hierarchyService = (parentStatus: string, cycle: boolean) => new NetworkManagementService(
    async (_context, operation) => operation({
      query: async (sql: string) => {
        if (sql.includes('FOR UPDATE')) return { rowCount: 1, rows: [{ id: '11', parent_network_id: null, revision: '3' }] };
        if (sql.includes('FOR SHARE')) return { rowCount: 1, rows: [{ status: parentStatus }] };
        if (sql.includes('network_ancestor_chain')) return { rowCount: 1, rows: [{ cycle }] };
        return { rowCount: 1, rows: [] };
      },
    } as never),
  );
  await testing.test('inactive parent', async () => {
    await assert.rejects(
      hierarchyService('inactive', false).updateNetwork(tenant, { userId: '7', platformAdmin: true }, '11', { ...input, parent_network_id: '12' }),
      NetworkManagementInputError,
    );
  });
  await testing.test('descendant parent', async () => {
    await assert.rejects(
      hierarchyService('active', true).updateNetwork(tenant, { userId: '7', platformAdmin: true }, '11', { ...input, parent_network_id: '12' }),
      NetworkManagementInputError,
    );
  });
});

test('rejects a reparent when durable data depends on the current ancestry', async () => {
  const service = new NetworkManagementService(async (_context, operation) => operation({
    query: async (sql: string) => {
      if (sql.includes('FOR UPDATE')) {
        return { rowCount: 1, rows: [{ id: '11', parent_network_id: '2', revision: '3' }] };
      }
      if (sql.includes('FOR SHARE')) return { rowCount: 1, rows: [{ status: 'active' }] };
      if (sql.includes('network_ancestor_chain')) return { rowCount: 1, rows: [{ cycle: false }] };
      if (sql.includes('network_reparent_blocker')) {
        return { rowCount: 1, rows: [{ blocker: 'post_origin' }] };
      }
      return { rowCount: 1, rows: [] };
    },
  } as never));

  await assert.rejects(
    service.updateNetwork(tenant, { userId: '7', platformAdmin: true }, '11', {
      revision: '3',
      name: 'Network', phone: '', status: 'active', default_locale: 'en-US',
      default_timezone: 'Asia/Dhaka', parent_network_id: '12',
    }),
    (error: unknown) => error instanceof NetworkManagementInputError
      && error.message === 'Existing post overrides depend on the current parent hierarchy.',
  );
});

test('rejects a reparent when child role assignments would lose inherited membership', async () => {
  const service = new NetworkManagementService(async (_context, operation) => operation({
    query: async (sql: string) => {
      if (sql.includes('FOR UPDATE')) {
        return { rowCount: 1, rows: [{ id: '11', parent_network_id: '2', revision: '3' }] };
      }
      if (sql.includes('FOR SHARE')) return { rowCount: 1, rows: [{ status: 'active' }] };
      if (sql.includes('network_ancestor_chain')) return { rowCount: 1, rows: [{ cycle: false }] };
      if (sql.includes('network_reparent_blocker')) {
        return { rowCount: 1, rows: [{ blocker: 'role_assignment_membership' }] };
      }
      return { rowCount: 1, rows: [] };
    },
  } as never));

  await assert.rejects(
    service.updateNetwork(tenant, { userId: '7', platformAdmin: true }, '11', {
      revision: '3',
      name: 'Network', phone: '', status: 'active', default_locale: 'en-US',
      default_timezone: 'Asia/Dhaka', parent_network_id: '12',
    }),
    (error: unknown) => error instanceof NetworkManagementInputError
      && error.message === 'Users with role assignments depend on memberships in the current parent hierarchy.',
  );
});

test('does not scan reparent dependencies when the parent is unchanged', async () => {
  const statements: string[] = [];
  const service = new NetworkManagementService(async (_context, operation) => operation({
    query: async (sql: string) => {
      statements.push(sql);
      if (sql.includes('FOR UPDATE')) {
        return { rowCount: 1, rows: [{ id: '11', parent_network_id: '2', revision: '3' }] };
      }
      if (sql.includes('FOR SHARE')) return { rowCount: 1, rows: [{ status: 'active' }] };
      if (sql.includes('network_ancestor_chain')) return { rowCount: 1, rows: [{ cycle: false }] };
      return { rowCount: 1, rows: [] };
    },
  } as never));

  await service.updateNetwork(tenant, { userId: '7', platformAdmin: true }, '11', {
    revision: '3',
    name: 'Network', phone: '', status: 'active', default_locale: 'en-US',
    default_timezone: 'Asia/Dhaka', parent_network_id: '2',
  });

  assert.equal(statements.some((sql) => sql.includes('network_reparent_blocker')), false);
});

test('reparent migration serializes dependency writes and audits every explicit inherited reference', async () => {
  const { readFile } = await import('node:fs/promises');
  const migration = await readFile(
    new URL('../../../db/migrations/00017_network_reparent_integrity.sql', import.meta.url),
    'utf8',
  );

  assert.match(migration, /pg_advisory_xact_lock_shared\(1095649614, 1\)/u);
  assert.match(migration, /pg_advisory_xact_lock\(1095649614, 1\)/u);
  for (const table of [
    'member_types', 'user_data', 'role_assignments', 'roles', 'user_membership_plans',
    'field_meta', 'field_group_meta', 'fields', 'field_groups', 'post',
  ]) {
    assert.match(migration, new RegExp(`CREATE TRIGGER ${table}_lock_network_hierarchy`, 'u'));
  }
  for (const blocker of [
    'member_type_assignment', 'role_assignment', 'role_assignment_membership',
    'membership_plan_role', 'profile_override', 'post_origin',
  ]) {
    assert.match(migration, new RegExp(`RETURN '${blocker}'`, 'u'));
  }
  assert.match(migration, /Profile values are global user-owned rows/u);
  assert.match(migration, /CREATE TRIGGER field_meta_validate_profile_ancestry/u);
  assert.match(migration, /CREATE TRIGGER field_group_meta_validate_profile_ancestry/u);
  assert.match(migration, /CREATE TRIGGER role_assignments_validate_effective_membership/u);
  assert.match(migration, /effective_network_membership\(NEW\.network_id, NEW\.user_id\)/u);
  assert.doesNotMatch(migration, /depth\s*</u);
});

test('fails closed for unauthorized and protected Site changes', async () => {
  const service = new NetworkManagementService(async (_context, operation) => operation({
    query: async () => ({ rowCount: 1, rows: [{ is_primary: true, url: 'http://localhost:3000' }] }),
  } as never), 'http://localhost:3000');

  await assert.rejects(service.createNetworkSite(tenant, { userId: '7' }, site), NetworkManagementForbiddenError);
  await assert.rejects(service.deletePlatformSite(tenant, { userId: '7', platformAdmin: true }, '20'), NetworkManagementInputError);
});

test('Site management rejects an inactive primary language under lifecycle locks', async () => {
  const statements: string[] = [];
  const service = new NetworkManagementService(async (_context, operation) => operation({
    query: async (sql: string) => {
      const normalized = sql.replace(/\s+/gu, ' ').trim();
      statements.push(normalized);
      if (normalized.startsWith('SELECT pg_advisory_xact_lock_shared')) return { rowCount: 1, rows: [] };
      if (normalized.includes('FROM network_ancestor_chain')) return { rowCount: 1, rows: [{ network_id: '10' }] };
      if (normalized.includes('SELECT is_primary, url')) {
        return { rowCount: 1, rows: [{ is_primary: false, url: 'http://community.localhost:3000', network_id: '10' }] };
      }
      if (normalized.includes('FROM languages AS language')) return { rowCount: 0, rows: [] };
      throw new Error(`Unexpected query: ${normalized}`);
    },
  } as never), '', [{
    key: 'english', name: 'English', summary: 'English.', author: 'Test', version: '1.0.0', hostApi: 1,
    allowedScopes: ['platform', 'network', 'site'], dependencies: [], locale: 'en-US', flagEmoji: '🇬🇧', pathSegment: 'en', catalogs: [],
  }]);

  await assert.rejects(service.updateNetworkSite(
    tenant,
    { userId: '7', networkId: '10', networkAdmin: true },
    '20',
    site,
  ), (error: unknown) => error instanceof NetworkManagementInputError
    && error.message === 'The primary Site language must be installed and active.');
  assert.equal(statements.some((sql) => sql.startsWith('UPDATE sites')), false);
  assert.deepEqual(
    statements.filter((sql) => sql.startsWith('SELECT pg_advisory_xact_lock_shared')).length,
    3,
  );
});
