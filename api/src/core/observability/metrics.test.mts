import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiRequestMetrics } from './metrics.ts';

test('records bounded operation and status metrics without request data', () => {
  const metrics = new ApiRequestMetrics();
  metrics.record('listPosts', 200, 12.5);
  metrics.record('listPosts', 503, 18);
  metrics.record(undefined, 404, 4);

  assert.deepEqual(metrics.snapshot(), [
    {
      operationId: 'listPosts',
      requests: 2,
      failures: 1,
      totalDurationMs: 30.5,
      maxDurationMs: 18,
      statuses: { '2xx': 1, '3xx': 0, '4xx': 0, '5xx': 1 },
    },
    {
      operationId: 'unknown',
      requests: 1,
      failures: 0,
      totalDurationMs: 4,
      maxDurationMs: 4,
      statuses: { '2xx': 0, '3xx': 0, '4xx': 1, '5xx': 0 },
    },
  ]);
});

test('bounds duration and operation series cardinality', () => {
  const metrics = new ApiRequestMetrics();
  metrics.record('slow', 200, Number.POSITIVE_INFINITY);
  for (let index = 0; index < 300; index += 1) metrics.record(`operation-${index}`, 200, 1);
  const snapshot = metrics.snapshot();
  assert.equal(snapshot.find((metric) => metric.operationId === 'slow')?.maxDurationMs, 60_000);
  assert.equal(snapshot.length, 256);
});
