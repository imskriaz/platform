import assert from 'node:assert/strict';
import test from 'node:test';
import { performanceGateConfiguration, runPerformanceGate } from './performance-gate.mjs';

test('performance gate expands only loopback read scenarios with bounded settings', () => {
  const configuration = performanceGateConfiguration({ PERF_BASE_URL: 'http://localhost:3100', PERF_REQUESTS: '12', PERF_CONCURRENCY: '3' });
  assert.equal(configuration.scenarios.length, 4);
  assert.equal(configuration.scenarios[0].url, 'http://localhost:3100/health');
  assert.equal(configuration.scenarios[3].requests, 12);
  assert.equal(configuration.scenarios[3].concurrency, 3);
  assert.throws(() => performanceGateConfiguration({ PERF_BASE_URL: 'https://example.com' }), /loopback/u);
});

test('performance gate reports status and p95 budget violations', async () => {
  const configuration = performanceGateConfiguration({ PERF_BASE_URL: 'http://127.0.0.1:3000', PERF_REQUESTS: '1' });
  const result = await runPerformanceGate(configuration, async () => ({
    latency_ms: { p50: 1, p95: 900, p99: 900, max: 900 },
    statuses: { '200': 1, '503': 1 },
  }));
  assert.equal(result.passed, false);
  assert.equal(result.failures.length, 8);
  assert.match(result.failures[0], /unexpected statuses/u);
  assert.match(result.failures[1], /p95/u);
});

test('performance gate passes a bounded healthy result', async () => {
  const configuration = performanceGateConfiguration({ PERF_BASE_URL: 'http://127.0.0.1:3000', PERF_REQUESTS: '1' });
  const result = await runPerformanceGate(configuration, async () => ({
    latency_ms: { p50: 1, p95: 2, p99: 3, max: 4 },
    statuses: { '200': 1 },
  }));
  assert.equal(result.passed, true);
  assert.equal(result.failures.length, 0);
});
