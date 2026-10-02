import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { comparisonConfiguration, compareRuntime } from './compare-runtime.mjs';

const base = { COMPARE_OLD_URL: 'http://127.0.0.1:3001', COMPARE_NEW_URL: 'http://127.0.0.1:3002',
  COMPARE_OLD_REVISION: 'old-abc', COMPARE_NEW_REVISION: 'new-def', COMPARE_REQUESTS: '3', COMPARE_ROUNDS: '2',
  COMPARE_EQUIVALENCE_SHA256: 'a'.repeat(64) };
const secret = 'never-report-this-password';
const token = 'private-session-token-1234567890';

async function fixture(handler, run) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); }
}

test('strict pinned loopback configuration rejects malformed and unbounded inputs without reflecting secrets', () => {
  const config = comparisonConfiguration(base);
  assert.equal(config.targets.length, 2);
  assert.equal(config.concurrency, 4);
  for (const mutation of [
    { COMPARE_OLD_URL: 'https://example.com/' }, { COMPARE_NEW_URL: `http://user:${secret}@localhost/` },
    { COMPARE_OLD_URL: `http://localhost/?secret=${secret}` }, { COMPARE_NEW_HOST: 'localhost\r\nCookie: secret' },
    { COMPARE_NEW_HOST: 'localhost:99999' }, { COMPARE_OLD_REVISION: '' }, { COMPARE_REQUESTS: '1001' },
    { COMPARE_ROUNDS: '6' }, { COMPARE_CONCURRENCY: '17' }, { COMPARE_TIMEOUT_MS: '0' },
    { COMPARE_DEADLINE_MS: '300001' }, { COMPARE_RESPONSE_LIMIT_BYTES: '8388609' },
    { COMPARE_EQUIVALENCE_SHA256: secret }, { COMPARE_SCENARIOS: secret },
    { COMPARE_SCENARIOS: '[{"path":"//example.com","authenticated":false}]' },
    { COMPARE_SCENARIOS: '[{"path":"/a\\\\b","authenticated":false}]' },
    { COMPARE_SCENARIOS: '[{"path":"/api/v1/auth/logout","authenticated":false}]' },
    { COMPARE_SCENARIOS: '[{"path":"/","authenticated":false,"method":"POST"}]' },
    { COMPARE_SCENARIOS: '[{"path":"/","authenticated":true}]' },
  ]) assert.throws(() => comparisonConfiguration({ ...base, ...mutation }), (error) => !error.message.includes(secret));
  assert.equal(comparisonConfiguration({ ...base, COMPARE_OLD_URL: 'http://[::1]:3001' }).targets[0].url.hostname, '[::1]');
});

test('equivalent public reads report bounded repeated samples and deltas; no record is inconclusive', async () => {
  let active = 0;
  let maximum = 0;
  await fixture((req, res) => {
    assert.equal(req.headers.origin, `http://${req.headers.host}`);
    assert.equal(req.headers['x-platform-site-path'], '/');
    active += 1; maximum = Math.max(maximum, active);
    setTimeout(() => { res.setHeader('Content-Type', 'application/json'); res.end('{"ok":true}'); active -= 1; }, 2);
  }, async (url) => {
    const config = comparisonConfiguration({ ...base, COMPARE_OLD_URL: url, COMPARE_NEW_URL: url });
    const result = await compareRuntime(config);
    assert.equal(result.verdict, 'equivalent_read_samples');
    assert.equal(result.scenarios[0].old.completed, 6);
    assert.equal(result.scenarios[0].old.response_bytes, 66);
    assert.equal(result.scenarios[0].response_bytes_delta, 0);
    assert.ok(result.scenarios[0].old.latency_ms.p99 > 0);
    assert.ok(maximum <= config.concurrency);
    assert.equal('throughput_rps' in result.scenarios[0].old, false);
    assert.equal((await compareRuntime({ ...config, evidence: undefined })).verdict, 'inconclusive');
  });
});

test('password auth and canonical session probe use memory cookies, isolate public reads and revoke both sessions', async () => {
  let logouts = 0;
  let reads = 0;
  await fixture((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/v1/auth/password/verify') {
      let raw = ''; req.on('data', (chunk) => { raw += chunk; });
      req.on('end', () => {
        assert.deepEqual(JSON.parse(raw), { identity_type: 'email', identity: 'audit@example.test', password: secret, client_type: 'web' });
        res.setHeader('Set-Cookie', `platform_session=${token}; HttpOnly; Path=/`);
        res.end('{"authenticated":true}');
      }); return;
    }
    if (req.url === '/api/v1/auth/logout') {
      assert.equal(req.headers.cookie, `platform_session=${token}`); logouts += 1;
      res.statusCode = 204; res.end(); return;
    }
    if (req.url === '/public') assert.equal(req.headers.cookie, undefined);
    else assert.equal(req.headers.cookie, `platform_session=${token}`);
    reads += 1; res.end('{"authenticated":true}');
  }, async (url) => {
    const result = await compareRuntime(comparisonConfiguration({ ...base, COMPARE_OLD_URL: url, COMPARE_NEW_URL: url,
      COMPARE_SCENARIOS: '[{"path":"/public","authenticated":false},{"path":"/private","authenticated":true}]',
      COMPARE_IDENTITY: 'audit@example.test', COMPARE_PASSWORD: secret }));
    assert.equal(result.verdict, 'equivalent_read_samples');
    assert.equal(logouts, 2); assert.equal(reads, 26);
    assert.ok(!JSON.stringify(result).includes(token));
    assert.ok(!JSON.stringify(result).includes(secret));
    assert.ok(!JSON.stringify(result).includes('audit@example.test'));
  });
});

test('auth response/probe failure refuses measurements and still cleans issued sessions', async () => {
  for (const mode of ['malformed', 'denied', 'bad-cookie', 'probe', 'cleanup']) {
    let measured = 0;
    let logouts = 0;
    await fixture((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/api/v1/auth/password/verify') {
        res.setHeader('Set-Cookie', `platform_session=${mode === 'bad-cookie' ? 'bad' : token}; Path=/`);
        res.statusCode = mode === 'denied' ? 401 : 200;
        res.end(mode === 'malformed' ? 'invalid' : '{"authenticated":true}');
      } else if (req.url === '/api/v1/auth/session') res.end(JSON.stringify({ authenticated: mode !== 'probe' }));
      else if (req.url === '/api/v1/auth/logout') { logouts += 1; res.statusCode = mode === 'cleanup' ? 503 : 204; res.end(); }
      else { measured += 1; res.end('{}'); }
    }, async (url) => {
      const result = await compareRuntime(comparisonConfiguration({ ...base, COMPARE_OLD_URL: url, COMPARE_NEW_URL: url,
        COMPARE_SCENARIOS: '[{"path":"/private","authenticated":true}]', COMPARE_IDENTITY: 'audit@example.test', COMPARE_PASSWORD: secret }));
      assert.equal(result.verdict, 'inconclusive');
      if (mode !== 'cleanup') assert.equal(measured, 0);
      assert.equal(logouts, mode === 'bad-cookie' ? 0 : 2);
    });
  }
});

test('changed responses, HTTP errors, malformed JSON, oversize, partial close and timeout remain inconclusive', async () => {
  for (const mode of ['different', 'http', 'json', 'large', 'partial', 'timeout']) {
    await fixture((req, res) => {
      if (mode === 'timeout') return;
      if (mode === 'partial') { res.writeHead(200, { 'Content-Length': '100' }); res.write('short'); res.destroy(); return; }
      res.setHeader('Content-Type', 'application/json');
      res.statusCode = mode === 'http' ? 503 : 200;
      res.end(mode === 'json' ? 'bad json' : mode === 'large' ? 'x'.repeat(200) : mode === 'different' ? JSON.stringify(req.headers.host) : '{}');
    }, async (url) => {
      const result = await compareRuntime(comparisonConfiguration({ ...base, COMPARE_OLD_URL: url, COMPARE_NEW_URL: url,
        COMPARE_OLD_HOST: 'old.localhost', COMPARE_NEW_HOST: 'new.localhost', COMPARE_TIMEOUT_MS: '20', COMPARE_RESPONSE_LIMIT_BYTES: '64' }));
      assert.equal(result.verdict, 'inconclusive');
      if (mode === 'different') assert.equal(result.scenarios[0].response_equivalent, false);
      else assert.ok(result.scenarios[0].old.errors > 0);
    });
  }
});

test('offline and total deadline settle every bounded sample without raw errors', async () => {
  await fixture((_req, _res) => {}, async (url) => {
    const config = comparisonConfiguration({ ...base, COMPARE_OLD_URL: url, COMPARE_NEW_URL: url, COMPARE_TIMEOUT_MS: '200', COMPARE_DEADLINE_MS: '100', COMPARE_REQUESTS: '8' });
    const result = await compareRuntime(config);
    assert.equal(result.scenarios[0].old.completed, 16);
    assert.equal(result.scenarios[0].new.completed, 16);
    assert.ok(result.reasons.includes('read_errors'));
  });
  const offline = await compareRuntime(comparisonConfiguration({ ...base, COMPARE_OLD_URL: 'http://127.0.0.1:1', COMPARE_NEW_URL: 'http://127.0.0.1:1' }));
  assert.equal(offline.verdict, 'inconclusive');
  assert.deepEqual(offline.scenarios[0].old.statuses, { connection_error: 6 });
});
