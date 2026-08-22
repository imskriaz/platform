import { request as httpRequest } from 'node:http';

const scheme = process.env.SMOKE_SCHEME ?? 'http';
const latencyBudget = Number(process.env.SMOKE_P95_BUDGET_MS ?? 750);
if (!Number.isFinite(latencyBudget) || latencyBudget < 1) throw new Error('SMOKE_P95_BUDGET_MS must be a positive number.');
const sites = [
  ['localhost:3000', 'AlumniCommons Platform', 'http', 'https://new.alumnicommons.com', 'public'],
  ['alumnicommons.localhost:3000', 'AlumniCommons Platform', 'http', 'https://new.alumnicommons.com', 'public'],
  ['my.ateb.localhost:3000', 'ATEB Member Area', 'http', 'https://myn.atebd.com', 'private'],
  ['www.ateb.localhost:3000', 'ATEB Public Site', 'http', 'https://new.atebd.com', 'public'],
  ['my.tecnaa.localhost:3000', 'TECNAA Member Area', 'http', 'https://myn.tecnaa.org', 'private'],
  ['www.tecnaa.localhost:3000', 'TECNAA Public Site', 'http', 'https://new.tecnaa.org', 'public'],
  ['new.alumnicommons.com', 'AlumniCommons Platform', 'https', 'https://new.alumnicommons.com', 'public'],
  ['myn.atebd.com', 'ATEB Member Area', 'https', 'https://myn.atebd.com', 'private'],
  ['new.atebd.com', 'ATEB Public Site', 'https', 'https://new.atebd.com', 'public'],
  ['myn.tecnaa.org', 'TECNAA Member Area', 'https', 'https://myn.tecnaa.org', 'private'],
  ['new.tecnaa.org', 'TECNAA Public Site', 'https', 'https://new.tecnaa.org', 'public'],
];

async function request(path, host, forwardedScheme = scheme) {
  const started = performance.now();
  const response = await new Promise((resolve, reject) => {
    const upstream = httpRequest({ hostname: '127.0.0.1', port: 3000, path, headers: { Host: host, 'X-AlumniCommons-Site-Path': '/', 'X-Forwarded-Proto': forwardedScheme }, signal: AbortSignal.timeout(5_000) }, (incoming) => {
      const chunks = [];
      let size = 0;
      incoming.on('data', (chunk) => {
        size += chunk.length;
        if (size > 2 * 1024 * 1024) incoming.destroy(new Error('Smoke response exceeded 2 MiB.'));
        else chunks.push(chunk);
      });
      incoming.once('error', reject);
      incoming.once('end', () => resolve({ status: incoming.statusCode ?? 503, headers: incoming.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    upstream.once('error', reject);
    upstream.end();
  });
  const body = JSON.parse(response.text);
  if (response.status < 200 || response.status >= 300) throw new Error(`${host}${path} returned ${response.status}.`);
  if (!/^[0-9a-f-]{36}$/u.test(String(response.headers['x-request-id'] ?? '')) && path.startsWith('/api/')) throw new Error(`${host}${path} did not return a request identifier.`);
  return { body, duration: performance.now() - started };
}

const ready = await fetch(`${scheme}://localhost:3000/ready`, { signal: AbortSignal.timeout(5_000) });
if (!ready.ok || (await ready.json()).status !== 'ready') throw new Error('The Node monolith is not ready.');

for (const [host, expectedName, forwardedScheme, expectedURL, expectedAccess] of sites) {
  const { body } = await request('/api/v1/info', host, forwardedScheme);
  if (body.site_name !== expectedName) throw new Error(`${host} resolved to an unexpected Site.`);
  if (body.url !== expectedURL) throw new Error(`${host} did not expose its canonical Site URL.`);
  if (body.access_mode !== expectedAccess) throw new Error(`${host} exposed an unexpected Site access mode.`);
}

for (const path of ['/api/v1/posts?limit=50&offset=0', '/api/v1/languages', '/api/v1/fields?limit=100&offset=0']) {
  await request(path, 'localhost:3000');
}

const durations = [];
for (let batch = 0; batch < 10; batch += 1) {
  const results = await Promise.all(Array.from({ length: 8 }, () => request('/api/v1/posts?limit=50&offset=0', 'localhost:3000')));
  durations.push(...results.map((result) => result.duration));
}
durations.sort((left, right) => left - right);
const percentile = (value) => durations[Math.min(durations.length - 1, Math.floor(durations.length * value))] ?? 0;
const p95 = percentile(0.95);
if (p95 > latencyBudget) throw new Error(`Public post latency p95 ${p95.toFixed(1)} ms exceeds the ${latencyBudget} ms smoke budget.`);
console.log(`Runtime smoke passed across ${sites.length} Site authorities; public posts n=${durations.length}, p50=${percentile(0.5).toFixed(1)} ms, p95=${p95.toFixed(1)} ms, max=${durations.at(-1)?.toFixed(1)} ms.`);
