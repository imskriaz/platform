import type { PlatformDashboard } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

export type DashboardRepository = {
  read(client: PoolClient): Promise<PlatformDashboard>;
};

export class PlatformDashboardRepository implements DashboardRepository {
  async read(client: PoolClient): Promise<PlatformDashboard> {
    const result = await client.query<PlatformDashboardRow>(`
      SELECT
        (SELECT COUNT(*)::TEXT FROM networks) AS network_count,
        (SELECT COUNT(*)::TEXT FROM sites) AS site_count,
        (SELECT COUNT(*)::TEXT FROM user_data WHERE record_type = 'membership' AND status = 'active') AS active_user_count,
        (SELECT COUNT(*)::TEXT FROM post WHERE status = 'published') AS published_post_count
    `);
    const row = result.rows[0];
    if (!row) throw new Error('Platform dashboard data is unavailable.');
    return {
      network_count: count(row.network_count),
      site_count: count(row.site_count),
      active_user_count: count(row.active_user_count),
      published_post_count: count(row.published_post_count),
    };
  }
}

export class PlatformDashboardService {
  private readonly repository: DashboardRepository;
  private readonly runTransaction: typeof withTransaction;

  constructor(
    repository: DashboardRepository = new PlatformDashboardRepository(),
    runTransaction: typeof withTransaction = withTransaction,
  ) {
    this.repository = repository;
    this.runTransaction = runTransaction;
  }

  read(tenant: TenantContext, actor: { userId: string; platformAdmin: boolean }): Promise<PlatformDashboard> {
    if (!actor.platformAdmin || !/^[1-9][0-9]*$/u.test(actor.userId)) {
      throw new Error('Platform administrator authority is required.');
    }
    const context: TransactionContext = {
      networkId: tenant.network_id,
      siteId: tenant.site_id,
      userId: actor.userId,
      platformAdmin: true,
    };
    return this.runTransaction(context, (client) => this.repository.read(client));
  }
}

type PlatformDashboardRow = {
  network_count: string;
  site_count: string;
  active_user_count: string;
  published_post_count: string;
};

function count(value: string): number {
  if (!/^(?:0|[1-9][0-9]*)$/u.test(value)) throw new Error('Platform dashboard count is invalid.');
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw new Error('Platform dashboard count exceeds safe bounds.');
  return result;
}
