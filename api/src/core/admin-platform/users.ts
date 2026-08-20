import type { NetworkAdminUser, NetworkAdminUserPage, PlatformUserPage } from '@alumnicommons/api-client';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { PoolClient } from 'pg';

type Query = { search?: string; status?: 'active' | 'inactive' | 'blocked'; limit: number; offset: number };
type Actor = { userId: string; platformAdmin?: boolean };
type Runner = <T>(context: TransactionContext, operation: (client: PoolClient) => Promise<T>) => Promise<T>;

export class PlatformUsersForbiddenError extends Error {}

export class PlatformUserDirectoryService {
  private readonly runTransaction: Runner;
  constructor(runTransaction: Runner = withTransaction) { this.runTransaction = runTransaction; }

  async list(tenant: TenantContext, actor: Actor, query: Query): Promise<PlatformUserPage> {
    if (!actor.userId || !actor.platformAdmin) throw new PlatformUsersForbiddenError();
    if (!Number.isSafeInteger(query.limit) || query.limit < 1 || query.limit > 200 || !Number.isSafeInteger(query.offset) || query.offset < 0) throw new Error('The user query is invalid.');
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, platformAdmin: true }, async (client) => {
      const search = query.search ?? '';
      const args = [search, query.status ?? '', query.limit, query.offset];
      const where = `($1='' OR u.display_name ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%') AND ($2='' OR u.status=$2)`;
      const count = await client.query<{ total: string }>(`SELECT COUNT(*)::TEXT AS total FROM users u WHERE ${where}`, args);
      const rows = await client.query<{ id: string; display_name: string; email: string; status: 'active'|'inactive'|'blocked'; platform_admin: boolean; membership_count: string; created_at: string }>(`SELECT u.id::TEXT AS id,u.display_name,u.email,u.status,u.is_platform_admin AS platform_admin,COUNT(m.id)::TEXT AS membership_count,u.created_at::TEXT AS created_at FROM users u LEFT JOIN user_data m ON m.user_id=u.id AND m.record_type='membership' WHERE ${where} GROUP BY u.id ORDER BY u.display_name,u.id LIMIT $3 OFFSET $4`, args);
      const total = Number(count.rows[0]?.total ?? 0);
      if (!Number.isSafeInteger(total)) throw new Error('The user count is invalid.');
      return { items: rows.rows.map((row) => ({ id: row.id, display_name: row.display_name, email: row.email, status: row.status, platform_admin: row.platform_admin, membership_count: Number(row.membership_count), created_at: row.created_at })), page: { limit: query.limit, offset: query.offset, total, has_more: query.offset + rows.rows.length < total } };
    });
  }

  async listNetwork(tenant: TenantContext, actor: Actor & { networkAdmin?: boolean }, query: Query): Promise<NetworkAdminUserPage> {
    if (!actor.userId || (!actor.platformAdmin && !actor.networkAdmin)) throw new PlatformUsersForbiddenError();
    return this.members(tenant, actor, query);
  }

  async listSite(tenant: TenantContext, actor: Actor & { siteAdmin?: boolean }, query: Query): Promise<NetworkAdminUserPage> {
    if (!actor.userId || (!actor.platformAdmin && !('networkAdmin' in actor && actor.networkAdmin) && !actor.siteAdmin)) throw new PlatformUsersForbiddenError();
    return this.members(tenant, actor, query);
  }

  async getNetwork(tenant: TenantContext, actor: Actor & { networkAdmin?: boolean }, userId: string): Promise<NetworkAdminUser> {
    if (!actor.userId || (!actor.platformAdmin && !actor.networkAdmin)) throw new PlatformUsersForbiddenError();
    return this.member(tenant, actor, userId);
  }

  async getSite(tenant: TenantContext, actor: Actor & { siteAdmin?: boolean }, userId: string): Promise<NetworkAdminUser> {
    if (!actor.userId || (!actor.platformAdmin && !('networkAdmin' in actor && actor.networkAdmin) && !actor.siteAdmin)) throw new PlatformUsersForbiddenError();
    return this.member(tenant, actor, userId);
  }

  private async members(tenant: TenantContext, actor: Actor, query: Query): Promise<NetworkAdminUserPage> {
    if (!Number.isSafeInteger(query.limit) || query.limit < 1 || query.limit > 200 || !Number.isSafeInteger(query.offset) || query.offset < 0) throw new Error('The user query is invalid.');
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, platformAdmin: Boolean(actor.platformAdmin), networkAdmin: Boolean((actor as Actor & { networkAdmin?: boolean }).networkAdmin), siteAdmin: Boolean((actor as Actor & { siteAdmin?: boolean }).siteAdmin) }, async (client) => {
      const search = query.search ?? '';
      const args = [tenant.network_id, search, query.status ?? '', query.limit, query.offset];
      const where = `m.network_id=$1::BIGINT AND m.record_type='membership' AND ($2='' OR u.display_name ILIKE '%' || $2 || '%' OR u.email ILIKE '%' || $2 || '%') AND ($3='' OR m.status=$3)`;
      const count = await client.query<{ total: string }>(`SELECT COUNT(*)::TEXT AS total FROM user_data m JOIN users u ON u.id=m.user_id WHERE ${where}`, args);
      const rows = await client.query<{ id: string; display_name: string; email: string; member_slug: string; role: string; status: 'active'|'inactive'|'blocked'; joined_at: string }>(`SELECT u.id::TEXT AS id,u.display_name,u.email,m.member_slug,m.role,m.status,m.joined_at::TEXT AS joined_at FROM user_data m JOIN users u ON u.id=m.user_id WHERE ${where} ORDER BY u.display_name,u.id LIMIT $4 OFFSET $5`, args);
      const total = Number(count.rows[0]?.total ?? 0);
      if (!Number.isSafeInteger(total)) throw new Error('The user count is invalid.');
      return { items: rows.rows.map((row) => ({ id: row.id, display_name: row.display_name, email: row.email, member_slug: row.member_slug, role: row.role === 'administrator' ? 'Administrator' : 'User', status: row.status, joined_at: row.joined_at, role_editable: row.role !== 'administrator', sites: [] })), page: { limit: query.limit, offset: query.offset, total, has_more: query.offset + rows.rows.length < total } };
    });
  }

  private async member(tenant: TenantContext, actor: Actor, userId: string): Promise<NetworkAdminUser> {
    if (!/^[1-9][0-9]*$/u.test(userId)) throw new Error('The user identifier is invalid.');
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, platformAdmin: Boolean(actor.platformAdmin), networkAdmin: Boolean((actor as Actor & { networkAdmin?: boolean }).networkAdmin), siteAdmin: Boolean((actor as Actor & { siteAdmin?: boolean }).siteAdmin) }, async (client) => {
      const result = await client.query<{ id: string; display_name: string; email: string; phone: string | null; global_status: 'active'|'inactive'|'blocked'; locale: string; timezone: string; email_verified_at: string | null; member_slug: string; role: string; status: 'active'|'inactive'|'blocked'; joined_at: string }>(`SELECT u.id::TEXT AS id,u.display_name,u.email,u.phone,u.status AS global_status,u.locale,u.timezone,u.email_verified_at::TEXT AS email_verified_at,m.member_slug,m.role,m.status,m.joined_at::TEXT AS joined_at FROM users u JOIN user_data m ON m.user_id=u.id AND m.network_id=$2::BIGINT AND m.record_type='membership' WHERE u.id=$1::BIGINT LIMIT 1`, [userId, tenant.network_id]);
      const row = result.rows[0];
      if (!row) throw new Error('The user was not found.');
      return { id: row.id, display_name: row.display_name, email: row.email, phone: row.phone, global_status: row.global_status, locale: row.locale, timezone: row.timezone, email_verified_at: row.email_verified_at, member_slug: row.member_slug, role: row.role === 'administrator' ? 'Administrator' : 'User', status: row.status, joined_at: row.joined_at, role_editable: row.role !== 'administrator', sites: [] };
    });
  }
}
