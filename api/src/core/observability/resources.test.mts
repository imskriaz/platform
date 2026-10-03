import assert from 'node:assert/strict';
import test from 'node:test';
import { resourceSnapshot, startResourceMonitoring, stopResourceMonitoring } from './resources.ts';

test('reports low-cardinality resource state and explicit unavailable database without sensitive labels', () => {
  startResourceMonitoring();
  const value = resourceSnapshot(() => ({ totalCount: 8, idleCount: 3, waitingCount: 1 }));
  assert.equal(value.pool_total, 8);
  assert.equal(value.pool_waiting, 1);
  assert.deepEqual(value.plugin_operations, { active_operations: 0, accepting: true });
  assert.equal(value.plugin_workers.release_facades, 0);
  assert.ok(value.rss_bytes > 0);
  assert.ok(value.heap_total_bytes >= value.heap_used_bytes);
  assert.equal(resourceSnapshot(() => { throw new Error('protected'); }).pool_available, false);
  assert.doesNotMatch(JSON.stringify(value), /credential|user_id|url|protected/);
  stopResourceMonitoring(); stopResourceMonitoring();
});
