import type {
  AdminRolePage,
  AssignUserRoleInput,
  BulkAssignAdminRoleResult,
  MemberSlugResult,
  NetworkAdminUser,
  NetworkAdminUserPage,
  PlatformUser,
  PlatformUserPage,
  Resource,
  RegenerateMemberSlugInput,
  UpdatePlatformUserInput,
  UpdateUserMembershipInput,
} from '@alumnicommons/api-client';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { PoolClient } from 'pg';
import type { AdminRequestContext, AdminRoleService } from '../admin-roles-packages/index.ts';
import type { RoleActor, RoleScope } from '../roles/types.ts';
import { randomBytes } from 'node:crypto';
import { parseDatabaseCount } from '../pagination.ts';

type Query = {
  search?: string;
  limit: number;
  offset: number;
};
type ScopedUserQuery = Query & { roleScope: 'network' | 'site' };
type Actor = { userId: string; platformAdmin?: boolean };
type Runner = <T>(context: TransactionContext, operation: (client: PoolClient) => Promise<T>) => Promise<T>;

export class PlatformUsersForbiddenError extends Error {}
export class PlatformUsersInputError extends Error {}
export class PlatformUserNotFoundError extends Error {}
export class PlatformUsersConflictError extends Error {}

type RoleOperations = Pick<AdminRoleService, 'list' | 'bulkAssign'>;
type PlatformUserRow = Omit<PlatformUser, 'memberships'>;
type MembershipRow = Omit<PlatformUser['memberships'][number], 'sites'>;
type SiteAccessRow = {
  network_id: string;
  site_id: string;
  site_name: string;
  site_url: string;
  role_key: string | null;
};

export class PlatformUserDirectoryService {
  private readonly runTransaction: Runner;
  private readonly roles?: RoleOperations;
  constructor(runTransaction: Runner = withTransaction, roles?: RoleOperations) {
    this.runTransaction = runTransaction;
    this.roles = roles;
  }

  async listPlatformUserRoleOptions(
    tenant: TenantContext,
    actor: Actor,
    scopeType: 'network' | 'site',
    networkId: string,
    siteId?: string,
  ): Promise<AdminRolePage> {
    requirePlatform(actor);
    const scope = selectedScope(scopeType, networkId, siteId);
    const roles = this.roles;
    if (!roles) throw new Error('Platform user role service is not configured.');
    await this.requireScopeExists(tenant, actor, scope);
    return roles.list(roleContext(tenant, actor, scope), scope);
  }

  private async requireScopeExists(tenant: TenantContext, actor: Actor, scope: RoleScope): Promise<void> {
    const exists = await this.runTransaction(
      userTransactionContext(tenant, actor, scope.networkId ?? tenant.network_id, true, scope.siteId),
      async (client) => {
        if (scope.scopeType === 'network') {
          return client.query(`SELECT 1 FROM networks WHERE id=$1::BIGINT LIMIT 1`, [scope.networkId]);
        }
        return client.query(
          `SELECT 1 FROM sites WHERE id=$1::BIGINT AND network_id=$2::BIGINT LIMIT 1`,
          [scope.siteId, scope.networkId],
        );
      },
    );
    if (!exists.rows[0]) throw new PlatformUserNotFoundError();
  }

  async getPlatformUser(tenant: TenantContext, actor: Actor, userId: string): Promise<PlatformUser> {
    requirePlatform(actor);
    const id = requireId(userId);
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, platformAdmin: true }, async (client) => {
      const account = await client.query<PlatformUserRow>(`
        SELECT id::TEXT AS id, display_name, email, phone, status, locale, timezone,
               is_platform_admin AS platform_admin, email_verified_at::TEXT AS email_verified_at,
               created_at::TEXT AS created_at, updated_at::TEXT AS updated_at
        FROM users WHERE id = $1::BIGINT LIMIT 1`, [id]);
      const row = account.rows[0];
      if (!row) throw new PlatformUserNotFoundError();
      const memberships = await client.query<MembershipRow>(`
        SELECT membership.network_id::TEXT AS network_id, network.name AS network_name,
               membership.member_slug, membership.status, membership.joined_at::TEXT AS joined_at,
               CASE WHEN membership.role='network_admin' THEN 'network_admin'
                    ELSE COALESCE(network_role.role_key, default_role.role_key, 'user') END AS role,
               NOT (account.is_platform_admin OR membership.role='network_admin') AS role_editable
        FROM user_data membership
        JOIN networks network ON network.id = membership.network_id
        JOIN users account ON account.id = membership.user_id
        LEFT JOIN role_assignments assignment
          ON assignment.scope_type='network' AND assignment.network_id=membership.network_id
         AND assignment.site_id IS NULL AND assignment.user_id=membership.user_id
        LEFT JOIN roles network_role ON network_role.id=assignment.role_id
        LEFT JOIN LATERAL (
          SELECT role.role_key FROM roles role
          WHERE role.definition_state='defined' AND role.is_default
            AND (role.scope_type='platform' OR (role.scope_type='network' AND role.network_id=membership.network_id))
          ORDER BY CASE role.scope_type WHEN 'network' THEN 0 ELSE 1 END LIMIT 1
        ) default_role ON TRUE
        WHERE membership.user_id=$1::BIGINT AND membership.record_type='membership'
        ORDER BY network.name, membership.id`, [id]);
      const membershipsByNetwork = new Map<string, PlatformUser['memberships'][number]>();
      for (const membership of memberships.rows) {
        const value = {
          network_id: membership.network_id,
          network_name: membership.network_name,
          member_slug: membership.member_slug,
          role: membership.role,
          status: membership.status,
          joined_at: membership.joined_at,
          role_editable: membership.role_editable,
          sites: [],
        } satisfies PlatformUser['memberships'][number];
        membershipsByNetwork.set(value.network_id, value);
      }
      const sites = await client.query<SiteAccessRow>(`
        SELECT membership.network_id::TEXT AS network_id, site.id::TEXT AS site_id,
               site.name AS site_name, site.url AS site_url, site_role.role_key
        FROM user_data membership
        JOIN sites site ON site.network_id=membership.network_id
        LEFT JOIN role_assignments assignment
          ON assignment.scope_type='site' AND assignment.network_id=membership.network_id
         AND assignment.site_id=site.id AND assignment.user_id=membership.user_id
        LEFT JOIN roles site_role ON site_role.id=assignment.role_id
        WHERE membership.user_id=$1::BIGINT AND membership.record_type='membership'
        ORDER BY membership.network_id, site.is_primary DESC, site.name, site.id`, [id]);
      for (const site of sites.rows) {
        const membership = membershipsByNetwork.get(site.network_id);
        if (membership) membership.sites.push({ site_id: site.site_id, site_name: site.site_name, site_url: site.site_url, role: site.role_key ?? null });
      }
      return {
        id: row.id,
        display_name: row.display_name,
        email: row.email,
        phone: row.phone,
        status: row.status,
        locale: row.locale,
        timezone: row.timezone,
        platform_admin: row.platform_admin,
        email_verified_at: row.email_verified_at,
        created_at: row.created_at,
        updated_at: row.updated_at,
        memberships: [...membershipsByNetwork.values()],
      } satisfies PlatformUser;
    });
  }

  async updatePlatformUser(tenant: TenantContext, actor: Actor, userId: string, input: UpdatePlatformUserInput): Promise<PlatformUser> {
    requirePlatform(actor);
    const id = requireId(userId);
    const normalized = normalizePlatformUser(input);
    await this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, platformAdmin: true }, async (client) => {
      try {
        const result = await client.query(`UPDATE users SET display_name=$2,email=$3,phone=$4,status=$5,locale=$6,timezone=$7 WHERE id=$1::BIGINT`, [id, normalized.display_name, normalized.email, normalized.phone, normalized.status, normalized.locale, normalized.timezone]);
        if (result.rowCount !== 1) throw new PlatformUserNotFoundError();
      } catch (error) { throw mapUserMutationError(error); }
    });
    return this.getPlatformUser(tenant, actor, id);
  }

  async updatePlatformUserMembership(tenant: TenantContext, actor: Actor, userId: string, networkId: string, input: UpdateUserMembershipInput): Promise<Resource> {
    requirePlatform(actor);
    const id = requireId(userId);
    const network = requireId(networkId);
    const status = requireStatus(input.status);
    await this.updateMembership(tenant, actor, id, network, status, true);
    return { id };
  }

  async regeneratePlatformUserMemberSlug(tenant: TenantContext, actor: Actor, userId: string, networkId: string, input: RegenerateMemberSlugInput): Promise<MemberSlugResult> {
    requirePlatform(actor);
    const memberSlug = await this.regenerateSlug(tenant, actor, requireId(userId), requireId(networkId), input, true);
    return { member_slug: memberSlug };
  }

  async assignPlatformUserNetworkRole(tenant: TenantContext, actor: Actor, userId: string, networkId: string, input: AssignUserRoleInput): Promise<BulkAssignAdminRoleResult> {
    requirePlatform(actor);
    return this.assignRole(tenant, actor, requireId(userId), { scopeType: 'network', networkId: requireId(networkId) }, input);
  }

  async assignPlatformUserSiteRole(tenant: TenantContext, actor: Actor, userId: string, networkId: string, siteId: string, input: AssignUserRoleInput): Promise<BulkAssignAdminRoleResult> {
    requirePlatform(actor);
    return this.assignRole(tenant, actor, requireId(userId), { scopeType: 'site', networkId: requireId(networkId), siteId: requireId(siteId) }, input);
  }

  async updateNetworkUserMembership(tenant: TenantContext, actor: Actor & { networkAdmin?: boolean }, userId: string, input: UpdateUserMembershipInput): Promise<Resource> {
    requireNetwork(actor);
    const id = requireId(userId);
    await this.updateMembership(tenant, actor, id, tenant.network_id, requireStatus(input.status), Boolean(actor.platformAdmin));
    return { id };
  }

  async regenerateNetworkUserMemberSlug(tenant: TenantContext, actor: Actor & { networkAdmin?: boolean }, userId: string, input: RegenerateMemberSlugInput): Promise<MemberSlugResult> {
    requireNetwork(actor);
    return { member_slug: await this.regenerateSlug(tenant, actor, requireId(userId), tenant.network_id, input, Boolean(actor.platformAdmin)) };
  }

  async assignNetworkUserSiteRole(tenant: TenantContext, actor: Actor & { networkAdmin?: boolean }, userId: string, siteId: string, input: AssignUserRoleInput): Promise<BulkAssignAdminRoleResult> {
    requireNetwork(actor);
    return this.assignRole(tenant, actor, requireId(userId), { scopeType: 'site', networkId: tenant.network_id, siteId: requireId(siteId) }, input);
  }

  async assignSiteAdminUserRole(tenant: TenantContext, actor: Actor & { networkAdmin?: boolean; siteAdmin?: boolean }, userId: string, input: AssignUserRoleInput): Promise<BulkAssignAdminRoleResult> {
    requireSite(actor);
    return this.assignRole(tenant, actor, requireId(userId), { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id }, input);
  }

  private async updateMembership(
    tenant: TenantContext,
    actor: Actor & { networkAdmin?: boolean },
    userId: string,
    networkId: string,
    status: UpdateUserMembershipInput['status'],
    platform: boolean,
  ): Promise<void> {
    if (!platform && networkId !== tenant.network_id) throw new PlatformUsersInputError();
    await this.runTransaction(userTransactionContext(tenant, actor, networkId, platform), async (client) => {
      const result = await client.query(`
        INSERT INTO user_data (
          network_id, user_id, record_type, member_slug, role, status,
          joined_at, member_type_key
        )
        SELECT $1::BIGINT, account.id, 'membership', inherited.member_slug,
               inherited.network_role, $3, inherited.joined_at, inherited.member_type_key
        FROM users AS account
        JOIN effective_network_membership($1::BIGINT, account.id) AS inherited ON TRUE
        WHERE account.id=$2::BIGINT
          AND ($4 OR NOT (account.is_platform_admin OR inherited.network_role='network_admin'))
        ON CONFLICT (network_id, membership_user_id)
        DO UPDATE SET status=EXCLUDED.status`,
      [networkId, userId, status, platform]);
      if (result.rowCount !== 1) throw new PlatformUserNotFoundError();
    });
  }

  private async regenerateSlug(
    tenant: TenantContext,
    actor: Actor & { networkAdmin?: boolean },
    userId: string,
    networkId: string,
    input: RegenerateMemberSlugInput,
    platform: boolean,
  ): Promise<string> {
    const expected = input.expected_member_slug?.trim();
    if (!expected || [...expected].length > 120 || (!platform && networkId !== tenant.network_id)) throw new PlatformUsersInputError();
    return this.runTransaction(userTransactionContext(tenant, actor, networkId, platform), async (client) => {
      await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('alumnicommons.member-slug:' || $1,0))`, [networkId]);
      const current = await client.query<{
        member_slug: string; network_role: 'member' | 'network_admin';
        membership_status: 'active' | 'inactive' | 'blocked'; joined_at: string;
        member_type_key: string | null;
      }>(`
        SELECT inherited.member_slug, inherited.network_role,
               inherited.membership_status, inherited.joined_at,
               inherited.member_type_key
        FROM users account
        JOIN effective_network_membership($1::BIGINT, account.id) inherited ON TRUE
        WHERE account.id=$2::BIGINT
          AND ($3 OR NOT (account.is_platform_admin OR inherited.network_role='network_admin'))`,
      [networkId, userId, platform]);
      const inherited = current.rows[0];
      const currentSlug = inherited?.member_slug;
      if (!currentSlug) throw new PlatformUserNotFoundError();
      if (currentSlug !== expected) return currentSlug;
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const candidate = randomBytes(16).toString('hex');
        await client.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
          [`member-slug:${candidate}`],
        );
        const updated = await client.query(`
          INSERT INTO user_data (
            network_id, user_id, record_type, member_slug, role, status,
            joined_at, member_type_key
          )
          SELECT $1::BIGINT, $2::BIGINT, 'membership', $3, $4, $5, $6::TIMESTAMPTZ, $7
          WHERE NOT EXISTS (
              SELECT 1 FROM user_data collision
              WHERE collision.record_type='membership'
                AND collision.member_slug=$3
          )
          ON CONFLICT (network_id, membership_user_id)
          DO UPDATE SET member_slug=EXCLUDED.member_slug`, [
          networkId, userId, candidate, inherited.network_role,
          inherited.membership_status, inherited.joined_at, inherited.member_type_key,
        ]);
        if (updated.rowCount === 1) return candidate;
      }
      throw new PlatformUsersConflictError();
    });
  }

  private async assignRole(
    tenant: TenantContext,
    actor: Actor & { networkAdmin?: boolean; siteAdmin?: boolean },
    userId: string,
    scope: RoleScope,
    input: AssignUserRoleInput,
  ): Promise<BulkAssignAdminRoleResult> {
    const roles = this.roles;
    if (!roles) throw new Error('Platform user role service is not configured.');
    return roles.bulkAssign(roleContext(tenant, actor, scope), scope, {
      scope_type: scope.scopeType as 'network' | 'site',
      role_key: input.role_key,
      user_ids: [userId],
    });
  }

  async list(tenant: TenantContext, actor: Actor, query: Query): Promise<PlatformUserPage> {
    if (!actor.userId || !actor.platformAdmin) throw new PlatformUsersForbiddenError();
    validatePage(query);
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, platformAdmin: true }, async (client) => {
      const search = normalizeSearch(query.search);
      const args = [search, query.limit, query.offset];
      const where = `($1='' OR u.display_name ILIKE '%' || $1 || '%' ESCAPE E'\\\\' OR u.email ILIKE '%' || $1 || '%' ESCAPE E'\\\\')`;
      const count = await client.query<{ total: string }>(
        `SELECT COUNT(*)::TEXT AS total FROM users u WHERE ${where}`,
        [search],
      );
      const rows = await client.query<{ id: string; display_name: string; email: string; status: 'active'|'inactive'|'blocked'; platform_admin: boolean; membership_count: string; created_at: string }>(`SELECT u.id::TEXT AS id,u.display_name,u.email,u.status,u.is_platform_admin AS platform_admin,COUNT(m.id)::TEXT AS membership_count,u.created_at::TEXT AS created_at FROM users u LEFT JOIN user_data m ON m.user_id=u.id AND m.record_type='membership' AND m.status='active' WHERE ${where} GROUP BY u.id ORDER BY u.display_name,u.id LIMIT $2 OFFSET $3`, args);
      const total = parseDatabaseCount(count.rows[0]?.total ?? '0', userCountMessages);
      return { items: rows.rows.map((row) => ({ id: row.id, display_name: row.display_name, email: row.email, status: row.status, platform_admin: row.platform_admin, membership_count: parseDatabaseCount(row.membership_count), created_at: row.created_at })), page: { limit: query.limit, offset: query.offset, total, has_more: query.offset + rows.rows.length < total } };
    });
  }

  async listNetwork(tenant: TenantContext, actor: Actor & { networkAdmin?: boolean }, query: ScopedUserQuery): Promise<NetworkAdminUserPage> {
    if (!actor.userId || (!actor.platformAdmin && !actor.networkAdmin)) throw new PlatformUsersForbiddenError();
    return this.members(tenant, actor, query);
  }

  async listSite(tenant: TenantContext, actor: Actor & { siteAdmin?: boolean }, query: Query): Promise<NetworkAdminUserPage> {
    if (!actor.userId || (!actor.platformAdmin && !('networkAdmin' in actor && actor.networkAdmin) && !actor.siteAdmin)) throw new PlatformUsersForbiddenError();
    return this.members(tenant, actor, { ...query, roleScope: 'site' });
  }

  async getNetwork(tenant: TenantContext, actor: Actor & { networkAdmin?: boolean }, userId: string, roleScope: 'network' | 'site'): Promise<NetworkAdminUser> {
    if (!actor.userId || (!actor.platformAdmin && !actor.networkAdmin)) throw new PlatformUsersForbiddenError();
    return this.member(tenant, actor, userId, roleScope);
  }

  async getSite(tenant: TenantContext, actor: Actor & { siteAdmin?: boolean }, userId: string): Promise<NetworkAdminUser> {
    if (!actor.userId || (!actor.platformAdmin && !('networkAdmin' in actor && actor.networkAdmin) && !actor.siteAdmin)) throw new PlatformUsersForbiddenError();
    return this.member(tenant, actor, userId, 'site');
  }

  private async members(tenant: TenantContext, actor: Actor, query: ScopedUserQuery): Promise<NetworkAdminUserPage> {
    validatePage(query);
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, platformAdmin: Boolean(actor.platformAdmin), networkAdmin: Boolean((actor as Actor & { networkAdmin?: boolean }).networkAdmin), siteAdmin: Boolean((actor as Actor & { siteAdmin?: boolean }).siteAdmin) }, async (client) => {
      const search = normalizeSearch(query.search);
      const args = [tenant.network_id, search, query.limit, query.offset, query.roleScope, tenant.site_id];
      const effectiveWhere = `($2='' OR u.display_name ILIKE '%' || $2 || '%' ESCAPE E'\\\\'
          OR u.email ILIKE '%' || $2 || '%' ESCAPE E'\\\\'
          OR m.member_slug ILIKE '%' || $2 || '%' ESCAPE E'\\\\')`;
      const rows = await client.query<NetworkAdminDirectoryPageRow>(`
        WITH matching_members AS MATERIALIZED (
          SELECT u.id AS user_id, u.display_name, u.email, u.is_platform_admin,
                 m.member_slug, m.network_role, m.membership_status, m.joined_at
          FROM effective_network_memberships($1::BIGINT) m
          JOIN users u ON u.id=m.user_id
          WHERE ${effectiveWhere}
        ), selected_page AS MATERIALIZED (
          SELECT *
          FROM matching_members
          ORDER BY display_name, user_id
          LIMIT $3 OFFSET $4
        ), page_total AS (
          SELECT COUNT(*)::TEXT AS total FROM matching_members
        )
        SELECT page_total.total,
               CASE WHEN page.user_id IS NULL THEN NULL ELSE jsonb_build_object(
                 'id', page.user_id::TEXT,
                 'display_name', page.display_name,
                 'email', page.email,
                 'member_slug', page.member_slug,
                 'role', ${effectiveRoleExpression('$5', 'page', 'page')},
                 'status', page.membership_status,
                 'joined_at', page.joined_at::TEXT,
                 'role_editable', NOT (page.is_platform_admin OR page.network_role='network_admin')
               ) END AS item
        FROM page_total
        LEFT JOIN selected_page page ON TRUE
        ${effectiveRoleJoins('$1', '$5', '$6', 'page')}
        ORDER BY page.display_name NULLS LAST, page.user_id NULLS LAST`, args);
      const total = parseDatabaseCount(rows.rows[0]?.total ?? '0', userCountMessages);
      const items = rows.rows.flatMap((row) => row.item ? [row.item] : []);
      return {
        items,
        page: {
          limit: query.limit,
          offset: query.offset,
          total,
          has_more: query.offset + items.length < total,
        },
      };
    });
  }

  private async member(tenant: TenantContext, actor: Actor, userId: string, roleScope: 'network' | 'site'): Promise<NetworkAdminUser> {
    const id = requireId(userId);
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, platformAdmin: Boolean(actor.platformAdmin), networkAdmin: Boolean((actor as Actor & { networkAdmin?: boolean }).networkAdmin), siteAdmin: Boolean((actor as Actor & { siteAdmin?: boolean }).siteAdmin) }, async (client) => {
      const result = await client.query<NetworkAdminUserRow>(`
        SELECT u.id::TEXT AS id, u.display_name, u.email, u.phone,
               u.status AS global_status, u.locale, u.timezone,
               u.email_verified_at::TEXT AS email_verified_at, m.member_slug,
               ${effectiveRoleExpression('$3')} AS role,
               m.membership_status AS status, m.joined_at::TEXT AS joined_at,
               NOT (u.is_platform_admin OR m.network_role='network_admin') AS role_editable
        FROM users u
        JOIN effective_network_membership($2::BIGINT, u.id) m ON TRUE
        ${effectiveRoleJoins('$2', '$3', '$4')}
        WHERE u.id=$1::BIGINT
        LIMIT 1`, [id, tenant.network_id, roleScope, tenant.site_id]);
      const row = result.rows[0];
      if (!row) throw new PlatformUserNotFoundError();
      const siteRows = await client.query<UserSiteAccessRow>(`
        SELECT site.id::TEXT AS site_id, site.name AS site_name, site.url AS site_url,
               assigned_role.role_key AS role
        FROM sites site
        LEFT JOIN role_assignments assignment
          ON assignment.scope_type='site' AND assignment.network_id=site.network_id
         AND assignment.site_id=site.id AND assignment.user_id=$2::BIGINT
        LEFT JOIN roles assigned_role ON assigned_role.id=assignment.role_id
        WHERE site.network_id=$1::BIGINT AND ($3='network' OR site.id=$4::BIGINT)
        ORDER BY site.is_primary DESC, site.name, site.id`,
      [tenant.network_id, id, roleScope, tenant.site_id]);
      return { ...row, sites: siteRows.rows };
    });
  }
}

const userCountMessages = {
  invalid: 'The user count is invalid.',
  overflow: 'The user count is invalid.',
} as const;

type NetworkAdminUserSummaryRow = NetworkAdminUserPage['items'][number];
type NetworkAdminDirectoryPageRow = { total: string; item: NetworkAdminUserSummaryRow | null };
type NetworkAdminUserRow = Omit<NetworkAdminUser, 'sites'>;
type UserSiteAccessRow = NetworkAdminUser['sites'][number];

function effectiveRoleExpression(scopeParameter: string, userAlias = 'u', membershipAlias = 'm'): string {
  return `CASE
    WHEN (${userAlias}.is_platform_admin OR ${membershipAlias}.network_role='network_admin') AND ${scopeParameter}='site' THEN 'admin'
    WHEN ${userAlias}.is_platform_admin OR ${membershipAlias}.network_role='network_admin' THEN 'network_admin'
    ELSE COALESCE(assigned_role.role_key, default_role.role_key, 'user')
  END`;
}

function effectiveRoleJoins(networkParameter: string, scopeParameter: string, siteParameter: string, membershipAlias = 'm'): string {
  return `LEFT JOIN LATERAL (
    SELECT role.role_key
    FROM role_assignments assignment
    JOIN roles role ON role.id=assignment.role_id
    LEFT JOIN network_ancestor_chain(${networkParameter}::BIGINT) ancestor
      ON assignment.scope_type='network' AND ancestor.network_id=assignment.network_id
    WHERE assignment.user_id=${membershipAlias}.user_id
      AND ((${scopeParameter}='site' AND assignment.scope_type='site' AND assignment.site_id=${siteParameter}::BIGINT)
           OR (assignment.scope_type='network' AND ancestor.network_id IS NOT NULL))
    ORDER BY CASE assignment.scope_type WHEN 'site' THEN 0 ELSE 1 END,
             ancestor.depth DESC NULLS LAST
    LIMIT 1
  ) assigned_role ON TRUE
  LEFT JOIN LATERAL (
    SELECT role.role_key
    FROM roles role
    LEFT JOIN network_ancestor_chain(${networkParameter}::BIGINT) ancestor
      ON role.scope_type='network' AND ancestor.network_id=role.network_id
    WHERE role.definition_state='defined' AND role.is_default
      AND ((${scopeParameter}='site' AND role.scope_type='site' AND role.network_id=${networkParameter}::BIGINT AND role.site_id=${siteParameter}::BIGINT)
           OR (role.scope_type='network' AND ancestor.network_id IS NOT NULL AND role.site_id IS NULL)
           OR role.scope_type='platform')
    ORDER BY CASE role.scope_type WHEN 'site' THEN 0 WHEN 'network' THEN 1 ELSE 2 END,
             ancestor.depth DESC NULLS LAST
    LIMIT 1
  ) default_role ON TRUE`;
}

function requirePlatform(actor: Actor): void {
  if (!actor.userId || !actor.platformAdmin) throw new PlatformUsersForbiddenError();
}

function requireNetwork(actor: Actor & { networkAdmin?: boolean }): void {
  if (!actor.userId || (!actor.platformAdmin && !actor.networkAdmin)) throw new PlatformUsersForbiddenError();
}

function requireSite(actor: Actor & { networkAdmin?: boolean; siteAdmin?: boolean }): void {
  if (!actor.userId || (!actor.platformAdmin && !actor.networkAdmin && !actor.siteAdmin)) throw new PlatformUsersForbiddenError();
}

function requireId(value: string): string {
  if (!/^[1-9][0-9]*$/u.test(value)) throw new PlatformUsersInputError();
  return value;
}

function requireStatus(value: unknown): UpdateUserMembershipInput['status'] {
  if (value !== 'active' && value !== 'inactive' && value !== 'blocked') throw new PlatformUsersInputError();
  return value;
}

function validatePage(query: Query): void {
  if (!Number.isSafeInteger(query.limit) || query.limit < 1 || query.limit > 200
    || !Number.isSafeInteger(query.offset) || query.offset < 0) {
    throw new PlatformUsersInputError();
  }
}

function normalizeSearch(value: string | undefined): string {
  const normalized = value?.trim() ?? '';
  if ([...normalized].length > 100) throw new PlatformUsersInputError();
  return normalized.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_');
}

function selectedScope(scopeType: 'network' | 'site', networkId: string, siteId?: string): RoleScope {
  const network = requireId(networkId);
  if (scopeType === 'network') {
    if (siteId !== undefined) throw new PlatformUsersInputError();
    return { scopeType, networkId: network };
  }
  if (!siteId) throw new PlatformUsersInputError();
  return { scopeType, networkId: network, siteId: requireId(siteId) };
}

function roleContext(
  tenant: TenantContext,
  actor: RoleActor,
  scope: RoleScope,
): AdminRequestContext {
  return {
    tenant,
    actor,
    transactionContext: {
      networkId: scope.networkId,
      siteId: scope.siteId,
      userId: actor.userId,
      platformAdmin: actor.platformAdmin ?? false,
      networkAdmin: actor.networkAdmin ?? false,
      siteAdmin: actor.siteAdmin ?? false,
    },
  };
}

function userTransactionContext(
  tenant: TenantContext,
  actor: Actor & { networkAdmin?: boolean },
  networkId: string,
  platform: boolean,
  siteId = tenant.site_id,
): TransactionContext {
  return {
    networkId,
    siteId,
    userId: actor.userId,
    platformAdmin: platform && Boolean(actor.platformAdmin),
    networkAdmin: !platform && Boolean(actor.networkAdmin),
  };
}

function normalizePlatformUser(input: UpdatePlatformUserInput): UpdatePlatformUserInput {
  const displayName = input.display_name?.trim();
  const email = input.email?.trim().toLocaleLowerCase();
  const phone = input.phone?.trim() || null;
  const locale = input.locale?.trim();
  const timezone = input.timezone?.trim();
  if (!displayName || [...displayName].length > 160 || !email || email.length > 255
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)
    || (phone !== null && !/^\+[1-9][0-9]{1,14}$/u.test(phone))
    || !/^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})*$/u.test(locale)
    || locale.length > 20 || !timezone || timezone.length > 64) throw new PlatformUsersInputError();
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone }).format();
  } catch {
    throw new PlatformUsersInputError();
  }
  return { display_name: displayName, email, phone, status: requireStatus(input.status), locale, timezone };
}

function mapUserMutationError(error: unknown): unknown {
  if (error instanceof PlatformUserNotFoundError) return error;
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  if (code === '23505') return new PlatformUsersConflictError();
  return error;
}
