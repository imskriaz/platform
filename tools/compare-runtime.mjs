import { Agent, request } from 'node:http';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { summarizeLoad } from './load-runtime.mjs';

// Only GET scenarios are measured. Authentication and logout are fixed Core operations.
export function comparisonConfiguration(env = process.env) {
  const targets = ['OLD', 'NEW'].map((key) => {
    let url;
    try { url = new URL(env[`COMPARE_${key}_URL`]); } catch { throw new Error(`COMPARE_${key}_URL must be a loopback HTTP origin.`); }
    if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error(`COMPARE_${key}_URL must be a loopback HTTP origin.`);
    }
    const host = env[`COMPARE_${key}_HOST`] ?? url.host;
    if (!/^[A-Za-z0-9.[\]:-]{1,255}$/u.test(host)) throw new Error(`COMPARE_${key}_HOST is invalid.`);
    try { if (new URL(`http://${host}`).host !== host) throw new Error(); }
    catch { throw new Error(`COMPARE_${key}_HOST is invalid.`); }
    const revision = env[`COMPARE_${key}_REVISION`];
    if (typeof revision !== 'string' || !/^[A-Za-z0-9._-]{1,100}$/u.test(revision)) throw new Error(`COMPARE_${key}_REVISION is required.`);
    return { url, host, revision };
  });
  let scenarios;
  if (typeof env.COMPARE_SCENARIOS === 'string' && env.COMPARE_SCENARIOS.length > 16384) throw new Error('COMPARE_SCENARIOS exceeds the configuration limit.');
  try { scenarios = JSON.parse(env.COMPARE_SCENARIOS ?? '[{"path":"/api/v1/info","authenticated":false}]'); }
  catch { throw new Error('COMPARE_SCENARIOS must be a bounded read scenario array.'); }
  if (!Array.isArray(scenarios) || scenarios.length < 1 || scenarios.length > 12
    || scenarios.some((item) => !item || typeof item !== 'object' || Array.isArray(item)
      || Object.keys(item).some((key) => !['path', 'authenticated'].includes(key))
      || typeof item.authenticated !== 'boolean' || typeof item.path !== 'string'
      || item.path.length > 1024 || !/^\/(?!\/)[^\\\s#]*$/u.test(item.path)
      || /%(?:00|0a|0d|5c)/iu.test(item.path)
      || new URL(item.path, 'http://localhost').pathname !== item.path.split('?')[0]
      || item.path.startsWith('/api/v1/auth/') && item.path !== '/api/v1/auth/session')) {
    throw new Error('COMPARE_SCENARIOS must contain local GET paths and explicit authentication flags.');
  }
  // Keep credentials exclusively in memory. Neither target URLs nor raw bodies are reported.
  const auth = scenarios.some((item) => item.authenticated) ? {
    identity_type: env.COMPARE_IDENTITY_TYPE ?? 'email', identity: env.COMPARE_IDENTITY,
    password: env.COMPARE_PASSWORD, client_type: 'web',
  } : undefined;
  if (auth && (!['email', 'phone'].includes(auth.identity_type)
    || typeof auth.identity !== 'string' || auth.identity.length < 1 || auth.identity.length > 320
    || typeof auth.password !== 'string' || auth.password.length < 1 || auth.password.length > 1024
    || /[\u0000-\u001f\u007f]/u.test(auth.identity + auth.password))) throw new Error('Comparison authentication configuration is invalid.');
  const evidence = env.COMPARE_EQUIVALENCE_SHA256;
  if (evidence !== undefined && !/^[a-f0-9]{64}$/u.test(evidence)) throw new Error('COMPARE_EQUIVALENCE_SHA256 must identify an externally reviewed equivalence record.');
  return { targets, scenarios, auth, evidence,
    requests: integer(env.COMPARE_REQUESTS, 40, 1, 1000, 'COMPARE_REQUESTS'),
    rounds: integer(env.COMPARE_ROUNDS, 3, 1, 5, 'COMPARE_ROUNDS'),
    concurrency: integer(env.COMPARE_CONCURRENCY, 4, 1, 16, 'COMPARE_CONCURRENCY'),
    timeoutMs: integer(env.COMPARE_TIMEOUT_MS, 5000, 10, 30000, 'COMPARE_TIMEOUT_MS'),
    deadlineMs: integer(env.COMPARE_DEADLINE_MS, 60000, 100, 300000, 'COMPARE_DEADLINE_MS'),
    responseLimitBytes: integer(env.COMPARE_RESPONSE_LIMIT_BYTES, 2097152, 64, 8388608, 'COMPARE_RESPONSE_LIMIT_BYTES'),
  };
}

function integer(raw, fallback, minimum, maximum, label) {
  if (raw === undefined) return fallback;
  if (!/^\d+$/u.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) < minimum || Number(raw) > maximum) {
    throw new Error(`${label} must be an integer between ${minimum} and ${maximum}.`);
  }
  return Number(raw);
}

async function exchange(configuration, target, agent, path, cookie, signal, body) {
  const started = performance.now();
  return new Promise((resolve) => {
    let settled = false;
    let responseCookies;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve({ latency: performance.now() - started, bytes: 0, cookies: responseCookies, ...value });
    };
    const req = request(new URL(path, target.url), {
      agent, method: body === undefined ? 'GET' : 'POST',
      signal: AbortSignal.any([signal, AbortSignal.timeout(configuration.timeoutMs)]),
      headers: { Host: target.host, Origin: `http://${target.host}`, 'X-Platform-Site-Path': '/',
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }),
      },
    }, (response) => {
      responseCookies = response.headers['set-cookie'];
      let bytes = 0;
      const chunks = [];
      response.on('data', (chunk) => {
        bytes += chunk.length;
        if (bytes > configuration.responseLimitBytes) {
          finish({ error: 'response_limit', bytes });
          response.destroy(); req.destroy();
        } else chunks.push(chunk);
      });
      response.once('error', () => finish({ error: 'response_error', bytes }));
      response.once('aborted', () => finish({ error: 'response_error', bytes }));
      response.once('end', () => {
        const data = Buffer.concat(chunks);
        if (response.statusCode !== 204 && /\bapplication\/(?:[\w.-]+\+)?json\b/iu.test(response.headers['content-type'] ?? '')) {
          try { JSON.parse(data.toString('utf8')); } catch { finish({ error: 'malformed_response', bytes }); return; }
        }
        finish({ status: response.statusCode, bytes, data, cookies: response.headers['set-cookie'],
          signature: createHash('sha256').update(`${response.statusCode}\n${response.headers['content-type'] ?? ''}\n`).update(data).digest('hex') });
      });
    });
    req.once('error', (error) => finish({ error: error.code === 'ABORT_ERR' ? 'timeout' : 'connection_error' }));
    req.end(body);
  });
}

async function authenticate(configuration, target, agent, signal) {
  const result = await exchange(configuration, target, agent, '/api/v1/auth/password/verify', undefined, signal, JSON.stringify(configuration.auth));
  const cookies = (result.cookies ?? []).filter((item) => item.startsWith('platform_session='));
  const candidate = cookies.length === 1 ? cookies[0].split(';')[0] : undefined;
  const cookie = candidate && /^platform_session=[A-Za-z0-9._~-]{16,4096}$/u.test(candidate) ? candidate : undefined;
  let session;
  try { session = JSON.parse(result.data?.toString('utf8') ?? ''); } catch { /* Fixed diagnostic only. */ }
  if (result.error || result.status !== 200 || !cookie
    || !session || session.authenticated !== true) return { cookie, error: 'authentication_failed' };
  const probe = await exchange(configuration, target, agent, '/api/v1/auth/session', cookie, signal);
  try {
    if (probe.error || probe.status !== 200 || JSON.parse(probe.data?.toString('utf8') ?? '').authenticated !== true) throw new Error();
  } catch { return { cookie, error: 'authentication_failed' }; }
  return { cookie };
}

export async function compareRuntime(configuration) {
  const signal = AbortSignal.timeout(configuration.deadlineMs);
  const agents = configuration.targets.map(() => new Agent({ keepAlive: true, maxSockets: configuration.concurrency, maxFreeSockets: configuration.concurrency }));
  const cookies = [];
  const reasons = new Set(configuration.evidence ? [] : ['equivalence_record_missing']);
  const samples = configuration.scenarios.map(() => [[], []]);
  const cleanupErrors = [];
  try {
    if (configuration.auth) {
      for (const [index, target] of configuration.targets.entries()) {
        const auth = await authenticate(configuration, target, agents[index], signal);
        cookies[index] = auth.cookie;
        if (auth.error) reasons.add(auth.error);
      }
    }
    if (!reasons.has('authentication_failed')) {
      for (let round = 0; round < configuration.rounds; round += 1) {
        for (const [scenarioIndex, scenario] of configuration.scenarios.entries()) {
          // Alternate which implementation runs first to expose ordering/warmup bias.
          for (const targetIndex of round % 2 === 0 ? [0, 1] : [1, 0]) {
            let next = 0;
            await Promise.all(Array.from({ length: Math.min(configuration.concurrency, configuration.requests) }, async () => {
              while (next++ < configuration.requests) {
                const result = signal.aborted ? { error: 'deadline', latency: 0, bytes: 0 }
                  : await exchange(configuration, configuration.targets[targetIndex], agents[targetIndex], scenario.path,
                    scenario.authenticated ? cookies[targetIndex] : undefined, signal);
                // Retain only fixed-size measurement metadata, never bodies or session headers.
                samples[scenarioIndex][targetIndex].push({ latency: result.latency, bytes: result.bytes,
                  status: result.status, error: result.error, signature: result.signature });
              }
            }));
          }
        }
      }
    }
  } finally {
    for (const [index, cookie] of cookies.entries()) {
      if (!cookie) continue;
      const result = await exchange(configuration, configuration.targets[index], agents[index], '/api/v1/auth/logout', cookie,
        AbortSignal.timeout(configuration.timeoutMs), '{}');
      if (result.error || result.status !== 204) cleanupErrors.push('session_cleanup_failed');
    }
    agents.forEach((agent) => agent.destroy());
  }
  const scenarios = samples.map((sides, index) => {
    const summaries = sides.map((results) => {
      const statuses = new Map();
      let bytes = 0;
      let errors = 0;
      for (const result of results) {
        const status = result.error ?? String(result.status);
        statuses.set(status, (statuses.get(status) ?? 0) + 1);
        bytes += result.bytes;
        if (result.error || result.status < 200 || result.status >= 300) errors += 1;
      }
      return { ...(results.length ? summarizeLoad(results.map((result) => result.latency), statuses,
        Math.max(0.001, results.reduce((sum, result) => sum + result.latency, 0))) : { completed: 0, statuses: {} }),
      errors, response_bytes: bytes };
    });
    // Sum-of-worker latency is not wall time; omit misleading throughput/duration estimates.
    summaries.forEach((summary) => { delete summary.throughput_rps; delete summary.duration_ms; });
    const signatures = sides.map((results) => new Set(results.map((result) => result.signature).filter(Boolean)));
    const equivalent = sides.every((results) => results.length === configuration.requests * configuration.rounds)
      && signatures.every((set) => set.size === 1) && [...signatures[0]][0] === [...signatures[1]][0];
    if (!equivalent) reasons.add('response_equivalence_missing');
    if (summaries.some((summary) => summary.errors)) reasons.add('read_errors');
    const delta = Object.fromEntries(['p50', 'p95', 'p99'].map((key) => [key,
      summaries[0].latency_ms?.[key] > 0 ? Number(((summaries[1].latency_ms[key] / summaries[0].latency_ms[key] - 1) * 100).toFixed(2)) : null]));
    return { scenario: index + 1, authenticated: configuration.scenarios[index].authenticated, response_equivalent: equivalent,
      old: summaries[0], new: summaries[1], latency_delta_percent: delta,
      response_bytes_delta: summaries[1].response_bytes - summaries[0].response_bytes };
  });
  cleanupErrors.forEach((error) => reasons.add(error));
  return { verdict: reasons.size ? 'inconclusive' : 'equivalent_read_samples', reasons: [...reasons].sort(),
    scope: 'Bounded identical HTTP reads only; no whole-product performance or reliability parity claim.',
    revisions: configuration.targets.map((target) => target.revision), requests_per_round: configuration.requests,
    rounds: configuration.rounds, concurrency: configuration.concurrency, scenarios };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const result = await compareRuntime(comparisonConfiguration());
    console.log(JSON.stringify(result));
    if (result.verdict === 'inconclusive') process.exitCode = 1;
  } catch {
    console.error('Comparison configuration or execution failed; no comparison accepted.');
    process.exitCode = 1;
  }
}
