import { pathToFileURL } from 'node:url';
import { loadConfiguration, runLoad } from './load-runtime.mjs';

const DEFAULT_SCENARIOS = Object.freeze([
  Object.freeze({ name: 'health', path: '/health', maxP95Ms: 250 }),
  Object.freeze({ name: 'ready', path: '/ready', maxP95Ms: 750 }),
  Object.freeze({ name: 'api-info', path: '/api/v1/info', maxP95Ms: 750 }),
  Object.freeze({ name: 'public-posts', path: '/api/v1/posts?limit=50&offset=0', maxP95Ms: 750 }),
]);

export function performanceGateConfiguration(environment = process.env) {
  const base = new URL(environment.PERF_BASE_URL ?? 'http://127.0.0.1:3000');
  if (base.protocol !== 'http:' || !['127.0.0.1', 'localhost', '::1'].includes(base.hostname)) {
    throw new Error('PERF_BASE_URL must use HTTP and a loopback host.');
  }
  const requests = boundedInteger(environment.PERF_REQUESTS, 100, 1, 10_000, 'PERF_REQUESTS');
  const concurrency = boundedInteger(environment.PERF_CONCURRENCY, 8, 1, 64, 'PERF_CONCURRENCY');
  const timeoutMs = boundedInteger(environment.PERF_TIMEOUT_MS, 5_000, 100, 30_000, 'PERF_TIMEOUT_MS');
  const scenarios = DEFAULT_SCENARIOS.map((scenario) => Object.freeze({
    ...scenario,
    url: new URL(scenario.path, base).toString(),
    requests,
    concurrency,
    timeoutMs,
  }));
  return Object.freeze({ base, requests, concurrency, timeoutMs, scenarios: Object.freeze(scenarios) });
}

export async function runPerformanceGate(configuration, runner = runLoad) {
  const results = [];
  const failures = [];
  for (const scenario of configuration.scenarios) {
    const result = await runner(loadConfiguration({
      LOAD_URL: scenario.url,
      LOAD_REQUESTS: String(scenario.requests),
      LOAD_CONCURRENCY: String(scenario.concurrency),
      LOAD_TIMEOUT_MS: String(scenario.timeoutMs),
    }));
    const unexpected = Object.entries(result.statuses).filter(([status]) => status === 'error' || !status.startsWith('2'));
    if (unexpected.length > 0) failures.push(`${scenario.name}: unexpected statuses ${JSON.stringify(Object.fromEntries(unexpected))}`);
    if (result.latency_ms.p95 > scenario.maxP95Ms) failures.push(`${scenario.name}: p95 ${result.latency_ms.p95}ms exceeds ${scenario.maxP95Ms}ms`);
    results.push(Object.freeze({ name: scenario.name, ...result }));
  }
  return Object.freeze({ passed: failures.length === 0, failures: Object.freeze(failures), results: Object.freeze(results) });
}

function boundedInteger(raw, fallback, minimum, maximum, name) {
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw new Error(`${name} must be an integer between ${minimum} and ${maximum}.`);
  return value;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const configuration = performanceGateConfiguration();
  const result = await runPerformanceGate(configuration);
  console.log(JSON.stringify(result));
  if (!result.passed) process.exitCode = 1;
}
