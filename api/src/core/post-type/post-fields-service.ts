import type { AdminTransactionRunner } from '../admin-content/types.ts';
import { authorizeCurrentPostEffect } from '../admin-content/current-post-authorization.ts';
import { currentSiteRequester } from '../auth/current-requester.ts';
import { createHash } from 'node:crypto';
import type { FieldRuntime } from '../field/runtime.ts';
import type { FieldValue, NormalizedFieldSubmissionAnswer } from '@platform/field';
import type { PoolClient } from 'pg';
import { withReadOnlyTransaction, withTransaction } from '../../database/pool.ts';
import type { RoleActor, RoleScope } from '../roles/types.ts';
import type { RoleAuthorization } from '../admin-content/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { PostFieldSchema, PostFieldValues, UpdatePostFieldValuesInput } from './site-types.ts';
import type { SitePostTypeService } from './site-service.ts';

type ValueRow = {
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

  constructor(
    sitePostTypes: SitePostTypeService,
    roles: RoleAuthorization,
    field: FieldRuntime,
    runTransaction: AdminTransactionRunner = withTransaction,
  ) {
    this.runTransaction = runTransaction;
    this.sitePostTypes = sitePostTypes;
    this.roles = roles;
    this.field = field;
  }

  async get(tenant: TenantContext, actor: RoleActor, postId: string): Promise<PostFieldValues> {
    const owner = await this.authorize(tenant, actor, postId, 'read');
    const schema = await this.sitePostTypes.fieldSchema(tenant, owner.postType);
    return withReadOnlyTransaction(transactionContext(tenant, actor), async (client) => valuesResult(schema, await readRows(client, tenant, postId)));
  }

  async replace(tenant: TenantContext, actor: RoleActor, postId: string, input: UpdatePostFieldValuesInput, signal?: AbortSignal): Promise<PostFieldValues> {
    if (!/^[1-9][0-9]*$/u.test(postId)) throw new PostFieldValuesNotFoundError();
    if (!input || typeof input.revision !== 'string' || !Array.isArray(input.answers)) throw new PostFieldValuesRevisionConflictError();
    return this.runTransaction({ networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, signal }, async (client) => {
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
      const normalized = await this.field.processSubmission(schema, input.answers, {
        operation: 'admin.post.fields.replace', contextKey: 'post', schemaKey: locked.post_type,
        actor: { userId: actor.userId }, audience: { roles: [...audienceRoles] },
      });
      signal?.throwIfAborted();
      await client.query(`DELETE FROM post_field_value WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND post_id = $3::BIGINT`, [tenant.network_id, tenant.site_id, postId]);
      for (const answer of normalized) { signal?.throwIfAborted(); await insertValue(client, tenant, postId, answer); }
      return valuesResult(schema, await readRows(client, tenant, postId));
    });
  }

  private async authorize(tenant: TenantContext, actor: RoleActor, postId: string, mode: 'read' | 'edit') {
    if (!/^[1-9][0-9]*$/u.test(postId)) throw new PostFieldValuesNotFoundError();
    const owner = await withReadOnlyTransaction(transactionContext(tenant, actor), async (client) => {
      const result = await client.query<{ author_user_id: string | null; post_type: string }>(`SELECT author_user_id::TEXT, post_type FROM post WHERE id = $1::BIGINT AND network_id = $2::BIGINT AND site_id = $3::BIGINT LIMIT 1`, [postId, tenant.network_id, tenant.site_id]);
      return result.rows[0];
    });
    if (!owner) throw new PostFieldValuesNotFoundError();
    const definition = (await this.sitePostTypes.effectiveTypes(tenant)).find((candidate) => candidate.key === owner.post_type);
    if (!definition) throw new PostFieldValuesNotFoundError();
    const own = owner.author_user_id === actor.userId;
    const action = `${mode}_${own ? 'own' : 'others'}`;
    const scope: RoleScope = { scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id };
    if (!await this.roles.allowed(actor, scope, definition.capability_key, action)) throw new PostFieldValuesForbiddenError();
    return { postType: owner.post_type };
  }
}

async function readRows(client: PoolClient, tenant: TenantContext, postId: string): Promise<ValueRow[]> {
  const result = await client.query<ValueRow>(`
    SELECT field.field_key, value.occurrence_path, value.value_kind,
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

function valuesResult(schema: PostFieldSchema, rows: readonly ValueRow[]): PostFieldValues {
  return {
    schema,
    answers: rows.map((row) => ({ field_key: row.field_key, occurrence_path: row.occurrence_path, value: rowValue(row) })),
    revision: revision(schema, rows),
  };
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
