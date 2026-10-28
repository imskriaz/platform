import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import type { SitePostTypeService } from './site-service.ts';
import type { FieldRuntime } from '../field/runtime.ts';
import type { NormalizedFieldSubmissionAnswer } from '@platform/field';
import { PostFieldValuesService, PostFieldValuesForbiddenError, PostFieldValuesRevisionConflictError } from './post-fields-service.ts';

test('Post Field effects pin current role/type/schema and ownership before revision and writes', async () => {
  const tenant = { network_id: '2', site_id: '20' } as TenantContext;
  const order: string[] = [];
  let allowed = true;
  let writes = 0;
  const client = { query: async (sql: string) => {
    if (sql.includes('lock_current_requester')) return { rows: [{ platform_admin: false, network_admin: false }] };
    if (sql.includes('FROM post WHERE')) { order.push(sql.includes('FOR UPDATE') ? 'post-lock' : 'post-read'); return { rows: [{ author_user_id: '7', post_type: 'sample.article' }] }; }
    if (sql.startsWith('DELETE FROM')) { writes += 1; return { rows: [] }; }
    return { rows: [] };
  } } as unknown as PoolClient;
  const schema = { revision: 'schema-version' };
  const locks = { serialize: async () => {}, snapshot: async (_client: unknown, _owner: unknown, answers: readonly NormalizedFieldSubmissionAnswer[]) => ({ now: 1_000, first_saved: {}, answers }), record: async () => {}, erase: async () => {} };
  const siteTypes = {
    effectiveTypes: async (_tenant: unknown, current: PoolClient) => { assert.equal(current, client); order.push('type'); return [{ key: 'sample.article', capability_key: 'core.posts' }]; },
    fieldSchema: async (_tenant: unknown, _type: string, current: PoolClient) => { assert.equal(current, client); order.push('schema'); return schema; },
  } as unknown as SitePostTypeService;
  const field = { processSubmission: async (_schema: unknown, _answers: unknown, context: { audience: { roles: string[] } }) => {
    assert.deepEqual(context.audience.roles, ['sample.editor']); return [];
  } } as unknown as FieldRuntime;
  const service = new PostFieldValuesService(siteTypes, {
    allowed: async (actor, _scope, _capability, action, _context, current) => {
      assert.equal(current, client); assert.equal(actor.platformAdmin, false); assert.equal(action, 'edit_own'); return allowed;
    }, audienceRoleKeys: async (_actor, _scope, _context, current) => { assert.equal(current, client); return ['sample.editor']; },
  }, field, async (context, operation) => { context.signal?.throwIfAborted(); const result = await operation(client); context.signal?.throwIfAborted(); return result; }, locks);
  const input = { revision: createHash('sha256').update(JSON.stringify([schema.revision, []])).digest('base64url'), answers: [] };
  await service.replace(tenant, { userId: '7', platformAdmin: true, roleKey: 'stale.role' }, '1', input);
  assert.ok(order.indexOf('type') < order.indexOf('post-lock')); assert.ok(order.indexOf('schema') < order.indexOf('post-lock'));
  assert.equal(writes, 1);
  allowed = false; await assert.rejects(service.replace(tenant, { userId: '7' }, '1', input), PostFieldValuesForbiddenError); assert.equal(writes, 1);
  allowed = true; await assert.rejects(service.replace(tenant, { userId: '7' }, '1', { ...input, revision: 'stale' }), PostFieldValuesRevisionConflictError); assert.equal(writes, 1);
  const controller = new AbortController(); controller.abort(new Error('cancelled'));
  await assert.rejects(service.replace(tenant, { userId: '7' }, '1', input, controller.signal), /cancelled/u); assert.equal(writes, 1);
});
