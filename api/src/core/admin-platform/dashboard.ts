import type { PlatformDashboard } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { parseDatabaseCount } from '../pagination.ts';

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
      network_count: parseDatabaseCount(row.network_count, dashboardCountMessages),
      site_count: parseDatabaseCount(row.site_count, dashboardCountMessages),
      active_user_count: parseDatabaseCount(row.active_user_count, dashboardCountMessages),
      published_post_count: parseDatabaseCount(row.published_post_count, dashboardCountMessages),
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

const dashboardCountMessages = {
  invalid: 'Platform dashboard count is invalid.',
  overflow: 'Platform dashboard count exceeds safe bounds.',
} as const;
