import type { ListAccessibleNetworksQuery, NetworkAccessPage } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { normalizePageInput } from '../pagination.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import {
  AccessibleNetworksRepository,
  type NetworkActor,
} from './repository.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';

const MAXIMUM_PAGE_SIZE = 200;

export type AccessibleNetworksRepositoryContract = Pick<AccessibleNetworksRepository, 'list'>;
export type TransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class AccessibleNetworksService {
  private readonly repository: AccessibleNetworksRepositoryContract;
  private readonly runTransaction: TransactionRunner;
  private readonly hooks?: CoreHooks;

  constructor(
    repository: AccessibleNetworksRepositoryContract = new AccessibleNetworksRepository(),
    runTransaction: TransactionRunner = withTransaction,
    hooks?: CoreHooks,
  ) {
    this.repository = repository;
    this.runTransaction = runTransaction;
    this.hooks = hooks;
  }

  async list(
    tenant: TenantContext,
    actor: NetworkActor,
    input: ListAccessibleNetworksQuery = {},
  ): Promise<NetworkAccessPage> {
    requirePositiveIdentifier(actor.userId);
    const page = normalizePageInput(input, MAXIMUM_PAGE_SIZE);
    const result = await this.runTransaction({
      networkId: tenant.network_id,
      siteId: tenant.site_id,
      userId: actor.userId,
      platformAdmin: actor.platformAdmin,
    }, (client) => this.repository.list(client, actor, page));
    await this.hooks?.doAction('core.networks.listed', tenant, actor, result);
    return this.hooks
      ? this.hooks.applyFilters('core.networks.list', result, tenant, actor, input)
      : result;
  }
}

function requirePositiveIdentifier(value: string): void {
  if (!/^[1-9][0-9]*$/u.test(value)) throw new Error('Authenticated user is invalid.');
}
