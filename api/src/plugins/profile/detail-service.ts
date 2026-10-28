import type { MemberProfile } from '@platform/api-client';
import {
  flattenFields,
  fieldConditionValueKinds,
  type FieldDefinition,
  type FieldValue,
  type FieldValueMap,
} from '@platform/field';
import type { PoolClient } from 'pg';
import { withReadOnlyTransaction, type TransactionContext } from '../../database/pool.ts';
import type { FieldAudienceResolverContract } from '../../core/field/audience.ts';
import type { CoreFieldContext } from '../../core/extensions/core-hooks.ts';
import type { FieldRuntime } from '../../core/field/runtime.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import type { ProfileHooks } from './hooks.ts';
import type { ProfileFieldsService } from './fields-service.ts';
import {
  MemberProfileProjectionError,
  MemberProfileNotFoundError,
} from './detail-errors.ts';
import {
  PostgreSQLMemberProfileRepository,
  type MemberProfileProjection,
  type MemberProfileValueRow,
} from './detail-repository.ts';

export type MemberProfileActor = {
  userId: string;
  platformAdmin: boolean;
  networkAdmin: boolean;
  siteAdmin: boolean;
};

export type MemberProfileRepositoryContract = Pick<PostgreSQLMemberProfileRepository, 'get'>;
export type MemberProfileTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

const MAXIMUM_PROFILE_VALUES = 500;

export class MemberProfileService {
  private readonly fields: Pick<ProfileFieldsService, 'getEffective'>;
  private readonly audience: FieldAudienceResolverContract;
  private readonly fieldRuntime: Pick<FieldRuntime, 'resolveState'>;
  private readonly repository: MemberProfileRepositoryContract;
  private readonly runTransaction: MemberProfileTransactionRunner;
  private readonly hooks?: ProfileHooks;

  constructor(
    fields: Pick<ProfileFieldsService, 'getEffective'>,
    audience: FieldAudienceResolverContract,
    fieldRuntime: Pick<FieldRuntime, 'resolveState'>,
    repository: MemberProfileRepositoryContract = new PostgreSQLMemberProfileRepository(),
    runTransaction: MemberProfileTransactionRunner = withReadOnlyTransaction,
    hooks?: ProfileHooks,
  ) {
    this.fields = fields;
    this.audience = audience;
    this.fieldRuntime = fieldRuntime;
    this.repository = repository;
    this.runTransaction = runTransaction;
    this.hooks = hooks;
  }

  async get(
    tenant: TenantContext,
    actor: MemberProfileActor,
    memberId: string,
  ): Promise<MemberProfile> {
    if (!/^[1-9][0-9]*$/u.test(memberId)) throw new MemberProfileNotFoundError();
    const result = await this.runTransaction(transactionContext(tenant, actor), async (client) => {
      const projection = await this.repository.get(client, tenant, memberId);
      if (!projection) throw new MemberProfileNotFoundError();
      const schema = await this.fields.getEffective(tenant, actor, client);
      const viewer = await this.audience.resolve(tenant, actor, client);
      return projectMember(projection, flattenFields(schema.groups), viewer.context, this.fieldRuntime, tenant, actor);
    });
    await this.hooks?.doAction('profile.member.viewed', tenant, actor, result);
    return this.hooks
      ? this.hooks.applyFilters('profile.member.get', result, tenant, actor, memberId)
      : result;
  }
}

async function projectMember(
  projection: MemberProfileProjection,
  definitions: readonly FieldDefinition[],
  audience: Parameters<FieldRuntime['resolveState']>[2],
  fieldRuntime: Pick<FieldRuntime, 'resolveState'>,
  tenant: TenantContext,
  actor: MemberProfileActor,
): Promise<MemberProfile> {
  if (projection.values.length > MAXIMUM_PROFILE_VALUES) throw new MemberProfileProjectionError('Member profile has too many values.');
  const publicDefinitions = definitions.filter((field) => !field.input.password && field.field_type !== 'password' && field.field_type !== 'hidden');
  const byId = new Map(publicDefinitions.flatMap((field) => field.id ? [[field.id, field] as const] : []));
  const valuesByKey = new Map<string, FieldValue[]>();
  for (const value of projection.values) {
    const field = byId.get(value.field_id);
    if (!field || field.value_kind !== value.value_kind) continue;
    const parsed = parseValue(value);
    const current = valuesByKey.get(field.key) ?? [];
    current.push(parsed);
    valuesByKey.set(field.key, current);
  }
  const valueMap: FieldValueMap = Object.fromEntries(
    [...valuesByKey.entries()].map(([key, values]) => [key, values[0]]),
  );
  const visible = new Map<string, { field: FieldDefinition; value: FieldValue }>();
  const kinds = fieldConditionValueKinds(publicDefinitions);
  for (const field of publicDefinitions) {
    const state = await fieldRuntime.resolveState(field, valueMap, audience, {
      operation: 'profile.member.view',
      contextKey: 'profile',
      schemaKey: 'default',
      tenant,
      actor: { userId: actor.userId },
    } satisfies CoreFieldContext, kinds);
    if (state.visible && state.access !== 'redacted' && state.value !== undefined) {
      visible.set(field.id ?? field.key, { field: state.field, value: state.value });
    }
  }
  const fields: MemberProfile['fields'] = [];
  for (const value of projection.values) {
    const field = byId.get(value.field_id);
    const state = field ? visible.get(field.id ?? field.key) : undefined;
    if (!field || !state) continue;
    fields.push({
      field_key: field.key,
      label: field.general.label,
      occurrence_path: value.occurrence_path,
      value: parseValue(value),
    });
  }
  return { ...projection.member, fields };
}

function parseValue(row: MemberProfileValueRow): FieldValue {
  switch (row.value_kind) {
    case 'text': return row.value_text;
    case 'integer': {
      const value = Number(row.value_integer);
      if (!Number.isSafeInteger(value)) throw new MemberProfileProjectionError();
      return value;
    }
    case 'decimal': {
      const value = Number(row.value_decimal);
      if (!Number.isFinite(value)) throw new MemberProfileProjectionError();
      return value;
    }
    case 'boolean': return row.value_boolean;
    case 'timestamp': return row.value_timestamp;
    case 'json': return jsonValue(row.value_json);
  }
}

function jsonValue(value: unknown): FieldValue {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value) && value.every((item) => item === null || typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean')) return value;
  throw new MemberProfileProjectionError();
}

function transactionContext(tenant: TenantContext, actor: MemberProfileActor): TransactionContext {
  return {
    networkId: tenant.network_id,
    siteId: tenant.site_id,
    userId: actor.userId,
    platformAdmin: actor.platformAdmin,
    networkAdmin: actor.networkAdmin,
    siteAdmin: actor.siteAdmin,
  };
}
