import type { PoolClient } from 'pg';
import { createHash } from 'node:crypto';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { MemberTypeConflictError, MemberTypeNotFoundError } from './member-type-errors.ts';
import type {
  EffectiveMemberType,
  MemberTypeDefinition,
  MemberTypeRepository,
  MemberTypeScope,
  SaveMemberTypeInput,
} from './member-type-types.ts';

/** Resolves definitions from Platform through each Network ancestor to the child. */
export function resolveEffectiveMemberTypes(
  platformDefinitions: readonly MemberTypeDefinition[],
  networkDefinitions: readonly MemberTypeDefinition[],
  targetNetworkId?: string,
): EffectiveMemberType[] {
  const effective = new Map<string, EffectiveMemberType>();
  let defaultKey: string | undefined;
  for (const definition of platformDefinitions) {
    if (definition.scope_type !== 'platform' || definition.definition_state !== 'defined') continue;
    effective.set(definition.member_type_key, toEffective(definition, true));
    if (definition.is_default) defaultKey = definition.member_type_key;
  }
  for (const definition of networkDefinitions) {
    if (definition.scope_type !== 'network') continue;
    if (definition.definition_state === 'deleted') {
      effective.delete(definition.member_type_key);
      if (defaultKey === definition.member_type_key) defaultKey = undefined;
      continue;
    }
    if (definition.definition_state === 'inherit') continue;
    if (definition.definition_state !== 'defined') continue;
    effective.set(
      definition.member_type_key,
      toEffective(definition, targetNetworkId !== undefined && definition.network_id !== targetNetworkId),
    );
    if (definition.is_default) defaultKey = definition.member_type_key;
    else if (defaultKey === definition.member_type_key) defaultKey = undefined;
  }
  return [...effective.values()].map((definition) => ({
    ...definition,
    is_default: definition.member_type_key === defaultKey,
  })).sort((left, right) =>
    left.sort_order - right.sort_order
    || left.singular_name.localeCompare(right.singular_name)
    || left.member_type_key.localeCompare(right.member_type_key));
}

function toEffective(definition: MemberTypeDefinition, inherited: boolean): EffectiveMemberType {
  if (definition.definition_state !== 'defined') throw new Error('Member type directive is not effective.');
  const { scope_type, network_id: _networkId, ...value } = definition;
  return { ...value, source_scope: scope_type, inherited };
}

type MemberTypeTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class PostgreSQLMemberTypeRepository implements MemberTypeRepository {
  readonly #runTransaction: MemberTypeTransactionRunner;

  constructor(runTransaction: MemberTypeTransactionRunner = withTransaction) {
    this.#runTransaction = runTransaction;
  }

  list(scope: MemberTypeScope, context: TransactionContext): Promise<readonly MemberTypeDefinition[]> {
    return this.#runTransaction(context, async (client) => {
      const result = await client.query<MemberTypeRow>(`
        SELECT member_type_key, scope_type, network_id::TEXT, definition_state,
               singular_name, plural_name, description, status, is_default,
               allow_self_selection, directory_visibility, directory_filterable, sort_order,
               updated_at::TEXT,
               member_type_assignment_count(member_types.id)::TEXT AS assignment_count
        FROM member_types
        WHERE scope_type = $1 AND network_id IS NOT DISTINCT FROM $2::BIGINT
        ORDER BY sort_order NULLS LAST, singular_name NULLS LAST, member_type_key
        LIMIT 1001
      `, [scope.scope_type, scope.network_id ?? null]);
      if (result.rows.length > 1_000) throw new Error('Member type definition limit exceeded.');
      return result.rows.map(mapMemberType);
    });
  }

  listEffective(
    networkId: string,
    context: TransactionContext,
  ): Promise<readonly EffectiveMemberType[]> {
    return this.#runTransaction(context, async (client) => {
      const result = await client.query<MemberTypeRow & { inherited: boolean }>(`
        WITH lineage AS (
          SELECT network_id, depth
          FROM network_ancestor_chain($1::BIGINT)
        ), candidates AS (
          SELECT definition.*, -1 AS depth
          FROM member_types AS definition
          WHERE definition.scope_type = 'platform'
            AND definition.definition_state = 'defined'

          UNION ALL

          SELECT definition.*, lineage.depth
          FROM lineage
          JOIN member_types AS definition
            ON definition.scope_type = 'network'
           AND definition.network_id = lineage.network_id
          WHERE definition.definition_state <> 'inherit'
        ), effective AS (
          SELECT DISTINCT ON (candidate.member_type_key) candidate.*
          FROM candidates AS candidate
          ORDER BY candidate.member_type_key, candidate.depth DESC
        ), default_key AS (
          SELECT effective.member_type_key
          FROM effective
          WHERE effective.definition_state = 'defined'
            AND effective.status = 'active'
            AND effective.is_default
          ORDER BY effective.depth DESC, effective.member_type_key
          LIMIT 1
        ), assignment_counts AS (
          SELECT membership.member_type_key,
                 COUNT(*)::TEXT AS assignment_count
          FROM effective_network_memberships($1::BIGINT) AS membership
          WHERE membership.membership_status = 'active'
            AND membership.member_type_key IS NOT NULL
          GROUP BY membership.member_type_key
        )
        SELECT effective.member_type_key,
               effective.scope_type,
               effective.network_id::TEXT,
               effective.definition_state,
               effective.singular_name,
               effective.plural_name,
               effective.description,
               effective.status,
               effective.member_type_key = (SELECT member_type_key FROM default_key) AS is_default,
               effective.allow_self_selection,
               effective.directory_visibility,
               effective.directory_filterable,
               effective.sort_order,
               effective.updated_at::TEXT,
               COALESCE(assignment_counts.assignment_count, '0') AS assignment_count,
               effective.network_id IS DISTINCT FROM $1::BIGINT AS inherited
        FROM effective
        LEFT JOIN assignment_counts USING (member_type_key)
        WHERE effective.definition_state = 'defined'
        ORDER BY effective.sort_order, effective.singular_name, effective.member_type_key
        LIMIT 1001
      `, [networkId]);
      if (result.rows.length > 1_000) throw new Error('Effective member type limit exceeded.');
      return result.rows.map((row) => {
        const definition = mapMemberType(row);
        if (definition.definition_state !== 'defined') {
          throw new Error('An effective Member Type must be defined.');
        }
        const { scope_type: source_scope, network_id: _networkId, ...value } = definition;
        return { ...value, source_scope, inherited: row.inherited };
      });
    });
  }

  get(
    scope: MemberTypeScope,
    memberTypeKey: string,
    context: TransactionContext,
  ): Promise<MemberTypeDefinition | undefined> {
    return this.#runTransaction(context, async (client) => {
      const result = await client.query<MemberTypeRow>(`
        SELECT member_type_key, scope_type, network_id::TEXT, definition_state,
               singular_name, plural_name, description, status, is_default,
               allow_self_selection, directory_visibility, directory_filterable, sort_order,
               updated_at::TEXT,
               member_type_assignment_count(member_types.id)::TEXT AS assignment_count
        FROM member_types
        WHERE scope_type = $1 AND network_id IS NOT DISTINCT FROM $2::BIGINT AND member_type_key = $3
      `, [scope.scope_type, scope.network_id ?? null, memberTypeKey]);
      return result.rows[0] ? mapMemberType(result.rows[0]) : undefined;
    });
  }

  save(
    scope: MemberTypeScope,
    input: SaveMemberTypeInput,
    context: TransactionContext,
  ): Promise<MemberTypeDefinition> {
    return this.#runTransaction(context, async (client) => {
      await lockMemberTypeScope(client, scope);
      const current = await client.query<{ updated_at: string }>(`
        SELECT updated_at::TEXT FROM member_types
        WHERE scope_type = $1 AND network_id IS NOT DISTINCT FROM $2::BIGINT AND member_type_key = $3
        FOR UPDATE
      `, [scope.scope_type, scope.network_id ?? null, input.member_type_key]);
      const currentRow = current.rows[0];
      if (currentRow && input.revision !== revisionFor(currentRow.updated_at)) throw new MemberTypeConflictError();
      if (!currentRow && input.revision !== undefined) throw new MemberTypeNotFoundError();
      const defined = input.definition_state === 'defined' ? input : undefined;
      if (defined?.is_default) {
        await client.query(`
          UPDATE member_types
          SET is_default = FALSE
          WHERE scope_type = $1
            AND network_id IS NOT DISTINCT FROM $2::BIGINT
            AND member_type_key <> $3
            AND definition_state = 'defined'
            AND is_default
        `, [scope.scope_type, scope.network_id ?? null, input.member_type_key]);
      }
      const result = await client.query<MemberTypeRow>(`
        INSERT INTO member_types (
          scope_type, network_id, member_type_key, definition_state, singular_name, plural_name,
          description, status, is_default, allow_self_selection, directory_visibility,
          directory_filterable, sort_order
        ) VALUES (
          $1, $2::BIGINT, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13
        )
        ON CONFLICT (scope_type, network_id, member_type_key)
        DO UPDATE SET definition_state = EXCLUDED.definition_state,
                      singular_name = EXCLUDED.singular_name,
                      plural_name = EXCLUDED.plural_name,
                      description = EXCLUDED.description,
                      status = EXCLUDED.status,
                      is_default = EXCLUDED.is_default,
                      allow_self_selection = EXCLUDED.allow_self_selection,
                      directory_visibility = EXCLUDED.directory_visibility,
                      directory_filterable = EXCLUDED.directory_filterable,
                      sort_order = EXCLUDED.sort_order
        RETURNING member_type_key, scope_type, network_id::TEXT, definition_state,
                  singular_name, plural_name, description, status, is_default,
                  allow_self_selection, directory_visibility, directory_filterable, sort_order,
                  updated_at::TEXT
      `, [
        scope.scope_type, scope.network_id ?? null, input.member_type_key, input.definition_state,
        defined?.singular_name ?? null, defined?.plural_name ?? null, defined?.description ?? null,
        defined?.status ?? null, defined?.is_default ?? false, defined?.allow_self_selection ?? false,
        defined?.directory_visibility ?? null, defined?.directory_filterable ?? false,
        defined?.sort_order ?? null,
      ]);
      const row = result.rows[0];
      if (!row) throw new Error('Member type write returned no row.');
      await requireEffectiveDefault(client, scope);
      const assignmentCount = await this.assignmentCount(client, scope, input.member_type_key);
      return mapMemberType({ ...row, assignment_count: String(assignmentCount) });
    });
  }

  delete(scope: MemberTypeScope, memberTypeKey: string, revision: string, context: TransactionContext): Promise<void> {
    return this.#runTransaction(context, async (client) => {
      await lockMemberTypeScope(client, scope);
      const current = await client.query<{ updated_at: string }>(`
        SELECT updated_at::TEXT FROM member_types
        WHERE scope_type = $1 AND network_id IS NOT DISTINCT FROM $2::BIGINT AND member_type_key = $3
        FOR UPDATE
      `, [scope.scope_type, scope.network_id ?? null, memberTypeKey]);
      if (!current.rows[0]) throw new MemberTypeNotFoundError();
      if (revisionFor(current.rows[0].updated_at) !== revision) throw new MemberTypeConflictError();
      if (await this.assignmentCount(client, scope, memberTypeKey) > 0) {
        throw new MemberTypeConflictError('An assigned member type cannot be deleted.');
      }
      const result = await client.query(`
        DELETE FROM member_types
        WHERE scope_type = $1 AND network_id IS NOT DISTINCT FROM $2::BIGINT AND member_type_key = $3
      `, [scope.scope_type, scope.network_id ?? null, memberTypeKey]);
      if (result.rowCount !== 1) throw new Error('Member type was not found.');
      await requireEffectiveDefault(client, scope);
    });
  }

  private async assignmentCount(client: PoolClient, scope: MemberTypeScope, memberTypeKey: string): Promise<number> {
    const result = await client.query<{ assignment_count: string }>(`
      SELECT member_type_assignment_count(definition.id)::TEXT AS assignment_count
      FROM member_types AS definition
      WHERE definition.scope_type = $1
        AND definition.network_id IS NOT DISTINCT FROM $2::BIGINT
        AND definition.member_type_key = $3
    `, [scope.scope_type, scope.network_id ?? null, memberTypeKey]);
    return Number(result.rows[0]?.assignment_count ?? 0);
  }

  assign(
    networkId: string,
    userId: string,
    memberTypeKey: string | null,
    context: TransactionContext,
  ): Promise<void> {
    return this.#runTransaction(context, async (client) => {
      const result = await client.query(`
        INSERT INTO user_data (
          network_id, user_id, record_type, member_slug, role, status,
          joined_at, member_type_key
        )
        SELECT $1::BIGINT, effective.user_id, 'membership', effective.member_slug,
               effective.network_role, effective.membership_status,
               effective.joined_at, $3
        FROM effective_network_membership($1::BIGINT, $2::BIGINT) AS effective
        WHERE effective.membership_status = 'active'
        ON CONFLICT (network_id, membership_user_id)
        DO UPDATE SET member_type_key = EXCLUDED.member_type_key
        WHERE user_data.record_type = 'membership'
          AND user_data.status = 'active'
      `, [networkId, userId, memberTypeKey]);
      if (result.rowCount !== 1) throw new Error('Active Network member was not found.');
    });
  }
}

async function lockMemberTypeScope(client: PoolClient, scope: MemberTypeScope): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `member-type-scope:${scope.network_id ?? 'platform'}`,
  ]);
}

async function requireEffectiveDefault(client: PoolClient, scope: MemberTypeScope): Promise<void> {
  const result = scope.scope_type === 'platform'
    ? await client.query<{ valid: boolean }>(`
        SELECT COUNT(*) = 1 AS valid
        FROM member_types
        WHERE scope_type = 'platform'
          AND definition_state = 'defined'
          AND status = 'active'
          AND is_default
      `)
    : await client.query<{ valid: boolean }>(`
        SELECT effective_member_type_default_id($1::BIGINT) IS NOT NULL AS valid
      `, [scope.network_id]);
  if (result.rows[0]?.valid !== true) {
    throw new MemberTypeConflictError('One active default member type is required.');
  }
}

type MemberTypeRow = {
  member_type_key: string; scope_type: MemberTypeDefinition['scope_type']; network_id: string | null;
  definition_state: MemberTypeDefinition['definition_state']; singular_name: string | null;
  plural_name: string | null; description: string | null; status: 'active' | 'inactive' | null;
  is_default: boolean; allow_self_selection: boolean; directory_visibility: 'visible' | 'hidden' | null;
  directory_filterable: boolean; sort_order: number | null;
  updated_at: string; assignment_count: string;
};

function mapMemberType(row: MemberTypeRow): MemberTypeDefinition {
  const scope = {
    member_type_key: row.member_type_key,
    scope_type: row.scope_type,
    ...(row.network_id ? { network_id: row.network_id } : {}),
    assignment_count: Number(row.assignment_count),
    revision: revisionFor(row.updated_at),
  };
  if (row.definition_state !== 'defined') return { ...scope, definition_state: row.definition_state };
  if (row.singular_name === null || row.plural_name === null || row.description === null
    || row.status === null || row.directory_visibility === null || row.sort_order === null) {
    throw new Error('Stored member type definition is invalid.');
  }
  return {
    ...scope, definition_state: 'defined', singular_name: row.singular_name, plural_name: row.plural_name,
    description: row.description, status: row.status, is_default: row.is_default,
    allow_self_selection: row.allow_self_selection, directory_visibility: row.directory_visibility,
    directory_filterable: row.directory_filterable, sort_order: row.sort_order,
  };
}

function revisionFor(updatedAt: string): string {
  return createHash('sha256').update(updatedAt).digest('base64url');
}
