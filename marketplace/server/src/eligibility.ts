import type {
  MarketplaceActor,
  MarketplaceDatabaseClient,
  MarketplaceSubmitterEligibility,
  MarketplaceTransactionContext,
} from './types.ts';

const MEMBER_TYPE_KEY = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;

type MarketplaceEligibilityTransactionRunner = <T>(
  context: MarketplaceTransactionContext,
  operation: (client: MarketplaceDatabaseClient) => Promise<T>,
) => Promise<T>;

export const DEFAULT_MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY = 'developer';

export function marketplaceSubmitterMemberTypeKey(value: unknown = process.env.MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY
  ?? DEFAULT_MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY): string {
  if (typeof value !== 'string' || value.length > 100 || !MEMBER_TYPE_KEY.test(value)) {
    throw new Error('MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY is invalid.');
  }
  return value;
}

export class PostgreSQLMarketplaceSubmitterEligibility implements MarketplaceSubmitterEligibility {
  readonly #memberTypeKey: string;
  readonly #runTransaction: MarketplaceEligibilityTransactionRunner;

  constructor(
    memberTypeKey = process.env.MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY
      ?? DEFAULT_MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY,
    runTransaction: MarketplaceEligibilityTransactionRunner,
  ) {
    this.#memberTypeKey = marketplaceSubmitterMemberTypeKey(memberTypeKey);
    this.#runTransaction = runTransaction;
  }

  eligible(actor: MarketplaceActor): Promise<boolean> {
    return this.#runTransaction(transactionContext(actor), async (client) => {
      const result = await client.query<{ eligible: boolean }>(`
        SELECT EXISTS (
          SELECT 1
          FROM effective_network_membership($1::BIGINT, $2::BIGINT) AS membership
          WHERE membership.membership_status = 'active'
            AND membership.member_type_key = $3
            AND effective_member_type_id($1::BIGINT, membership.member_type_key) IS NOT NULL
        ) AS eligible
      `, [actor.network_id, actor.user_id, this.#memberTypeKey]);
      return result.rows[0]?.eligible === true;
    });
  }
}

function transactionContext(actor: MarketplaceActor): MarketplaceTransactionContext {
  return {
    userId: actor.user_id,
    networkId: actor.network_id,
    siteId: actor.site_id,
    platformAdmin: actor.platform_admin,
    networkAdmin: actor.network_admin,
  };
}
