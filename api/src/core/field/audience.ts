import type { FieldAudienceContext } from '@alumnicommons/field';
import type { PoolClient } from 'pg';
import { withReadOnlyTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { RoleAuthorizationService } from '../roles/service.ts';

export type FieldAudienceActor = {
  userId: string;
  platformAdmin: boolean;
  networkAdmin: boolean;
  siteAdmin: boolean;
};

export type FieldAudienceResolution = {
  context: FieldAudienceContext;
  networkMember: boolean;
};

export interface FieldAudienceResolverContract {
  resolve(
    tenant: TenantContext,
    actor: FieldAudienceActor,
    client?: PoolClient,
  ): Promise<FieldAudienceResolution>;
}

type AudienceFactsRow = {
  network_member: boolean;
  member_type_key: string | null;
  user_memberships: string[];
};

type TransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class FieldAudienceResolver implements FieldAudienceResolverContract {
  readonly #roles: Pick<RoleAuthorizationService, 'audienceRoleKeys'>;
  readonly #runTransaction: TransactionRunner;

  constructor(
    roles: Pick<RoleAuthorizationService, 'audienceRoleKeys'>,
    runTransaction: TransactionRunner = withReadOnlyTransaction,
  ) {
    this.#roles = roles;
    this.#runTransaction = runTransaction;
  }

  resolve(
    tenant: TenantContext,
    actor: FieldAudienceActor,
    client?: PoolClient,
  ): Promise<FieldAudienceResolution> {
    const operation = (transactionClient: PoolClient) => this.#resolve(
      transactionClient,
      tenant,
      actor,
    );
    return client
      ? operation(client)
      : this.#runTransaction(transactionContext(tenant, actor), operation);
  }

  async #resolve(
    client: PoolClient,
    tenant: TenantContext,
    actor: FieldAudienceActor,
  ): Promise<FieldAudienceResolution> {
    const facts = await audienceFacts(client, tenant, actor.userId);
    const roles = await this.#roles.audienceRoleKeys(
      { ...actor, networkId: tenant.network_id },
      { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id },
      transactionContext(tenant, actor),
      client,
    );
    return {
      context: {
        roles,
        member_types: facts.member_type_key ? [facts.member_type_key] : [],
        user_memberships: facts.user_memberships,
      },
      networkMember: facts.network_member,
    };
  }
}

async function audienceFacts(
  client: PoolClient,
  tenant: TenantContext,
  userId: string,
): Promise<AudienceFactsRow> {
  const result = await client.query<AudienceFactsRow>(`
    SELECT membership.membership_id IS NOT NULL AS network_member,
           membership.member_type_key,
           COALESCE(
             ARRAY_AGG(DISTINCT plan.plan_key ORDER BY plan.plan_key)
               FILTER (WHERE plan.plan_key IS NOT NULL),
             ARRAY[]::TEXT[]
           ) AS user_memberships
    FROM (SELECT 1) AS seed
    LEFT JOIN LATERAL effective_network_membership($1::BIGINT, $2::BIGINT) AS membership
      ON membership.membership_status = 'active'
    LEFT JOIN user_memberships AS user_membership
      ON user_membership.network_id = $1::BIGINT
     AND user_membership.user_id = $2::BIGINT
     AND user_membership.status = 'active'
     AND user_membership.started_at <= NOW()
     AND (user_membership.expires_at IS NULL OR user_membership.expires_at > NOW())
    LEFT JOIN user_membership_plans AS plan
      ON plan.id = user_membership.user_membership_plan_id
     AND plan.network_id = user_membership.network_id
    GROUP BY membership.membership_id, membership.member_type_key
  `, [tenant.network_id, userId]);
  const row = result.rows[0];
  return row ?? { network_member: false, member_type_key: null, user_memberships: [] };
}

function transactionContext(tenant: TenantContext, actor: FieldAudienceActor): TransactionContext {
  return {
    networkId: tenant.network_id,
    siteId: tenant.site_id,
    userId: actor.userId,
    platformAdmin: actor.platformAdmin,
    networkAdmin: actor.networkAdmin,
    siteAdmin: actor.siteAdmin,
  };
}
