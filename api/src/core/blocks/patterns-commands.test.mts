import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import type { TenantContext } from '../tenancy/resolver.ts';
import { createPostCommandKey, postCreationCommandPolicy } from '@platform/api-client/post-creation-command';
import { blockAuthoringCreation } from './patterns-commands.ts';
import { BlockPatternConflictError, BlockPatternCapacityError } from './patterns-types.ts';

test('creation receipt replay preserves the result and expiry prevents resurrection after deletion or cleanup', async () => {
  let now = Date.now(), saved: { request_hash: string; result_id: string } | undefined, creations = 0, count = 0;
  const key = createPostCommandKey(now), tenant = { network_id: '7', site_id: '8' } as TenantContext;
  const client = { query: async (sql: string, values: unknown[] = []) => {
    if (sql.includes('AS now_ms')) return { rows: [{ now_ms: String(now) }] };
    if (sql.includes('SELECT request_hash')) return { rows: saved ? [saved] : [] };
    if (sql.includes('COUNT(*)')) return { rows: [{ total: String(count) }] };
    if (sql.includes('INSERT INTO block_authoring_command')) { saved = { request_hash: String(values[5]), result_id: String(values[6]) }; return { rows: [{ result_id: saved.result_id }] }; }
    return { rows: [] };
  } } as unknown as PoolClient;
  const create = async () => { creations++; return 'c9df0e0e-3931-43cd-8b5f-ff9bcdd9beaa'; };
  const result = await blockAuthoringCreation(client, tenant, '42', 'pattern', key, { name: 'Authored' }, create);
  assert.equal(await blockAuthoringCreation(client, tenant, '42', 'pattern', key, { name: 'Authored' }, create), result);
  assert.equal(creations, 1);
  await assert.rejects(blockAuthoringCreation(client, tenant, '42', 'pattern', key, { name: 'Changed' }, create), BlockPatternConflictError);
  saved = undefined; now += postCreationCommandPolicy.lifetimeMs;
  await assert.rejects(blockAuthoringCreation(client, tenant, '42', 'pattern', key, { name: 'Authored' }, create), BlockPatternConflictError);
  assert.equal(creations, 1);
  count = postCreationCommandPolicy.maximumPendingPerUserSite;
  await assert.rejects(blockAuthoringCreation(client, tenant, '42', 'pattern', createPostCommandKey(now), {}, create), BlockPatternCapacityError);
});
