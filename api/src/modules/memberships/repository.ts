import type { PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import type { FieldValueMap } from '@alumnicommons/field';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { escapeLike } from '../../core/sql.ts';
import { parseDatabaseCount } from '../../core/pagination.ts';
import type {
  MembershipActor,
  MembershipEntitlement,
  MembershipListQuery,
  MembershipPage,
  UserMembership,
  UserMembershipLifecycleChange,
  UserMembershipLifecyclePlan,
  UserMembershipRepository,
  UserMembershipSummary,
  UserMembershipTransaction,
} from './types.ts';

export function membershipTransactionContext(
  actor: MembershipActor,
  networkId?: string,
): TransactionContext {
  return {
    userId: actor.user_id,
    networkId,
    platformAdmin: actor.platform_admin,
    networkAdmin: actor.network_admin,
  };
}

/**
 * Persistence adapters must make the membership row and role selection one atomic write. Effective
 * feature entitlements remain derived from that active membership's plan in the same transaction.
 * The selected role uses `user_membership` provenance and binds its source membership id.
 */
export function assertLifecyclePersistenceContract(change: UserMembershipLifecycleChange): void {
  const expectedSource = change.action === 'activate' || change.action === 'change'
    ? 'user_membership'
    : 'manual';
  if (change.role_assignment_source !== expectedSource) {
    throw new Error('Membership role assignment provenance does not match its lifecycle state.');
  }
  if ((change.action === 'cancel' || change.action === 'expire') && change.entitlements.length) {
    throw new Error('Ended memberships cannot retain feature entitlements.');
  }
}

export type MembershipTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

/** PostgreSQL adapter for the atomic user-membership, role, and entitlement lifecycle. */
export class PostgreSQLUserMembershipRepository implements UserMembershipRepository {
  readonly #runTransaction: MembershipTransactionRunner;

  constructor(runTransaction: MembershipTransactionRunner = withTransaction) {
    this.#runTransaction = runTransaction;
  }

  list(
    networkId: string,
    query: MembershipListQuery,
    context: TransactionContext,
  ): Promise<MembershipPage<UserMembershipSummary>> {
    return this.#runTransaction(context, async (client) => {
      const search = `%${escapeLike(query.search)}%`;
      const effectiveStatus = `CASE
        WHEN membership.status = 'active' AND membership.expires_at IS NOT NULL
          AND membership.expires_at <= NOW() THEN 'expired'
        ELSE membership.status
      END`;
      const filters = `membership.network_id = $1::BIGINT
        AND ($2 = '%%' OR account.display_name ILIKE $2 ESCAPE '\\' OR account.email ILIKE $2 ESCAPE '\\'
          OR plan.name ILIKE $2 ESCAPE '\\' OR plan.plan_key ILIKE $2 ESCAPE '\\')
        AND ($3::TEXT IS NULL OR (${effectiveStatus}) = $3)`;
      const result = await client.query<UserMembershipPageRow>(`
        WITH matching_memberships AS MATERIALIZED (
          SELECT membership.id::TEXT, membership.network_id::TEXT, membership.user_id::TEXT,
                 (${effectiveStatus}) AS status, membership.started_at::TEXT, membership.expires_at::TEXT,
                 membership.cancelled_at::TEXT, membership.ended_at::TEXT, membership.updated_at::TEXT,
                 membership.created_at, membership.id AS membership_sort_id,
                 account.display_name AS user_display_name, account.email AS user_email,
                 plan.plan_key, plan.name AS plan_name,
                 assigned_role.role_key AS assigned_role_key, assigned_role.name AS assigned_role_name
          FROM user_memberships AS membership
          JOIN users AS account ON account.id = membership.user_id
          JOIN user_membership_plans AS plan
            ON plan.id = membership.user_membership_plan_id
           AND plan.network_id = membership.network_id
          JOIN roles AS assigned_role ON assigned_role.id = plan.assigned_role_id
          WHERE ${filters}
        ), selected_page AS MATERIALIZED (
          SELECT *
          FROM matching_memberships
          ORDER BY created_at DESC, membership_sort_id DESC
          LIMIT $4 OFFSET $5
        ), page_total AS (
          SELECT COUNT(*)::TEXT AS total FROM matching_memberships
        )
        SELECT page_total.total,
               CASE WHEN selected_page.id IS NULL THEN NULL
                    ELSE TO_JSONB(selected_page)
                         - 'created_at' - 'membership_sort_id' END AS item
        FROM page_total
        LEFT JOIN selected_page ON TRUE
        ORDER BY selected_page.created_at DESC NULLS LAST,
                 selected_page.membership_sort_id DESC NULLS LAST
      `, [networkId, search, query.status ?? null, query.limit, query.offset]);
      const items = result.rows.flatMap((row) => row.item ? [mapUserMembershipSummary(row.item)] : []);
      const total = parseDatabaseCount(result.rows[0]?.total ?? '0');
      return {
        items,
        page: { limit: query.limit, offset: query.offset, total, has_more: query.offset + items.length < total },
      };
    });
  }

  get(
    networkId: string,
    membershipId: string,
    context: TransactionContext,
  ): Promise<UserMembershipSummary | undefined> {
    return this.#runTransaction(context, async (client) => {
      const result = await client.query<UserMembershipSummaryRow>(`${userMembershipSummarySelect}
        WHERE membership.network_id = $1::BIGINT AND membership.id = $2::BIGINT
      `, [networkId, membershipId]);
      return result.rows[0] ? mapUserMembershipSummary(result.rows[0]) : undefined;
    });
  }

  transact<T>(
    context: TransactionContext,
    operation: (transaction: UserMembershipTransaction) => Promise<T>,
  ): Promise<T> {
    return this.#runTransaction(context, (client) => operation(new PostgreSQLUserMembershipTransaction(client)));
  }
}

class PostgreSQLUserMembershipTransaction implements UserMembershipTransaction {
  readonly #client: PoolClient;

  constructor(client: PoolClient) {
    this.#client = client;
  }

  async lock_network_member(networkId: string, userId: string): Promise<void> {
    const result = await this.#client.query<{ membership_locked: boolean }>(`
      SELECT lock_active_effective_network_membership(
        $1::BIGINT,
        $2::BIGINT
      ) AS membership_locked
    `, [networkId, userId]);
    if (!result.rows[0]?.membership_locked) throw new Error('Active Network member was not found.');
  }

  async get_command_replay_for_update(request: {
    network_id: string; user_id: string; command_key: string; request_hash: string;
    allowed_actions: readonly UserMembershipLifecycleChange['action'][];
  }): Promise<UserMembership | undefined> {
    const result = await this.#client.query<CommandReplayRow>(`
      SELECT command.command_type, command.request_hash, command.outcome, command.error_code,
             membership.id::TEXT, membership.network_id::TEXT, membership.user_id::TEXT,
             membership.user_membership_plan_id::TEXT, membership.idempotency_key::TEXT,
             membership.status, membership.started_at::TEXT, membership.expires_at::TEXT,
             membership.cancelled_at::TEXT, membership.ended_at::TEXT
      FROM user_membership_commands AS command
      LEFT JOIN user_memberships AS membership
        ON membership.id = command.result_user_membership_id
       AND membership.network_id = command.network_id
       AND membership.user_id = command.user_id
      WHERE command.network_id = $1::BIGINT AND command.command_key = $2::UUID
      FOR UPDATE OF command
    `, [request.network_id, request.command_key]);
    const row = result.rows[0];
    if (!row) return undefined;
    if (row.request_hash !== request.request_hash || !request.allowed_actions.includes(row.command_type)) {
      throw new Error('Membership command key is already bound to another request.');
    }
    if (row.outcome === 'rejected') throw new Error(`Membership command was rejected: ${row.error_code ?? 'unknown'}.`);
    if (row.outcome !== 'succeeded' || !row.id) throw new Error('Membership command is still pending.');
    return mapUserMembership(row);
  }

  async get_plan_by_key_for_update(networkId: string, planKey: string): Promise<UserMembershipLifecyclePlan | undefined> {
    const result = await this.#client.query<UserMembershipLifecyclePlanRow>(`
      SELECT id::TEXT, network_id::TEXT, plan_key, status,
             allow_self_enrollment, eligibility_conditions, duration_days,
             assigned_role_id::TEXT, exit_role_id::TEXT
      FROM user_membership_plans
      WHERE network_id = $1::BIGINT AND plan_key = $2
      FOR UPDATE
    `, [networkId, planKey]);
    const row = result.rows[0];
    if (!row) return undefined;
    return {
      ...row,
      entitlements: await this.#readEntitlements(networkId, row.id),
    };
  }

  async get_plan_by_id_for_update(networkId: string, planId: string): Promise<UserMembershipLifecyclePlan | undefined> {
    const result = await this.#client.query<UserMembershipLifecyclePlanRow>(`
      SELECT id::TEXT, network_id::TEXT, plan_key, status, allow_self_enrollment,
             eligibility_conditions, duration_days, assigned_role_id::TEXT, exit_role_id::TEXT
      FROM user_membership_plans
      WHERE network_id = $1::BIGINT AND id = $2::BIGINT
      FOR UPDATE
    `, [networkId, planId]);
    const row = result.rows[0];
    if (!row) return undefined;
    return {
      ...row,
      entitlements: await this.#readEntitlements(networkId, row.id),
    };
  }

  async get_current_for_update(networkId: string, userId: string): Promise<UserMembership | undefined> {
    const result = await this.#client.query<UserMembershipRow>(`
      SELECT id::TEXT, network_id::TEXT, user_id::TEXT, user_membership_plan_id::TEXT,
             idempotency_key::TEXT, status, started_at::TEXT, expires_at::TEXT,
             cancelled_at::TEXT, ended_at::TEXT
      FROM user_memberships
      WHERE network_id = $1::BIGINT AND user_id = $2::BIGINT AND status = 'active'
      FOR UPDATE
    `, [networkId, userId]);
    return result.rows[0] ? mapUserMembership(result.rows[0]) : undefined;
  }

  async get_eligibility_values(networkId: string, userId: string): Promise<FieldValueMap> {
    const result = await this.#client.query<EligibilityRow>(`
      SELECT field.id::TEXT AS field_id, field.field_key, value.value_kind, value.value_text,
             value.value_integer::TEXT, value.value_decimal::TEXT,
             value.value_boolean, value.value_timestamp::TEXT, value.value_json
      FROM user_data AS value
      JOIN fields AS field ON field.id = value.field_id
      JOIN field_groups AS owning_group ON owning_group.id = field.field_group_id
      JOIN field_groups AS root ON root.id = field.root_group_id
      WHERE value.record_type = 'field'
        AND value.user_id = $2::BIGINT
        AND root.context_key = 'profile'
        AND root.schema_key = 'default'
        AND root.site_id IS NULL
        AND root.status = 'active'
        AND owning_group.status = 'active'
        AND field.status = 'active'
        AND (
          root.network_id IS NULL
          OR EXISTS (
            SELECT 1
            FROM network_ancestor_chain($1::BIGINT) AS ancestor
            WHERE ancestor.network_id = root.network_id
          )
        )
      ORDER BY field.field_key, field.id
      LIMIT 501
    `, [networkId, userId]);
    if (result.rows.length > 500) throw new Error('Membership eligibility field limit exceeded.');
    const values: Record<string, FieldValueMap[string]> = {};
    for (const row of result.rows) {
      if (Object.hasOwn(values, row.field_key)) {
        throw new Error('Effective Profile fields contain a duplicate field key.');
      }
      values[row.field_key] = eligibilityValue(row);
    }

    const audience = await this.#client.query<AudienceRow>(`
      SELECT membership.member_type_key,
             COALESCE(assigned_role.role_key, default_role.role_key, 'user') AS role_key
      FROM effective_network_membership($1::BIGINT, $2::BIGINT) AS membership
      LEFT JOIN LATERAL (
        SELECT role.role_key
        FROM role_assignments AS assignment
        JOIN roles AS role ON role.id = assignment.role_id
        JOIN network_ancestor_chain($1::BIGINT) AS ancestor
          ON assignment.scope_type = 'network'
         AND assignment.network_id = ancestor.network_id
        WHERE assignment.user_id = membership.user_id
          AND assignment.site_id IS NULL
          AND (
            assignment.assignment_source = 'manual'
            OR EXISTS (
              SELECT 1 FROM user_memberships AS source_membership
              WHERE source_membership.id = assignment.source_user_membership_id
                AND source_membership.status = 'active'
                AND source_membership.started_at <= NOW()
                AND (source_membership.expires_at IS NULL OR source_membership.expires_at > NOW())
            )
          )
        ORDER BY ancestor.depth DESC, assignment.id DESC
        LIMIT 1
      ) AS assigned_role ON TRUE
      LEFT JOIN LATERAL (
        SELECT role.role_key
        FROM roles AS role
        LEFT JOIN network_ancestor_chain($1::BIGINT) AS ancestor
          ON role.scope_type = 'network'
         AND role.network_id = ancestor.network_id
        WHERE role.definition_state = 'defined'
          AND role.is_default
          AND (
            role.scope_type = 'platform'
            OR (role.scope_type = 'network' AND ancestor.network_id IS NOT NULL)
          )
        ORDER BY CASE role.scope_type WHEN 'network' THEN 0 ELSE 1 END,
                 ancestor.depth DESC NULLS LAST,
                 role.id DESC
        LIMIT 1
      ) AS default_role ON TRUE
    `, [networkId, userId]);
    const row = audience.rows[0];
    if (row?.member_type_key) values.member_type = row.member_type_key;
    if (row?.role_key) values.role = row.role_key;
    return values;
  }

  async apply_lifecycle(change: UserMembershipLifecycleChange): Promise<UserMembership> {
    assertLifecyclePersistenceContract(change);
    if (change.action === 'activate' || change.action === 'change') return this.#activate(change);
    return this.#end(change as Extract<UserMembershipLifecycleChange, { action: 'cancel' | 'expire' }>);
  }

  async #activate(
    change: Extract<UserMembershipLifecycleChange, { action: 'activate' | 'change' }>,
  ): Promise<UserMembership> {
    if (change.expected_current_membership_id) {
      const ended = await this.#client.query(`
        UPDATE user_memberships
        SET status = 'cancelled', cancelled_at = $4::TIMESTAMPTZ, ended_at = $4::TIMESTAMPTZ
        WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND user_id = $3::BIGINT AND status = 'active'
      `, [change.expected_current_membership_id, change.network_id, change.user_id, change.effective_at]);
      if (ended.rowCount !== 1) throw new Error('Active user membership changed concurrently.');
    }
    const inserted = await this.#client.query<UserMembershipRow>(`
      INSERT INTO user_memberships (
        network_id, user_id, user_membership_plan_id, idempotency_key, status, started_at, expires_at
      ) VALUES (
        $1::BIGINT, $2::BIGINT, $3::BIGINT, $4::UUID, 'active', $5::TIMESTAMPTZ,
        CASE WHEN $6::INTEGER IS NULL THEN NULL ELSE $5::TIMESTAMPTZ + ($6::INTEGER * INTERVAL '1 day') END
      )
      RETURNING id::TEXT, network_id::TEXT, user_id::TEXT, user_membership_plan_id::TEXT,
                idempotency_key::TEXT, status, started_at::TEXT, expires_at::TEXT,
                cancelled_at::TEXT, ended_at::TEXT
    `, [change.network_id, change.user_id, change.user_membership_plan_id, change.command_key, change.effective_at, change.duration_days]);
    const membership = inserted.rows[0];
    if (!membership) throw new Error('User membership creation returned no row.');
    const subjectMembershipId = change.expected_current_membership_id ?? membership.id;
    await this.#insertCommand(change, subjectMembershipId);
    await this.#client.query(`
      INSERT INTO role_assignments (
        user_id, role_id, scope_type, network_id, site_id,
        assignment_source, source_user_membership_id
      ) VALUES ($1::BIGINT, $2::BIGINT, 'network', $3::BIGINT, NULL, 'user_membership', $4::BIGINT)
      ON CONFLICT (scope_type, network_id, site_id, user_id)
      DO UPDATE SET role_id = EXCLUDED.role_id,
                    assignment_source = EXCLUDED.assignment_source,
                    source_user_membership_id = EXCLUDED.source_user_membership_id
    `, [change.user_id, change.assigned_role_id, change.network_id, membership.id]);
    await this.#completeCommand(change, membership);
    return mapUserMembership(membership);
  }

  async #end(
    change: Extract<UserMembershipLifecycleChange, { action: 'cancel' | 'expire' }>,
  ): Promise<UserMembership> {
    await this.#insertCommand(change, change.expected_current_membership_id);
    const result = await this.#client.query<UserMembershipRow>(change.action === 'cancel' ? `
      UPDATE user_memberships
      SET status = 'cancelled', cancelled_at = $4::TIMESTAMPTZ, ended_at = $4::TIMESTAMPTZ
      WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND user_id = $3::BIGINT AND status = 'active'
      RETURNING id::TEXT, network_id::TEXT, user_id::TEXT, user_membership_plan_id::TEXT,
                idempotency_key::TEXT, status, started_at::TEXT, expires_at::TEXT,
                cancelled_at::TEXT, ended_at::TEXT
    ` : `
      UPDATE user_memberships
      SET status = 'expired', ended_at = GREATEST($4::TIMESTAMPTZ, expires_at)
      WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND user_id = $3::BIGINT
        AND status = 'active' AND expires_at IS NOT NULL AND expires_at <= $4::TIMESTAMPTZ
      RETURNING id::TEXT, network_id::TEXT, user_id::TEXT, user_membership_plan_id::TEXT,
                idempotency_key::TEXT, status, started_at::TEXT, expires_at::TEXT,
                cancelled_at::TEXT, ended_at::TEXT
    `, [change.expected_current_membership_id, change.network_id, change.user_id, change.effective_at]);
    const membership = result.rows[0];
    if (!membership) throw new Error('Active user membership changed concurrently or is not due to expire.');
    const role = await this.#client.query(`
      UPDATE role_assignments
      SET role_id = $1::BIGINT, assignment_source = 'manual', source_user_membership_id = NULL
      WHERE scope_type = 'network' AND network_id = $2::BIGINT AND site_id IS NULL
        AND user_id = $3::BIGINT AND source_user_membership_id = $4::BIGINT
    `, [change.exit_role_id, change.network_id, change.user_id, change.expected_current_membership_id]);
    if (role.rowCount !== 1) throw new Error('Membership role assignment changed concurrently.');
    await this.#completeCommand(change, membership);
    return mapUserMembership(membership);
  }

  async #insertCommand(change: UserMembershipLifecycleChange, subjectMembershipId: string): Promise<void> {
    await this.#client.query(`
      INSERT INTO user_membership_commands (
        network_id, user_id, command_key, command_type, request_hash,
        user_membership_id, outcome, expires_at
      ) VALUES (
        $1::BIGINT, $2::BIGINT, $3::UUID, $4, $5, $6::BIGINT, 'pending', NOW() + INTERVAL '30 days'
      )
    `, [
      change.network_id, change.user_id, change.command_key, change.action,
      change.request_hash, subjectMembershipId,
    ]);
  }

  async #completeCommand(change: UserMembershipLifecycleChange, membership: UserMembershipRow): Promise<void> {
    const result = await this.#client.query(`
      UPDATE user_membership_commands
      SET outcome = 'succeeded', result_user_membership_id = $3::BIGINT,
          result_membership_status = $4, completed_at = NOW()
      WHERE network_id = $1::BIGINT AND command_key = $2::UUID AND outcome = 'pending'
    `, [change.network_id, change.command_key, membership.id, membership.status]);
    if (result.rowCount !== 1) throw new Error('Membership command result could not be recorded.');
  }

  async #readEntitlements(networkId: string, planId: string): Promise<readonly MembershipEntitlement[]> {
    const result = await this.#client.query<EntitlementRow>(`
      SELECT entitlement_key, value_kind, value_text, value_integer::TEXT,
             value_decimal::TEXT, value_boolean
      FROM user_membership_plan_entitlements
      WHERE network_id = $1::BIGINT AND user_membership_plan_id = $2::BIGINT
      ORDER BY entitlement_key
      LIMIT 101
    `, [networkId, planId]);
    if (result.rows.length > 100) throw new Error('Membership plan entitlement limit exceeded.');
    return result.rows.map(mapEntitlement);
  }
}

type UserMembershipRow = {
  id: string; network_id: string; user_id: string; user_membership_plan_id: string;
  idempotency_key: string; status: UserMembership['status']; started_at: string | null;
  expires_at: string | null; cancelled_at: string | null; ended_at: string | null;
};
type UserMembershipSummaryRow = {
  id: string;
  network_id: string;
  user_id: string;
  status: UserMembership['status'];
  started_at: string | null;
  expires_at: string | null;
  cancelled_at: string | null;
  ended_at: string | null;
  user_display_name: string;
  user_email: string;
  plan_key: string;
  plan_name: string;
  assigned_role_key: string;
  assigned_role_name: string;
  updated_at: string;
};
type UserMembershipPageRow = { total: string; item: UserMembershipSummaryRow | null };
type UserMembershipLifecyclePlanRow = Omit<UserMembershipLifecyclePlan, 'entitlements'>;
type EntitlementRow = {
  entitlement_key: string; value_kind: MembershipEntitlement['value_kind']; value_text: string | null;
  value_integer: string | null; value_decimal: string | null; value_boolean: boolean | null;
};
type EligibilityRow = {
  field_id: string;
  field_key: string;
  value_kind: 'text' | 'integer' | 'decimal' | 'boolean' | 'timestamp' | 'json';
  value_text: string | null; value_integer: string | null; value_decimal: string | null;
  value_boolean: boolean | null; value_timestamp: string | null; value_json: unknown;
};
type AudienceRow = { member_type_key: string | null; role_key: string | null };
type CommandReplayRow = UserMembershipRow & {
  command_type: UserMembershipLifecycleChange['action'];
  request_hash: string;
  outcome: 'pending' | 'succeeded' | 'rejected';
  error_code: string | null;
};

function mapUserMembership(row: UserMembershipRow): UserMembership {
  return {
    id: row.id, network_id: row.network_id, user_id: row.user_id,
    user_membership_plan_id: row.user_membership_plan_id, idempotency_key: row.idempotency_key,
    status: row.status,
    ...(row.started_at ? { started_at: row.started_at } : {}),
    ...(row.expires_at ? { expires_at: row.expires_at } : {}),
    ...(row.cancelled_at ? { cancelled_at: row.cancelled_at } : {}),
    ...(row.ended_at ? { ended_at: row.ended_at } : {}),
  };
}

function mapUserMembershipSummary(row: UserMembershipSummaryRow): UserMembershipSummary {
  return {
    id: row.id,
    network_id: row.network_id,
    user_id: row.user_id,
    status: row.status,
    ...(row.started_at ? { started_at: row.started_at } : {}),
    ...(row.expires_at ? { expires_at: row.expires_at } : {}),
    ...(row.cancelled_at ? { cancelled_at: row.cancelled_at } : {}),
    ...(row.ended_at ? { ended_at: row.ended_at } : {}),
    user_display_name: row.user_display_name,
    user_email: row.user_email,
    plan_key: row.plan_key,
    plan_name: row.plan_name,
    assigned_role_key: row.assigned_role_key,
    assigned_role_name: row.assigned_role_name,
    revision: revisionFor(row.updated_at),
  };
}

function mapEntitlement(row: EntitlementRow): MembershipEntitlement {
  const value = row.value_kind === 'boolean'
    ? row.value_boolean
    : row.value_kind === 'integer'
      ? row.value_integer
      : row.value_kind === 'decimal'
        ? row.value_decimal
        : row.value_text;
  if (value === null) throw new Error('Stored membership entitlement is invalid.');
  return { entitlement_key: row.entitlement_key, value_kind: row.value_kind, value };
}

function eligibilityValue(row: EligibilityRow): FieldValueMap[string] {
  switch (row.value_kind) {
    case 'text': return row.value_text;
    case 'integer': return row.value_integer;
    case 'decimal': return row.value_decimal;
    case 'boolean': return row.value_boolean;
    default:
      if (row.value_timestamp !== null) return row.value_timestamp;
      if (Array.isArray(row.value_json) || row.value_json === null || ['string', 'number', 'boolean'].includes(typeof row.value_json)) {
        return row.value_json as FieldValueMap[string];
      }
      return undefined;
  }
}

const userMembershipSummarySelect = `
  SELECT membership.id::TEXT, membership.network_id::TEXT, membership.user_id::TEXT,
         CASE WHEN membership.status = 'active' AND membership.expires_at IS NOT NULL
                    AND membership.expires_at <= NOW() THEN 'expired'
              ELSE membership.status END AS status,
         membership.cancelled_at::TEXT, membership.ended_at::TEXT, membership.updated_at::TEXT,
         account.display_name AS user_display_name, account.email AS user_email,
         plan.plan_key, plan.name AS plan_name,
         assigned_role.role_key AS assigned_role_key, assigned_role.name AS assigned_role_name
  FROM user_memberships AS membership
  JOIN users AS account ON account.id = membership.user_id
  JOIN user_membership_plans AS plan
    ON plan.id = membership.user_membership_plan_id AND plan.network_id = membership.network_id
  JOIN roles AS assigned_role ON assigned_role.id = plan.assigned_role_id`;

function revisionFor(updatedAt: string): string {
  return createHash('sha256').update(updatedAt).digest('base64url');
}
