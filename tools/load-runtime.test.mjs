import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';

import { loadConfiguration, runLoad, summarizeLoad } from './load-runtime.mjs';

test('load configuration is local-only and explicitly bounded', () => {
  const configuration = loadConfiguration({
    LOAD_URL: 'http://127.0.0.1:3100/health',
    LOAD_HOST: 'site.localhost:3100',
    LOAD_REQUESTS: '500',
    LOAD_CONCURRENCY: '16',
    LOAD_TIMEOUT_MS: '2000',
  });

  assert.equal(configuration.requests, 500);
  assert.equal(configuration.concurrency, 16);
  assert.equal(configuration.timeoutMs, 2_000);
  assert.equal(configuration.host, 'site.localhost:3100');
  assert.throws(() => loadConfiguration({ LOAD_URL: 'https://example.com/' }), /loopback/u);
  assert.throws(() => loadConfiguration({ LOAD_CONCURRENCY: '65' }), /between 1 and 64/u);
  assert.throws(() => loadConfiguration({ LOAD_REQUESTS: '10001' }), /between 1 and 10000/u);
  assert.throws(() => loadConfiguration({ LOAD_HOST: 'localhost\r\nX-Test: injected' }), /valid HTTP authority/u);
});

test('load summary uses nearest-rank percentiles and includes every status', () => {
  const summary = summarizeLoad([1, 2, 3, 4, 100], new Map([['200', 4], ['503', 1]]), 1_000);

  assert.deepEqual(summary, {
    completed: 5,
    duration_ms: 1_000,
    throughput_rps: 5,
    latency_ms: { p50: 3, p95: 100, p99: 100, max: 100 },
    statuses: { 200: 4, 503: 1 },
  });
});

test('runtime load reuses a bounded number of sockets and drains responses', async () => {
  let active = 0;
  let maximumActive = 0;
  const server = createServer((_request, response) => {
    active += 1;
    maximumActive = Math.max(maximumActive, active);
    setTimeout(() => {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end('{"status":"ok"}');
      active -= 1;
    }, 5);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP address.');
    const configuration = loadConfiguration({
      LOAD_URL: `http://127.0.0.1:${address.port}/health`,
      LOAD_REQUESTS: '24',
      LOAD_CONCURRENCY: '4',
    });
    const result = await runLoad(configuration);

    assert.deepEqual(result.statuses, { 200: 24 });
    assert.equal(result.completed, 24);
    assert.ok(maximumActive <= 4);
    assert.ok(result.throughput_rps > 0);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
