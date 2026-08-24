import { Agent, request as httpRequest } from 'node:http';
import { pathToFileURL } from 'node:url';

const DEFAULT_REQUESTS = 200;
const DEFAULT_CONCURRENCY = 8;
const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_RESPONSE_LIMIT_BYTES = 2 * 1024 * 1024;

export function loadConfiguration(environment = process.env) {
  const target = new URL(environment.LOAD_URL ?? 'http://127.0.0.1:3000/api/v1/posts?limit=50&offset=0');
  if (target.protocol !== 'http:' || !['127.0.0.1', 'localhost', '::1'].includes(target.hostname)) {
    throw new Error('LOAD_URL must use HTTP and a loopback host. This tool does not load-test remote systems.');
  }
  const host = environment.LOAD_HOST ?? target.host;
  if (!/^[A-Za-z0-9.:[\]-]+$/u.test(host)) throw new Error('LOAD_HOST must be a valid HTTP authority.');

  return {
    target,
    host,
    requests: boundedInteger(environment.LOAD_REQUESTS, DEFAULT_REQUESTS, 1, 10_000, 'LOAD_REQUESTS'),
    concurrency: boundedInteger(environment.LOAD_CONCURRENCY, DEFAULT_CONCURRENCY, 1, 64, 'LOAD_CONCURRENCY'),
    timeoutMs: boundedInteger(environment.LOAD_TIMEOUT_MS, DEFAULT_TIMEOUT_MS, 100, 30_000, 'LOAD_TIMEOUT_MS'),
    responseLimitBytes: boundedInteger(
      environment.LOAD_RESPONSE_LIMIT_BYTES,
      DEFAULT_RESPONSE_LIMIT_BYTES,
      1_024,
      8 * 1024 * 1024,
      'LOAD_RESPONSE_LIMIT_BYTES',
    ),
  };
}

export function summarizeLoad(latencies, statuses, durationMs) {
  if (latencies.length === 0) throw new Error('At least one latency sample is required.');
  const ordered = [...latencies].sort((left, right) => left - right);
  const percentile = (fraction) => ordered[Math.min(ordered.length - 1, Math.ceil(ordered.length * fraction) - 1)] ?? 0;
  const completed = [...statuses.values()].reduce((total, count) => total + count, 0);
  return {
    completed,
    duration_ms: rounded(durationMs),
    throughput_rps: rounded(completed / (durationMs / 1_000)),
    latency_ms: {
      p50: rounded(percentile(0.5)),
      p95: rounded(percentile(0.95)),
      p99: rounded(percentile(0.99)),
      max: rounded(ordered.at(-1) ?? 0),
    },
    statuses: Object.fromEntries([...statuses.entries()].sort(([left], [right]) => left.localeCompare(right))),
  };
}

export async function runLoad(configuration) {
  const agent = new Agent({
    keepAlive: true,
    maxSockets: configuration.concurrency,
    maxFreeSockets: configuration.concurrency,
    scheduling: 'lifo',
  });
  const latencies = [];
  const statuses = new Map();
  let nextRequest = 0;
  const started = performance.now();

  try {
    await Promise.all(Array.from({ length: configuration.concurrency }, async () => {
      while (true) {
        const requestNumber = nextRequest;
        nextRequest += 1;
        if (requestNumber >= configuration.requests) return;
        const requestStarted = performance.now();
        const status = await oneRequest(configuration, agent).catch(() => 'error');
        latencies.push(performance.now() - requestStarted);
        statuses.set(String(status), (statuses.get(String(status)) ?? 0) + 1);
      }
    }));
  } finally {
    agent.destroy();
  }

  return summarizeLoad(latencies, statuses, performance.now() - started);
}

async function oneRequest(configuration, agent) {
  return new Promise((resolve, reject) => {
    const request = httpRequest(configuration.target, {
      agent,
      headers: {
        Host: configuration.host,
        'X-AlumniCommons-Site-Path': '/',
      },
      signal: AbortSignal.timeout(configuration.timeoutMs),
    }, (response) => {
      let responseBytes = 0;
      response.on('data', (chunk) => {
        responseBytes += chunk.length;
        if (responseBytes > configuration.responseLimitBytes) {
          response.destroy(new Error('Response exceeded LOAD_RESPONSE_LIMIT_BYTES.'));
        }
      });
      response.once('error', reject);
      response.once('end', () => resolve(response.statusCode ?? 0));
    });
    request.once('error', reject);
    request.end();
  });
}

function boundedInteger(raw, fallback, minimum, maximum, name) {
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${name} must be an integer between ${minimum} and ${maximum}.`);
  }
  return value;
}

function rounded(value) {
  return Number(value.toFixed(1));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const configuration = loadConfiguration();
  const result = await runLoad(configuration);
  console.log(JSON.stringify({
    target: configuration.target.toString(),
    host: configuration.host,
    requests: configuration.requests,
    concurrency: configuration.concurrency,
    ...result,
  }));
  if ((result.statuses.error ?? 0) > 0 || Object.keys(result.statuses).some((status) => !status.startsWith('2'))) {
    process.exitCode = 1;
  }
}
