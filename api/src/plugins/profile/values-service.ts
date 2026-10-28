import type { ProfileFieldSchema, ProfileFieldValues, UpdateProfileFieldValuesInput } from '@platform/api-client';
import { fieldConditionValueKinds, flattenFields, projectFieldSchemaForAudience, type FieldRuntimeContext, type FieldValue, type FieldValueMap, type NormalizedFieldSubmissionAnswer } from '@platform/field';
import { PostgreSQLFieldValueLocks, fieldValueLockedOccurrences, type FieldValueLockOwner } from '../../core/field/value-locks.ts';
import { InvalidFieldSourceError, type FieldSourceQueryInput, type FieldSourceQueryResult } from '@platform/field';
import type { FieldRuntime } from '../../core/field/runtime.ts';
import type { FieldAudienceResolverContract } from '../../core/field/audience.ts';
import { withTransaction, withReadOnlyTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import type { ProfileFieldsService } from './fields-service.ts';
import type { ProfileHooks } from './hooks.ts';
import {
  PostgreSQLProfileValuesRepository,
  profileRowValue,
  profileValuesRevision,
  profileValuesTransactionContext,
  type ProfileValueRow,
} from './values-repository.ts';

export class ProfileValuesRevisionConflictError extends Error {}
export class ProfileValuesForbiddenError extends Error {}

export type ProfileValuesActor = {
  userId: string;
  platformAdmin: boolean;
  networkAdmin: boolean;
  siteAdmin: boolean;
};

type Runner = <T>(context: TransactionContext, operation: (client: import('pg').PoolClient) => Promise<T>) => Promise<T>;

export class ProfileValuesService {
  private readonly fields: Pick<ProfileFieldsService, 'getEffective'>;
  private readonly runtime: Pick<FieldRuntime, 'processSubmission' | 'resolveState' | 'querySource'>;
  private readonly audience: FieldAudienceResolverContract;
  private readonly repository: PostgreSQLProfileValuesRepository;
  private readonly runTransaction: Runner;
  private readonly hooks?: ProfileHooks;
  private readonly runReadOnlyTransaction: Runner;
  private readonly locks: PostgreSQLFieldValueLocks;

  constructor(
    fields: Pick<ProfileFieldsService, 'getEffective'>,
    runtime: Pick<FieldRuntime, 'processSubmission' | 'resolveState' | 'querySource'>,
    audience: FieldAudienceResolverContract,
    repository = new PostgreSQLProfileValuesRepository(),
    runTransaction: Runner = withTransaction,
    hooks?: ProfileHooks,
    runReadOnlyTransaction: Runner = withReadOnlyTransaction,
    locks = new PostgreSQLFieldValueLocks(),
  ) {
    this.fields = fields;
    this.runtime = runtime;
    this.audience = audience;
    this.repository = repository;
    this.runTransaction = runTransaction;
    this.hooks = hooks;
    this.runReadOnlyTransaction = runReadOnlyTransaction;
    this.locks = locks;
  }

  async get(tenant: TenantContext, actor: ProfileValuesActor): Promise<ProfileFieldValues> {
    this.validateActor(actor);
    return this.runReadOnlyTransaction(profileValuesTransactionContext(tenant, actor), async (client) => {
      const schema = await this.fields.getEffective(tenant, actor, client);
      const audience = await this.audience.resolve(tenant, actor, client);
      const rows = await this.repository.read(client, actor.userId);
      const persisted = await this.locks.snapshot(client, lockOwner(actor), storedAnswers(rows));
      const definitions = flattenFields(schema.groups);
      const kinds = fieldConditionValueKinds(definitions);
      const values: FieldValueMap = Object.fromEntries(rows.flatMap((row) => {
        const field = definitions.find((candidate) => candidate.id === row.field_id);
        return field ? [[field.key, profileRowValue(row)] as const] : [];
      }));
      const visibleRows: ProfileValueRow[] = [];
      for (const row of rows) {
        const field = definitions.find((candidate) => candidate.id === row.field_id);
        if (!field || field.input.password || field.field_type === 'password' || field.field_type === 'hidden') continue;
        const state = await this.runtime.resolveState(field, values, audience.context, {
          operation: 'profile.member.fields.get', contextKey: 'profile', schemaKey: 'default',
          tenant, actor: { userId: actor.userId }, audience: audience.context,
        } satisfies FieldRuntimeContext & { tenant: TenantContext }, kinds);
        if (state.visible && state.access !== 'hidden' && state.access !== 'redacted') visibleRows.push(row);
      }
      const projectedSchema = projectFieldSchemaForAudience(schema as never, audience.context) as ProfileFieldSchema;
      return { ...result(
        stripPrivateSchemaFields(projectedSchema),
        visibleRows,
        profileValuesRevision(schema.revision, rows),
      ), locked_occurrences: fieldValueLockedOccurrences(projectedSchema as never, { ...persisted, answers: storedAnswers(visibleRows) }, audience.context) };
    });
  }

  async replace(tenant: TenantContext, actor: ProfileValuesActor, input: UpdateProfileFieldValuesInput): Promise<ProfileFieldValues> {
    this.validateActor(actor);
    if (!input || typeof input.revision !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(input.revision) || !Array.isArray(input.answers)) {
      throw new ProfileValuesRevisionConflictError();
    }
    await this.runTransaction(profileValuesTransactionContext(tenant, actor), async (client) => {
      await this.locks.serialize(client, lockOwner(actor));
      const schema = await this.fields.getEffective(tenant, actor, client);
      const current = await this.repository.read(client, actor.userId);
      const currentRevision = profileValuesRevision(schema.revision, current);
      if (currentRevision !== input.revision) throw new ProfileValuesRevisionConflictError();
      const audience = await this.audience.resolve(tenant, actor, client);
      const persisted = await this.locks.snapshot(client, lockOwner(actor), storedAnswers(current));
      const definitions = flattenFields(schema.groups);
      const kinds = fieldConditionValueKinds(definitions);
      const fieldMap = new Map(definitions.flatMap((field) => field.id ? [[field.key, field] as const] : []));
      const values: Record<string, FieldValue | undefined> = {};
      for (const row of current) {
        const field = definitions.find((candidate) => candidate.id === row.field_id);
        if (field && values[field.key] === undefined) values[field.key] = profileRowValue(row);
      }
      const submittedFieldIds = new Set<string>();
      for (const answer of input.answers) {
        const field = fieldMap.get(answer.field_key);
        if (!field) continue;
        if (field.id) submittedFieldIds.add(field.id);
        const state = await this.runtime.resolveState(field, values, audience.context, {
          operation: 'profile.member.fields.replace', contextKey: 'profile', schemaKey: 'default',
          tenant, actor: { userId: actor.userId }, audience: audience.context,
        } satisfies FieldRuntimeContext & { tenant: TenantContext }, kinds);
        const retained = persisted.answers.find((candidate) => candidate.field_key === answer.field_key && JSON.stringify(candidate.occurrence_path) === JSON.stringify(answer.occurrence_path));
        if (state.access !== 'editable' && (state.access !== 'read_only' || !retained || JSON.stringify(retained.value) !== JSON.stringify(answer.value))) throw new ProfileValuesForbiddenError();
      }
      const normalized = await this.runtime.processSubmission(schema, input.answers, {
        operation: 'profile.member.fields.replace', contextKey: 'profile', schemaKey: 'default',
        tenant, actor: { userId: actor.userId }, audience: audience.context,
      }, { audience: audience.context, capabilities: { edit_locks: true }, persisted });
      await this.repository.replace(client, actor.userId, [...new Set([...submittedFieldIds, ...normalized.flatMap((answer) => answer.field_id ? [answer.field_id] : [])])], normalized);
      await this.locks.record(client, lockOwner(actor), normalized);
      return result(schema, await this.repository.read(client, actor.userId));
    });
    const updated = await this.get(tenant, actor);
    await this.hooks?.doAction('profile.member.updated', tenant, actor, updated);
    return updated;
  }

  async source(tenant: TenantContext, actor: ProfileValuesActor, input: FieldSourceQueryInput, signal?: AbortSignal): Promise<FieldSourceQueryResult> {
    this.validateActor(actor);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InvalidFieldSourceError('The source request is invalid.');
    return this.runReadOnlyTransaction({ ...profileValuesTransactionContext(tenant, actor), signal }, async (client) => {
      const schema = await this.fields.getEffective(tenant, actor, client);
      if (schema.revision !== input.revision) throw new ProfileValuesRevisionConflictError();
      const audience = await this.audience.resolve(tenant, actor, client);
      const rows = await this.repository.read(client, actor.userId);
      const persisted = await this.locks.snapshot(client, lockOwner(actor), storedAnswers(rows));
      return this.runtime.querySource(schema, input, { operation: 'profile.member.fields.source', contextKey: 'profile', schemaKey: 'default',
        tenant, actor: { userId: actor.userId }, audience: audience.context }, { signal, persisted });
    });
  }

  async export(tenant: TenantContext, actor: ProfileValuesActor) {
    return {
      profile: await this.get(tenant, actor),
      exported_at: new Date().toISOString(),
    };
  }

  async erase(tenant: TenantContext, actor: ProfileValuesActor, revision: string) {
    this.validateActor(actor);
    if (!/^[A-Za-z0-9_-]{43}$/u.test(revision)) throw new ProfileValuesRevisionConflictError();
    const erased = await this.runTransaction(profileValuesTransactionContext(tenant, actor), async (client) => {
      await this.locks.serialize(client, lockOwner(actor));
      const schema = await this.fields.getEffective(tenant, actor, client);
      const current = await this.repository.read(client, actor.userId);
      if (profileValuesRevision(schema.revision, current) !== revision) throw new ProfileValuesRevisionConflictError();
      const count = await this.repository.erase(client, actor.userId);
      await this.locks.erase(client, lockOwner(actor));
      return { count, schemaRevision: schema.revision };
    });
    const result = { erased_field_count: erased.count, revision: profileValuesRevision(erased.schemaRevision, []) };
    await this.hooks?.doAction('profile.member.erased', tenant, actor, result);
    return result;
  }

  private validateActor(actor: ProfileValuesActor): void {
    if (!/^[1-9][0-9]*$/u.test(actor.userId)) throw new ProfileValuesForbiddenError();
  }
}

function lockOwner(actor: ProfileValuesActor): FieldValueLockOwner { return { context: 'profile', resourceKey: actor.userId, userId: actor.userId }; }

function storedAnswers(rows: readonly ProfileValueRow[]): NormalizedFieldSubmissionAnswer[] {
  return rows.map((row) => ({ field_id: row.field_id, field_key: row.field_key, occurrence_path: row.occurrence_path, value_kind: row.value_kind, value: profileRowValue(row) as NormalizedFieldSubmissionAnswer['value'] }));
}

function result(
  schema: ProfileFieldSchema,
  rows: readonly ProfileValueRow[],
  revision = profileValuesRevision(schema.revision, rows),
): ProfileFieldValues {
  return {
    schema,
    answers: rows.map((row) => ({ field_key: row.field_key, occurrence_path: row.occurrence_path, value: profileRowValue(row) })),
    revision,
  };
}

function stripPrivateSchemaFields(schema: ProfileFieldSchema): ProfileFieldSchema {
  return {
    ...schema,
    groups: schema.groups.map((group) => ({
      ...group,
      fields: group.fields.filter((field) => !field.input.password && field.field_type !== 'password' && field.field_type !== 'hidden'),
      groups: group.groups.map((nested) => stripPrivateGroup(nested)),
    })),
  };
}

function stripPrivateGroup(group: ProfileFieldSchema['groups'][number]): ProfileFieldSchema['groups'][number] {
  return {
    ...group,
    fields: group.fields.filter((field) => !field.input.password && field.field_type !== 'password' && field.field_type !== 'hidden'),
    groups: group.groups.map((nested) => stripPrivateGroup(nested)),
  };
}
