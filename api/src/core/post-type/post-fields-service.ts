import type { AdminTransactionRunner } from '../admin-content/types.ts';
import { authorizeCurrentPostEffect } from '../admin-content/current-post-authorization.ts';
import { currentSiteRequester } from '../auth/current-requester.ts';
import { createHash } from 'node:crypto';
import type { FieldRuntime } from '../field/runtime.ts';
import { fieldConditionValueKinds, flattenFields, projectFieldSchemaForAudience, resolveEffectiveFieldState, type FieldValue, type NormalizedFieldSubmissionAnswer, type FieldAudienceContext, type FieldSubmissionPersistedState } from '@platform/field';
import { PostgreSQLFieldValueLocks, fieldValueLockedOccurrences, type FieldValueLockOwner } from '../field/value-locks.ts';
import { InvalidFieldSourceError, type FieldSourceQueryInput, type FieldSourceQueryResult } from '@platform/field';
import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import type { RoleActor } from '../roles/types.ts';
import type { RoleAuthorization } from '../admin-content/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { PostFieldSchema, PostFieldValues, UpdatePostFieldValuesInput } from './site-types.ts';
import type { SitePostTypeService } from './site-service.ts';

type ValueRow = {
  field_id: string;
  field_key: string;
  occurrence_path: string[];
  value_kind: NormalizedFieldSubmissionAnswer['value_kind'];
  value_text: string | null;
  value_integer: string | null;
  value_decimal: string | null;
  value_boolean: boolean | null;
  value_timestamp: Date | null;
  value_json: unknown;
  updated_at: Date;
};

export class PostFieldValuesNotFoundError extends Error {}
export class PostFieldValuesForbiddenError extends Error {}
export class PostFieldValuesRevisionConflictError extends Error {}

export class PostFieldValuesService {
  private readonly runTransaction: AdminTransactionRunner;
  private readonly sitePostTypes: SitePostTypeService;
  private readonly roles: RoleAuthorization;
  private readonly field: FieldRuntime;
  private readonly locks: PostgreSQLFieldValueLocks;

  constructor(
    sitePostTypes: SitePostTypeService,
    roles: RoleAuthorization,
    field: FieldRuntime,
    runTransaction: AdminTransactionRunner = withTransaction,
    locks = new PostgreSQLFieldValueLocks(),
  ) {
    this.runTransaction = runTransaction;
    this.sitePostTypes = sitePostTypes;
    this.roles = roles;
    this.field = field;
    this.locks = locks;
  }

  async get(tenant: TenantContext, actor: RoleActor, postId: string): Promise<PostFieldValues> {
    const { schema, rows, audience, persisted } = await this.snapshot(tenant, actor, postId, 'read');
    return projectedValuesResult(schema, rows, audience, persisted);
  }

  async replace(tenant: TenantContext, actor: RoleActor, postId: string, input: UpdatePostFieldValuesInput, signal?: AbortSignal): Promise<PostFieldValues> {
    if (!/^[1-9][0-9]*$/u.test(postId)) throw new PostFieldValuesNotFoundError();
    if (!input || typeof input.revision !== 'string' || !Array.isArray(input.answers)) throw new PostFieldValuesRevisionConflictError();
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, signal }, async (client) => {
      await this.locks.serialize(client, lockOwner(tenant, actor, postId));
      const owner = (await client.query<{ author_user_id: string | null; post_type: string }>(
        'SELECT author_user_id::TEXT, post_type FROM post WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT',
        [postId, tenant.network_id, tenant.site_id],
      )).rows[0];
      if (!owner) throw new PostFieldValuesNotFoundError();
      const authorize = async (current: typeof owner) => authorizeCurrentPostEffect(client, tenant, actor,
        { author_user_id: current.author_user_id ?? '', post_type: current.post_type }, 'edit', this.roles,
        { types: () => [] }, this.sitePostTypes, () => new PostFieldValuesForbiddenError());
      await authorize(owner);
      const schema = await this.sitePostTypes.fieldSchema(tenant, owner.post_type, client);
      const locked = (await client.query<{ author_user_id: string | null; post_type: string }>(
        'SELECT author_user_id::TEXT, post_type FROM post WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT FOR UPDATE',
        [postId, tenant.network_id, tenant.site_id],
      )).rows[0];
      if (!locked) throw new PostFieldValuesNotFoundError();
      if (locked.post_type !== owner.post_type) throw new PostFieldValuesRevisionConflictError();
      await authorize(locked);
      const requester = await currentSiteRequester(client, tenant, actor, () => new PostFieldValuesForbiddenError());
      const audienceRoles = this.roles.audienceRoleKeys ? await this.roles.audienceRoleKeys(requester.current,
        { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id }, requester.context, client) : [];
      const current = await readRows(client, tenant, postId);
      if (revision(schema, current) !== input.revision) throw new PostFieldValuesRevisionConflictError();
      const persisted = await this.locks.snapshot(client, lockOwner(tenant, actor, postId), storedAnswers(current));
      const audience = { roles: [...audienceRoles] };
      const normalized = await this.field.processSubmission(schema, input.answers, {
        operation: 'admin.post.fields.replace', contextKey: 'post', schemaKey: locked.post_type,
        tenant, actor: { userId: actor.userId }, audience,
      }, { audience, capabilities: { edit_locks: true }, persisted });
      signal?.throwIfAborted();
      const definitions = flattenFields(schema.groups ?? []);
      const kinds = fieldConditionValueKinds(definitions);
      const preserved = persisted.answers.filter((answer) => {
        const definition = definitions.find((candidate) => candidate.id === answer.field_id);
        if (!definition || normalized.some((candidate) => candidate.field_id === answer.field_id && JSON.stringify(candidate.occurrence_path) === JSON.stringify(answer.occurrence_path))) return false;
        const state = resolveEffectiveFieldState(definition, occurrenceValues(persisted.answers, answer.occurrence_path), audience, kinds);
        return state.access !== 'editable' || !state.visible;
      });
      await client.query(`DELETE FROM post_field_value WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND post_id = $3::BIGINT`, [tenant.network_id, tenant.site_id, postId]);
      for (const answer of [...normalized, ...preserved]) { signal?.throwIfAborted(); await insertValue(client, tenant, postId, answer); }
      await this.locks.record(client, lockOwner(tenant, actor, postId), normalized);
      return projectedValuesResult(schema, await readRows(client, tenant, postId), audience, await this.locks.snapshot(client, lockOwner(tenant, actor, postId), [...normalized, ...preserved]));
    });
  }

  async source(tenant: TenantContext, actor: RoleActor, postId: string, input: FieldSourceQueryInput, signal?: AbortSignal): Promise<FieldSourceQueryResult> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InvalidFieldSourceError('The source request is invalid.');
    const { schema, audience, persisted } = await this.snapshot(tenant, actor, postId, 'edit', signal);
    if (schema.revision !== input.revision) throw new PostFieldValuesRevisionConflictError();
    return this.field.querySource(schema, input, { operation: 'admin.post.fields.source', contextKey: 'post', schemaKey: schema.schema_key,
      tenant, actor: { userId: actor.userId }, audience }, { signal, persisted });
  }

  private async snapshot(tenant: TenantContext, actor: RoleActor, postId: string, mode: 'read' | 'edit', signal?: AbortSignal) {
    if (!/^[1-9][0-9]*$/u.test(postId)) throw new PostFieldValuesNotFoundError();
    return this.runTransaction({ ...transactionContext(tenant, actor), signal }, async (client) => {
      const read = async (lock: boolean) => (await client.query<{ author_user_id: string | null; post_type: string }>(
        'SELECT author_user_id::TEXT, post_type FROM post WHERE id=$1::BIGINT AND network_id=$2::BIGINT AND site_id=$3::BIGINT' + (lock ? ' FOR SHARE' : ''),
        [postId, tenant.network_id, tenant.site_id])).rows[0];
      const owner = await read(false);
      if (!owner) throw new PostFieldValuesNotFoundError();
      const authorize = (row: typeof owner) => authorizeCurrentPostEffect(client, tenant, actor,
        { author_user_id: row.author_user_id ?? '', post_type: row.post_type }, mode, this.roles, { types: () => [] }, this.sitePostTypes, () => new PostFieldValuesForbiddenError());
      await authorize(owner);
      const schema = await this.sitePostTypes.fieldSchema(tenant, owner.post_type, client);
      const locked = await read(true);
      if (!locked) throw new PostFieldValuesNotFoundError();
      if (locked.post_type !== owner.post_type) throw new PostFieldValuesRevisionConflictError();
      await authorize(locked);
      const requester = await currentSiteRequester(client, tenant, actor, () => new PostFieldValuesForbiddenError());
      const audience = { roles: this.roles.audienceRoleKeys ? [...await this.roles.audienceRoleKeys(requester.current,
        { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id }, requester.context, client)] : [] };
      const rows = await readRows(client, tenant, postId);
      const persisted = await this.locks.snapshot(client, lockOwner(tenant, actor, postId), storedAnswers(rows));
      return { schema, rows, audience, persisted };
    });
  }
}

async function readRows(client: PoolClient, tenant: TenantContext, postId: string): Promise<ValueRow[]> {
  const result = await client.query<ValueRow>(`
    SELECT field.id::TEXT AS field_id, field.field_key, value.occurrence_path, value.value_kind,
           value.value_text, value.value_integer::TEXT, value.value_decimal::TEXT,
           value.value_boolean, value.value_timestamp, value.value_json, value.updated_at
    FROM post_field_value AS value
    JOIN fields AS field ON field.id = value.field_id AND field.status = 'active'
    WHERE value.network_id = $1::BIGINT AND value.site_id = $2::BIGINT AND value.post_id = $3::BIGINT
    ORDER BY field.sort_order, field.id, value.occurrence_path
    LIMIT 501
  `, [tenant.network_id, tenant.site_id, postId]);
  if (result.rows.length > 500) throw new RangeError('The post field value list exceeds its bound.');
  return result.rows;
}

async function insertValue(client: PoolClient, tenant: TenantContext, postId: string, answer: NormalizedFieldSubmissionAnswer): Promise<void> {
  if (!answer.field_id) throw new PostFieldValuesRevisionConflictError();
  const columns = storedValue(answer);
  await client.query(`
    INSERT INTO post_field_value (
      network_id, site_id, post_id, field_id, occurrence_path, value_kind,
      value_text, value_integer, value_decimal, value_boolean, value_timestamp, value_json
    ) VALUES ($1::BIGINT, $2::BIGINT, $3::BIGINT, $4::BIGINT, $5::UUID[], $6, $7, $8::BIGINT, $9::NUMERIC, $10::BOOLEAN, $11::TIMESTAMPTZ, $12::JSONB)
  `, [tenant.network_id, tenant.site_id, postId, answer.field_id, answer.occurrence_path, answer.value_kind, ...columns]);
}

function storedValue(answer: NormalizedFieldSubmissionAnswer): [string | null, string | null, string | null, boolean | null, string | null, string | null] {
  const value = answer.value;
  if (answer.value_kind === 'text') return [String(value), null, null, null, null, null];
  if (answer.value_kind === 'integer') return [null, String(value), null, null, null, null];
  if (answer.value_kind === 'decimal') return [null, null, String(value), null, null, null];
  if (answer.value_kind === 'boolean') return [null, null, null, value === true, null, null];
  if (answer.value_kind === 'timestamp') return [null, null, null, null, String(value), null];
  return [null, null, null, null, null, JSON.stringify(value)];
}

function projectedValuesResult(schema: PostFieldSchema, rows: readonly ValueRow[], audience: FieldAudienceContext, persisted: FieldSubmissionPersistedState): PostFieldValues {
  const definitions = flattenFields(schema.groups ?? []);
  const kinds = fieldConditionValueKinds(definitions);
  const answers = storedAnswers(rows);
  const visible = answers.filter((answer) => {
    const field = definitions.find((candidate) => candidate.id === answer.field_id);
    if (!field || field.input.password || field.field_type === 'password' || field.field_type === 'hidden') return false;
    const state = resolveEffectiveFieldState(field, occurrenceValues(answers, answer.occurrence_path), audience, kinds);
    return state.visible && state.access !== 'hidden' && state.access !== 'redacted';
  });
  const projected = projectFieldSchemaForAudience({ ...schema, groups: schema.groups ?? [] }, audience);
  const strip = (groups: typeof projected.groups): typeof projected.groups => groups.map((group) => ({ ...group,
    fields: group.fields.filter((field) => !field.input.password && field.field_type !== 'password' && field.field_type !== 'hidden'), groups: strip(group.groups) }));
  return {
    schema: { ...projected, groups: strip(projected.groups) } as PostFieldSchema,
    answers: visible.map(({ field_key, occurrence_path, value }) => ({ field_key, occurrence_path, value })),
    locked_occurrences: fieldValueLockedOccurrences(projected, { ...persisted, answers: visible }, audience),
    revision: revision(schema, rows),
  };
}

function lockOwner(tenant: TenantContext, actor: RoleActor, postId: string): FieldValueLockOwner {
  return { context: 'post', resourceKey: postId, userId: actor.userId, networkId: tenant.network_id, siteId: tenant.site_id };
}
function storedAnswers(rows: readonly ValueRow[]): NormalizedFieldSubmissionAnswer[] {
  return rows.map((row) => ({ field_id: row.field_id, field_key: row.field_key, occurrence_path: row.occurrence_path, value_kind: row.value_kind, value: rowValue(row) as NormalizedFieldSubmissionAnswer['value'] }));
}
function occurrenceValues(answers: readonly NormalizedFieldSubmissionAnswer[], path: readonly string[]) {
  return Object.fromEntries(answers.filter((answer) => answer.occurrence_path.length <= path.length && answer.occurrence_path.every((part, index) => path[index] === part)).map((answer) => [answer.field_key, answer.value]));
}

function rowValue(row: ValueRow): FieldValue {
  if (row.value_kind === 'text') return row.value_text ?? '';
  if (row.value_kind === 'integer') return row.value_integer ?? '';
  if (row.value_kind === 'decimal') return row.value_decimal ?? '';
  if (row.value_kind === 'boolean') return row.value_boolean ?? false;
  if (row.value_kind === 'timestamp') return row.value_timestamp?.toISOString() ?? '';
  return Array.isArray(row.value_json) ? row.value_json as FieldValue : String(row.value_json ?? '');
}

function revision(schema: PostFieldSchema, rows: readonly ValueRow[]): string {
  const payload = rows.map((row) => [row.field_key, row.occurrence_path, row.updated_at.toISOString(), rowValue(row)]);
  return createHash('sha256').update(JSON.stringify([schema.revision, payload])).digest('base64url');
}

function transactionContext(tenant: TenantContext, actor: RoleActor) {
  return { networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, platformAdmin: actor.platformAdmin, networkAdmin: actor.networkAdmin, siteAdmin: actor.siteAdmin };
}
