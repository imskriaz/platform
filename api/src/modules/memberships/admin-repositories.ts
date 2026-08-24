import type { PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { escapeLike } from '../../core/sql.ts';
import { parseDatabaseCount } from '../../core/pagination.ts';
import { MembershipConflictError, MembershipNotFoundError } from './errors.ts';
import type {
  MembershipEligibilityField,
  MembershipEntitlement,
  MembershipListQuery,
  MembershipPage,
  MembershipRoleOption,
  NetworkPlan,
  NetworkPlanRepository,
  NetworkSubscription,
  NetworkSubscriptionCommand,
  NetworkSubscriptionListQuery,
  NetworkSubscriptionRepository,
  NetworkSubscriptionSummary,
  SaveNetworkPlanInput,
  SaveUserMembershipPlanInput,
  UserMembershipPlan,
  UserMembershipPlanRepository,
  UserMembershipPlanOptions,
} from './types.ts';

type TransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class PostgreSQLNetworkPlanRepository implements NetworkPlanRepository {
  private readonly runTransaction: TransactionRunner;

  constructor(runTransaction: TransactionRunner = withTransaction) {
    this.runTransaction = runTransaction;
  }

  list(context: TransactionContext): Promise<readonly NetworkPlan[]> {
    return this.runTransaction(context, async (client) => {
      const result = await client.query<NetworkPlanRow>(`
        SELECT id::TEXT, plan_key, name, description, status
        FROM network_plans
        ORDER BY LOWER(name), id
        LIMIT 501
      `);
      if (result.rows.length > 500) throw new Error('Network plan limit exceeded.');
      return this.withEntitlements(client, result.rows);
    });
  }

  get(planId: string, context: TransactionContext): Promise<NetworkPlan | undefined> {
    return this.runTransaction(context, async (client) => {
      const result = await client.query<NetworkPlanRow>(`
        SELECT id::TEXT, plan_key, name, description, status
        FROM network_plans WHERE id = $1::BIGINT
      `, [planId]);
      return (await this.withEntitlements(client, result.rows))[0];
    });
  }

  save(input: SaveNetworkPlanInput, context: TransactionContext): Promise<NetworkPlan> {
    return this.runTransaction(context, async (client) => {
      const result = await client.query<NetworkPlanRow>(`
        INSERT INTO network_plans (plan_key, name, description, status)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (plan_key) DO UPDATE
        SET name = EXCLUDED.name, description = EXCLUDED.description, status = EXCLUDED.status
        RETURNING id::TEXT, plan_key, name, description, status
      `, [input.plan_key, input.name, input.description, input.status]);
      const plan = result.rows[0];
      if (!plan) throw new Error('Network plan write returned no row.');
      await replaceEntitlements(client, 'network_plan_entitlements', 'network_plan_id', plan.id, undefined, input.entitlements);
      return { ...plan, entitlements: input.entitlements };
    });
  }

  private async withEntitlements(client: PoolClient, rows: readonly NetworkPlanRow[]): Promise<NetworkPlan[]> {
    const result: NetworkPlan[] = [];
    for (const row of rows) {
      result.push({ ...row, entitlements: await readEntitlements(client, 'network_plan_entitlements', 'network_plan_id', row.id) });
    }
    return result;
  }
}

export class PostgreSQLUserMembershipPlanRepository implements UserMembershipPlanRepository {
  private readonly runTransaction: TransactionRunner;

  constructor(runTransaction: TransactionRunner = withTransaction) {
    this.runTransaction = runTransaction;
  }

  list(
    networkId: string,
    query: MembershipListQuery,
    context: TransactionContext,
  ): Promise<MembershipPage<UserMembershipPlan>> {
    return this.runTransaction(context, async (client) => {
      const search = `%${escapeLike(query.search)}%`;
      const filters = `plan.network_id = $1::BIGINT
        AND ($2 = '%%' OR plan.name ILIKE $2 ESCAPE '\\' OR plan.plan_key ILIKE $2 ESCAPE '\\')
        AND ($3::TEXT IS NULL OR plan.status = $3)`;
      const [count, result] = await Promise.all([
        client.query<{ total: string }>(`SELECT COUNT(*)::TEXT AS total FROM user_membership_plans AS plan WHERE ${filters}`, [networkId, search, query.status ?? null]),
        client.query<UserMembershipPlanRow>(`${userMembershipPlanSelect}
          WHERE ${filters}
          GROUP BY plan.id, assigned_role.id, exit_role.id
          ORDER BY LOWER(plan.name), plan.id
          LIMIT $4 OFFSET $5
        `, [networkId, search, query.status ?? null, query.limit, query.offset]),
      ]);
      const items = await this.withEntitlements(client, result.rows);
      const total = parseDatabaseCount(count.rows[0]?.total ?? '0');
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

  getByKey(networkId: string, planKey: string, context: TransactionContext): Promise<UserMembershipPlan | undefined> {
    return this.runTransaction(context, async (client) => {
      const result = await client.query<UserMembershipPlanRow>(`${userMembershipPlanSelect}
        WHERE plan.network_id = $1::BIGINT AND plan.plan_key = $2
        GROUP BY plan.id, assigned_role.id, exit_role.id
      `, [networkId, planKey]);
      return (await this.withEntitlements(client, result.rows))[0];
    });
  }

  options(networkId: string, context: TransactionContext): Promise<UserMembershipPlanOptions> {
    return this.runTransaction(context, async (client) => {
      const roles = await effectiveMembershipRoles(client, networkId);
      const fields = await effectiveEligibilityFields(client, networkId, roles);
      return { roles, eligibility_fields: fields };
    });
  }

  save(networkId: string, input: SaveUserMembershipPlanInput, context: TransactionContext): Promise<UserMembershipPlan> {
    return this.runTransaction(context, async (client) => {
      const existing = await client.query<{ id: string; updated_at: string }>(`
        SELECT id::TEXT, updated_at::TEXT
        FROM user_membership_plans
        WHERE network_id = $1::BIGINT AND plan_key = $2
        FOR UPDATE
      `, [networkId, input.plan_key]);
      const current = existing.rows[0];
      if (current && input.revision !== revisionFor(current.updated_at)) throw new MembershipConflictError();
      if (!current && input.revision !== undefined) throw new MembershipNotFoundError();
      const roles = await resolveMembershipRoles(
        client,
        networkId,
        [input.assigned_role_key, input.exit_role_key],
      );
      const assignedRole = roles.get(input.assigned_role_key);
      const exitRole = roles.get(input.exit_role_key);
      if (!assignedRole || !exitRole) throw new MembershipConflictError('A selected role is not assignable.');
      const values = [
        networkId, input.plan_key, input.name, input.description, input.status,
        input.allow_self_enrollment,
        input.eligibility_conditions ? JSON.stringify(input.eligibility_conditions) : null,
        input.duration_days, assignedRole.id, exitRole.id,
      ];
      const result = current
        ? await client.query<{ id: string }>(`
            UPDATE user_membership_plans
            SET name = $3, description = $4, status = $5, allow_self_enrollment = $6,
                eligibility_conditions = $7::JSONB, duration_days = $8,
                assigned_role_id = $9::BIGINT, exit_role_id = $10::BIGINT
            WHERE id = $11::BIGINT AND network_id = $1::BIGINT
            RETURNING id::TEXT
          `, [...values, current.id])
        : await client.query<{ id: string }>(`
            INSERT INTO user_membership_plans (
              network_id, plan_key, name, description, status, allow_self_enrollment,
              eligibility_conditions, duration_days, assigned_role_id, exit_role_id
            ) VALUES ($1::BIGINT, $2, $3, $4, $5, $6, $7::JSONB, $8, $9::BIGINT, $10::BIGINT)
            ON CONFLICT (network_id, plan_key) DO NOTHING
            RETURNING id::TEXT
          `, values);
      const planId = result.rows[0]?.id;
      if (!planId) throw new MembershipConflictError();
      await replaceEntitlements(
        client,
        'user_membership_plan_entitlements',
        'user_membership_plan_id',
        planId,
        networkId,
        input.entitlements,
      );
      const plan = await readUserMembershipPlan(client, networkId, planId);
      if (!plan) throw new Error('User membership plan write returned no row.');
      return plan;
    });
  }

  delete(networkId: string, planKey: string, revision: string, context: TransactionContext): Promise<void> {
    return this.runTransaction(context, async (client) => {
      const result = await client.query<{ id: string; updated_at: string }>(`
        SELECT plan.id::TEXT, plan.updated_at::TEXT
        FROM user_membership_plans AS plan
        WHERE plan.network_id = $1::BIGINT AND plan.plan_key = $2
        FOR UPDATE OF plan
      `, [networkId, planKey]);
      const plan = result.rows[0];
      if (!plan) throw new MembershipNotFoundError();
      if (revisionFor(plan.updated_at) !== revision) throw new MembershipConflictError();
      const memberships = await client.query<{ membership_count: string }>(`
        SELECT COUNT(*)::TEXT AS membership_count
        FROM user_memberships
        WHERE network_id = $1::BIGINT AND user_membership_plan_id = $2::BIGINT
      `, [networkId, plan.id]);
      if (parseDatabaseCount(memberships.rows[0]?.membership_count ?? '0') > 0) {
        throw new MembershipConflictError('A plan with membership history cannot be deleted.');
      }
      const deleted = await client.query(`
        DELETE FROM user_membership_plans
        WHERE id = $1::BIGINT AND network_id = $2::BIGINT
      `, [plan.id, networkId]);
      if (deleted.rowCount !== 1) throw new MembershipConflictError();
    });
  }

  private async withEntitlements(client: PoolClient, rows: readonly UserMembershipPlanRow[]): Promise<UserMembershipPlan[]> {
    if (rows.length === 0) return [];
    const entitlements = await readPlanEntitlements(client, rows.map(({ id }) => id), rows[0]!.network_id);
    return rows.map((row) => mapUserMembershipPlan(row, entitlements.get(row.id) ?? []));
  }
}

export class PostgreSQLNetworkSubscriptionRepository implements NetworkSubscriptionRepository {
  private readonly runTransaction: TransactionRunner;

  constructor(runTransaction: TransactionRunner = withTransaction) {
    this.runTransaction = runTransaction;
  }

  list(
    query: NetworkSubscriptionListQuery,
    context: TransactionContext,
  ): Promise<MembershipPage<NetworkSubscriptionSummary>> {
    return this.runTransaction(context, async (client) => {
      const search = `%${escapeLike(query.search)}%`;
      const filters = `($1 = '%%' OR network.name ILIKE $1 ESCAPE '\\' OR plan.name ILIKE $1 ESCAPE '\\')
        AND ($2::TEXT IS NULL OR subscription.status = $2)`;
      const [count, result] = await Promise.all([
        client.query<{ total: string }>(`
          WITH latest_subscription AS (
            SELECT DISTINCT ON (network_id)
                   network_id, network_plan_id, status, created_at, id
            FROM network_subscriptions
            ORDER BY network_id, created_at DESC, id DESC
          )
          SELECT COUNT(*)::TEXT AS total
          FROM latest_subscription AS subscription
          JOIN networks AS network ON network.id = subscription.network_id
          JOIN network_plans AS plan ON plan.id = subscription.network_plan_id
          WHERE ${filters}
        `, [search, query.status ?? null]),
        client.query<NetworkSubscriptionSummaryRow>(`
          WITH latest_subscription AS (
            SELECT DISTINCT ON (network_id)
                   id, network_id, network_plan_id, status, started_at,
                   current_period_start, current_period_end, cancel_at_period_end,
                   cancelled_at, ended_at, created_at, updated_at
            FROM network_subscriptions
            ORDER BY network_id, created_at DESC, id DESC
          )
          SELECT subscription.id::TEXT, subscription.network_id::TEXT,
                 subscription.network_plan_id::TEXT, subscription.status,
                 subscription.started_at::TEXT, subscription.current_period_start::TEXT,
                 subscription.current_period_end::TEXT, subscription.cancel_at_period_end,
                 subscription.cancelled_at::TEXT, subscription.ended_at::TEXT,
                 subscription.updated_at::TEXT, network.name AS network_name,
                 plan.plan_key AS network_plan_key, plan.name AS network_plan_name,
                 (SELECT COUNT(*)::TEXT FROM sites WHERE network_id = subscription.network_id) AS site_count,
                 (SELECT COUNT(*)::TEXT FROM effective_network_memberships(subscription.network_id)
                   WHERE membership_status = 'active') AS user_count
          FROM latest_subscription AS subscription
          JOIN networks AS network ON network.id = subscription.network_id
          JOIN network_plans AS plan ON plan.id = subscription.network_plan_id
          WHERE ${filters}
          ORDER BY network.name, subscription.created_at DESC, subscription.id DESC
          LIMIT $3 OFFSET $4
        `, [search, query.status ?? null, query.limit, query.offset]),
      ]);
      const items = result.rows.map(mapNetworkSubscriptionSummary);
      const total = parseDatabaseCount(count.rows[0]?.total ?? '0');
      return { items, page: { limit: query.limit, offset: query.offset, total, has_more: query.offset + items.length < total } };
    });
  }

  get(networkId: string, context: TransactionContext): Promise<NetworkSubscription | undefined> {
    return this.runTransaction(context, async (client) => {
      const result = await client.query<NetworkSubscriptionRow>(`${networkSubscriptionSelect}
        WHERE network_id = $1::BIGINT
        ORDER BY created_at DESC, id DESC
        LIMIT 1
      `, [networkId]);
      return result.rows[0] ? mapNetworkSubscription(result.rows[0]) : undefined;
    });
  }

  apply(command: NetworkSubscriptionCommand, context: TransactionContext): Promise<NetworkSubscription> {
    return this.runTransaction(context, async (client) => {
      await client.query('SELECT id FROM networks WHERE id = $1::BIGINT FOR UPDATE', [command.network_id]);
      const requestHash = createHash('sha256').update(JSON.stringify(command)).digest('hex');
      const replay = await client.query<NetworkSubscriptionCommandRow>(`
        SELECT command_type, request_hash, result_network_subscription_id::TEXT
        FROM network_subscription_commands
        WHERE network_id = $1::BIGINT AND command_key = $2::UUID
        FOR UPDATE
      `, [command.network_id, command.command_key]);
      if (replay.rows[0]) {
        if (replay.rows[0].command_type !== command.action || replay.rows[0].request_hash !== requestHash) {
          throw new Error('Network subscription command key is already bound to another request.');
        }
        return readNetworkSubscription(client, command.network_id, replay.rows[0].result_network_subscription_id);
      }

      const currentResult = await client.query<NetworkSubscriptionRow>(`${networkSubscriptionSelect}
        WHERE network_id = $1::BIGINT AND status IN ('trialing', 'active', 'past_due', 'suspended')
        FOR UPDATE
      `, [command.network_id]);
      const current = currentResult.rows[0];
      const subscription = await applySubscriptionCommand(client, command, current);
      await client.query(`
        INSERT INTO network_subscription_commands (
          network_id, command_key, command_type, request_hash, result_network_subscription_id, completed_at, expires_at
        ) VALUES ($1::BIGINT, $2::UUID, $3, $4, $5::BIGINT, NOW(), NOW() + INTERVAL '30 days')
      `, [command.network_id, command.command_key, command.action, requestHash, subscription.id]);
      return subscription;
    });
  }
}

async function applySubscriptionCommand(
  client: PoolClient,
  command: NetworkSubscriptionCommand,
  current: NetworkSubscriptionRow | undefined,
): Promise<NetworkSubscription> {
  if (command.action === 'activate' || command.action === 'change') {
    if (!command.network_plan_id) throw new Error('Network subscription plan is required.');
    if (current && command.action === 'activate') throw new Error('The Network already has an active subscription.');
    if (!current && command.action === 'change') throw new Error('An active Network subscription was not found.');
    if (current) {
      await client.query(`UPDATE network_subscriptions
        SET status = 'cancelled', cancel_at_period_end = FALSE, cancelled_at = $2::TIMESTAMPTZ, ended_at = $2::TIMESTAMPTZ
        WHERE id = $1::BIGINT`, [current.id, command.effective_at]);
    }
    const result = await client.query<NetworkSubscriptionRow>(`
      INSERT INTO network_subscriptions (
        network_id, network_plan_id, status, started_at, current_period_start, cancel_at_period_end
      ) VALUES ($1::BIGINT, $2::BIGINT, 'active', $3::TIMESTAMPTZ, $3::TIMESTAMPTZ, FALSE)
      RETURNING id::TEXT, network_id::TEXT, network_plan_id::TEXT, status, started_at::TEXT,
                current_period_start::TEXT, current_period_end::TEXT, cancel_at_period_end,
                cancelled_at::TEXT, ended_at::TEXT
    `, [command.network_id, command.network_plan_id, command.effective_at]);
    if (!result.rows[0]) throw new Error('Network subscription write returned no row.');
    return mapNetworkSubscription(result.rows[0]);
  }
  if (!current) throw new Error('An active Network subscription was not found.');
  const status = command.action === 'mark_past_due' ? 'past_due' : command.action === 'suspend' ? 'suspended' : command.action;
  const result = await client.query<NetworkSubscriptionRow>(`
    UPDATE network_subscriptions
    SET status = $2,
        cancelled_at = CASE WHEN $2 = 'cancelled' THEN $3::TIMESTAMPTZ ELSE NULL END,
        ended_at = CASE WHEN $2 IN ('cancelled', 'expired') THEN $3::TIMESTAMPTZ ELSE NULL END,
        current_period_end = CASE WHEN $2 = 'expired' AND current_period_end IS NULL THEN $3::TIMESTAMPTZ ELSE current_period_end END,
        cancel_at_period_end = FALSE
    WHERE id = $1::BIGINT
    RETURNING id::TEXT, network_id::TEXT, network_plan_id::TEXT, status, started_at::TEXT,
              current_period_start::TEXT, current_period_end::TEXT, cancel_at_period_end,
              cancelled_at::TEXT, ended_at::TEXT
  `, [current.id, status, command.effective_at]);
  if (!result.rows[0]) throw new Error('Network subscription write returned no row.');
  return mapNetworkSubscription(result.rows[0]);
}

async function readNetworkSubscription(client: PoolClient, networkId: string, subscriptionId: string) {
  const result = await client.query<NetworkSubscriptionRow>(`${networkSubscriptionSelect}
    WHERE network_id = $1::BIGINT AND id = $2::BIGINT
  `, [networkId, subscriptionId]);
  if (!result.rows[0]) throw new Error('Network subscription command result was not found.');
  return mapNetworkSubscription(result.rows[0]);
}

async function readEntitlements(
  client: PoolClient,
  table: 'network_plan_entitlements' | 'user_membership_plan_entitlements',
  ownerColumn: 'network_plan_id' | 'user_membership_plan_id',
  ownerId: string,
  networkId?: string,
): Promise<MembershipEntitlement[]> {
  const result = await client.query<EntitlementRow>(`
    SELECT entitlement_key, value_kind, value_text, value_integer::TEXT,
           value_decimal::TEXT, value_boolean
    FROM ${table}
    WHERE ${ownerColumn} = $1::BIGINT${networkId ? ' AND network_id = $2::BIGINT' : ''}
    ORDER BY entitlement_key
  `, networkId ? [ownerId, networkId] : [ownerId]);
  return result.rows.map(mapEntitlement);
}

async function replaceEntitlements(
  client: PoolClient,
  table: 'network_plan_entitlements' | 'user_membership_plan_entitlements',
  ownerColumn: 'network_plan_id' | 'user_membership_plan_id',
  ownerId: string,
  networkId: string | undefined,
  entitlements: readonly MembershipEntitlement[],
): Promise<void> {
  await client.query(`DELETE FROM ${table} WHERE ${ownerColumn} = $1::BIGINT${networkId ? ' AND network_id = $2::BIGINT' : ''}`,
    networkId ? [ownerId, networkId] : [ownerId]);
  for (const entitlement of entitlements) {
    await client.query(`
      INSERT INTO ${table} (
        ${networkId ? 'network_id, ' : ''}${ownerColumn}, entitlement_key, value_kind,
        value_text, value_integer, value_decimal, value_boolean
      ) VALUES (${networkId ? '$1::BIGINT, $2::BIGINT, $3, $4, $5, $6::BIGINT, $7::NUMERIC, $8::BOOLEAN' : '$1::BIGINT, $2, $3, $4, $5::BIGINT, $6::NUMERIC, $7::BOOLEAN'})
    `, entitlementParameters(networkId, ownerId, entitlement));
  }
}

function entitlementParameters(networkId: string | undefined, ownerId: string, entitlement: MembershipEntitlement) {
  const values = [
    ownerId,
    entitlement.entitlement_key,
    entitlement.value_kind,
    entitlement.value_kind === 'text' ? entitlement.value : null,
    entitlement.value_kind === 'integer' ? entitlement.value : null,
    entitlement.value_kind === 'decimal' ? entitlement.value : null,
    entitlement.value_kind === 'boolean' ? entitlement.value : null,
  ];
  return networkId ? [networkId, ...values] : values;
}

function mapEntitlement(row: EntitlementRow): MembershipEntitlement {
  const value = row.value_kind === 'text' ? row.value_text
    : row.value_kind === 'integer' ? row.value_integer
      : row.value_kind === 'decimal' ? row.value_decimal
        : row.value_boolean;
  if (value === null) throw new Error('Stored membership entitlement is invalid.');
  return { entitlement_key: row.entitlement_key, value_kind: row.value_kind, value };
}

function mapNetworkSubscription(row: NetworkSubscriptionRow): NetworkSubscription {
  return {
    id: row.id,
    network_id: row.network_id,
    network_plan_id: row.network_plan_id,
    status: row.status,
    started_at: row.started_at,
    current_period_start: row.current_period_start,
    ...(row.current_period_end ? { current_period_end: row.current_period_end } : {}),
    cancel_at_period_end: row.cancel_at_period_end,
    ...(row.cancelled_at ? { cancelled_at: row.cancelled_at } : {}),
    ...(row.ended_at ? { ended_at: row.ended_at } : {}),
  };
}

const userMembershipPlanSelect = `
  SELECT plan.id::TEXT, plan.network_id::TEXT, plan.plan_key, plan.name, plan.description,
         plan.status, plan.allow_self_enrollment, plan.eligibility_conditions,
         plan.duration_days, plan.assigned_role_id::TEXT, assigned_role.role_key AS assigned_role_key,
         assigned_role.name AS assigned_role_name, plan.exit_role_id::TEXT,
         exit_role.role_key AS exit_role_key, exit_role.name AS exit_role_name,
         plan.updated_at::TEXT AS updated_at,
         COUNT(active_membership.id)::TEXT AS active_membership_count
  FROM user_membership_plans AS plan
  JOIN roles AS assigned_role ON assigned_role.id = plan.assigned_role_id
  JOIN roles AS exit_role ON exit_role.id = plan.exit_role_id
  LEFT JOIN user_memberships AS active_membership
    ON active_membership.network_id = plan.network_id
   AND active_membership.user_membership_plan_id = plan.id
   AND active_membership.status = 'active'`;

const networkSubscriptionSelect = `
  SELECT id::TEXT, network_id::TEXT, network_plan_id::TEXT, status, started_at::TEXT,
         current_period_start::TEXT, current_period_end::TEXT, cancel_at_period_end,
         cancelled_at::TEXT, ended_at::TEXT
  FROM network_subscriptions`;

type NetworkPlanRow = Omit<NetworkPlan, 'entitlements'>;
type UserMembershipPlanRow = {
  id: string;
  network_id: string;
  plan_key: string;
  name: string;
  description: string;
  status: UserMembershipPlan['status'];
  allow_self_enrollment: boolean;
  eligibility_conditions: UserMembershipPlan['eligibility_conditions'];
  duration_days: number | null;
  assigned_role_id: string;
  assigned_role_key: string;
  assigned_role_name: string;
  exit_role_id: string;
  exit_role_key: string;
  exit_role_name: string;
  updated_at: string;
  active_membership_count: string;
};
type NetworkSubscriptionRow = {
  id: string; network_id: string; network_plan_id: string; status: NetworkSubscription['status'];
  started_at: string; current_period_start: string; current_period_end: string | null;
  cancel_at_period_end: boolean; cancelled_at: string | null; ended_at: string | null;
};
type NetworkSubscriptionSummaryRow = NetworkSubscriptionRow & {
  network_name: string;
  network_plan_key: string;
  network_plan_name: string;
  site_count: string;
  user_count: string;
  updated_at: string;
};
type NetworkSubscriptionCommandRow = {
  command_type: NetworkSubscriptionCommand['action']; request_hash: string;
  result_network_subscription_id: string;
};
type EntitlementRow = {
  entitlement_key: string; value_kind: MembershipEntitlement['value_kind']; value_text: string | null;
  value_integer: string | null; value_decimal: string | null; value_boolean: boolean | null;
};

async function readUserMembershipPlan(
  client: PoolClient,
  networkId: string,
  planId: string,
): Promise<UserMembershipPlan | undefined> {
  const result = await client.query<UserMembershipPlanRow>(`${userMembershipPlanSelect}
    WHERE plan.network_id = $1::BIGINT AND plan.id = $2::BIGINT
    GROUP BY plan.id, assigned_role.id, exit_role.id
  `, [networkId, planId]);
  const row = result.rows[0];
  if (!row) return undefined;
  return mapUserMembershipPlan(
    row,
    await readEntitlements(
      client,
      'user_membership_plan_entitlements',
      'user_membership_plan_id',
      row.id,
      networkId,
    ),
  );
}

async function readPlanEntitlements(
  client: PoolClient,
  planIds: readonly string[],
  networkId: string,
): Promise<ReadonlyMap<string, MembershipEntitlement[]>> {
  const result = await client.query<EntitlementRow & { plan_id: string }>(`
    SELECT user_membership_plan_id::TEXT AS plan_id, entitlement_key, value_kind,
           value_text, value_integer::TEXT, value_decimal::TEXT, value_boolean
    FROM user_membership_plan_entitlements
    WHERE network_id = $1::BIGINT AND user_membership_plan_id = ANY($2::BIGINT[])
    ORDER BY user_membership_plan_id, entitlement_key
  `, [networkId, [...planIds]]);
  const values = new Map<string, MembershipEntitlement[]>();
  for (const row of result.rows) {
    const plan = values.get(row.plan_id) ?? [];
    plan.push(mapEntitlement(row));
    values.set(row.plan_id, plan);
  }
  return values;
}

function mapUserMembershipPlan(
  row: UserMembershipPlanRow,
  entitlements: readonly MembershipEntitlement[],
): UserMembershipPlan {
  return {
    plan_key: row.plan_key,
    name: row.name,
    description: row.description,
    status: row.status,
    allow_self_enrollment: row.allow_self_enrollment,
    eligibility_conditions: row.eligibility_conditions,
    duration_days: row.duration_days,
    assigned_role_key: row.assigned_role_key,
    assigned_role_name: row.assigned_role_name,
    exit_role_key: row.exit_role_key,
    exit_role_name: row.exit_role_name,
    entitlements,
    active_membership_count: parseDatabaseCount(row.active_membership_count),
    revision: revisionFor(row.updated_at),
  };
}

async function effectiveMembershipRoles(client: PoolClient, networkId: string): Promise<MembershipRoleOption[]> {
  const roles = await resolveMembershipRoles(client, networkId);
  return [...roles.values()]
    .map(({ role_key, name }) => ({ role_key, name }))
    .sort((left, right) => left.name.localeCompare(right.name) || left.role_key.localeCompare(right.role_key));
}

async function resolveMembershipRoles(
  client: PoolClient,
  networkId: string,
  roleKeys?: readonly string[],
): Promise<Map<string, { id: string; role_key: string; name: string }>> {
  const result = await client.query<{ id: string; role_key: string; name: string }>(`
    WITH candidates AS (
      SELECT role.id, role.role_key, role.name, role.definition_state,
             CASE WHEN role.scope_type = 'platform' THEN -1 ELSE ancestor.depth END AS depth
      FROM roles AS role
      LEFT JOIN network_ancestor_chain($1::BIGINT) AS ancestor
        ON role.scope_type = 'network' AND ancestor.network_id = role.network_id
      WHERE (role.scope_type = 'platform' OR ancestor.network_id IS NOT NULL)
        AND role.role_key <> ALL(ARRAY['guest', 'admin', 'platform_admin', 'network_admin']::TEXT[])
        AND ($2::TEXT[] IS NULL OR role.role_key = ANY($2::TEXT[]))
    ), effective AS (
      SELECT DISTINCT ON (role_key) id, role_key, name, definition_state
      FROM candidates
      WHERE definition_state <> 'inherit'
      ORDER BY role_key, depth DESC, id DESC
    )
    SELECT id::TEXT, role_key, name
    FROM effective
    WHERE definition_state = 'defined'
    ORDER BY name, role_key
    LIMIT 1001
  `, [networkId, roleKeys ? [...new Set(roleKeys)] : null]);
  if (result.rows.length > 1_000) throw new Error('Membership role option limit exceeded.');
  return new Map(result.rows.map((role) => [role.role_key, role]));
}

async function effectiveEligibilityFields(
  client: PoolClient,
  networkId: string,
  roles: readonly MembershipRoleOption[],
): Promise<MembershipEligibilityField[]> {
  const result = await client.query<{
    field_key: string; label: string;
    value_kind: MembershipEligibilityField['value_kind'];
  }>(`
    WITH candidates AS (
      SELECT field.field_key, field.label, field.value_kind,
             CASE WHEN root.network_id IS NULL THEN -1 ELSE ancestor.depth END AS depth,
             field.id
      FROM fields AS field
      JOIN field_groups AS root ON root.id = field.root_group_id
      LEFT JOIN network_ancestor_chain($1::BIGINT) AS ancestor ON ancestor.network_id = root.network_id
      WHERE root.context_key = 'profile' AND root.schema_key = 'default'
        AND root.site_id IS NULL AND root.status = 'active' AND field.status = 'active'
        AND (root.network_id IS NULL OR ancestor.network_id IS NOT NULL)
        AND field.field_key <> ALL(ARRAY['member_type', 'role']::TEXT[])
        AND field.field_type <> ALL(ARRAY['password', 'file', 'hidden', 'checkbox']::TEXT[])
        AND field.value_kind <> 'json'
    )
    SELECT DISTINCT ON (field_key) field_key, label, value_kind
    FROM candidates
    ORDER BY field_key, depth DESC, id DESC
    LIMIT 499
  `, [networkId]);
  const memberTypes = await client.query<{ value: string; label: string }>(`
    WITH lineage AS (
      SELECT network_id, depth FROM network_ancestor_chain($1::BIGINT)
    ), candidates AS (
      SELECT definition.*, -1 AS depth
      FROM member_types AS definition
      WHERE definition.scope_type = 'platform' AND definition.definition_state = 'defined'
      UNION ALL
      SELECT definition.*, lineage.depth
      FROM lineage
      JOIN member_types AS definition
        ON definition.scope_type = 'network' AND definition.network_id = lineage.network_id
      WHERE definition.definition_state <> 'inherit'
    ), effective AS (
      SELECT DISTINCT ON (member_type_key) *
      FROM candidates
      ORDER BY member_type_key, depth DESC
    )
    SELECT member_type_key AS value, singular_name AS label
    FROM effective
    WHERE definition_state = 'defined' AND status = 'active'
    ORDER BY singular_name, member_type_key
    LIMIT 1000
  `, [networkId]);
  const choiceOperators = ['equals', 'not_equals', 'is_empty', 'is_not_empty', 'in', 'not_in'] as const;
  return [
    {
      field_key: 'member_type', label: 'Member Type', source: 'member_type',
      value_kind: 'text', operators: choiceOperators, choices: memberTypes.rows,
    },
    {
      field_key: 'role', label: 'Base Role', source: 'base_role',
      value_kind: 'text', operators: choiceOperators,
      choices: roles.map((role) => ({ value: role.role_key, label: role.name })),
    },
    ...result.rows.map(({ field_key, label, value_kind }) => ({
      field_key, label, source: 'profile' as const, value_kind,
      operators: eligibilityOperators(value_kind), choices: [],
    })),
  ];
}

function eligibilityOperators(valueKind: MembershipEligibilityField['value_kind']) {
  if (valueKind === 'boolean') return ['equals', 'not_equals'] as const;
  if (valueKind === 'integer' || valueKind === 'decimal' || valueKind === 'timestamp') {
    return [
      'equals', 'not_equals', 'greater_than', 'greater_than_or_equal',
      'less_than', 'less_than_or_equal', 'is_empty', 'is_not_empty',
    ] as const;
  }
  return [
    'equals', 'not_equals', 'contains', 'not_contains', 'starts_with',
    'ends_with', 'is_empty', 'is_not_empty', 'in', 'not_in',
  ] as const;
}

function revisionFor(updatedAt: string): string {
  return createHash('sha256').update(updatedAt).digest('base64url');
}


function mapNetworkSubscriptionSummary(row: NetworkSubscriptionSummaryRow): NetworkSubscriptionSummary {
  return {
    ...mapNetworkSubscription(row),
    network_name: row.network_name,
    network_plan_key: row.network_plan_key,
    network_plan_name: row.network_plan_name,
    site_count: parseDatabaseCount(row.site_count),
    user_count: parseDatabaseCount(row.user_count),
    revision: revisionFor(row.updated_at),
  };
}
