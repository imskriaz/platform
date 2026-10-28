import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test, { before } from 'node:test';
import { createServer } from 'vite';
import middie from '@fastify/middie';
import { createApplication } from './application.ts';
import { developmentHostAdmission, developmentMiddleware, developmentUpgrades } from './development-hosts.ts';

let app: Awaited<ReturnType<typeof createApplication>>;
before(async () => {
  app = await createApplication({ dispatch: async () => Response.json({}), ready: async () => true,
    render: async () => ({ html: '<p>Site</p>', status: 200, headers: new Headers() }), diagnosticSink: () => true });
}, { timeout: 60_000 });

test('real Vite HTTP and HMR use dynamic admission through one listener and retain websocket tokens', { timeout: 30_000 }, async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'platform-host-admission-'));
  const hosts = new Set<string>();
  let offline = false;
  const allowHost = developmentHostAdmission(4, async (host) => { if (offline) throw new Error('private dependency error'); return hosts.has(host); });
  const upgrades = developmentUpgrades(allowHost, 4, 1000);
  let vite: Awaited<ReturnType<typeof createServer>> | undefined;
  try {
    await writeFile(path.join(directory, 'sample.css'), 'body { color: red }');
    app.server.on('upgrade', upgrades.handle);
    vite = await createServer({ configFile: false, root: directory, cacheDir: path.join(directory, 'cache'),
      appType: 'custom', logLevel: 'silent', optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, allowedHosts: true, watch: null, ws: { server: upgrades.server } } });
    t.diagnostic('Vite middleware and HMR initialized.');
    await app.register(middie);
    app.use(developmentMiddleware(vite.middlewares, allowHost, 1000));
    await app.listen({ host: '127.0.0.1', port: 0 });
    t.diagnostic('Single fixture listener opened.');
    const address = app.server.address();
    assert.ok(address && typeof address !== 'string');
    const get = (host: string, url: string) => new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: address.port, path: url, headers: { host }, timeout: 5000 }, (response) => {
        let body = '';
        response.setEncoding('utf8'); response.on('data', (chunk) => { body += chunk; });
        response.on('end', () => resolve({ status: response.statusCode!, body }));
        response.on('error', reject);
      });
      req.on('timeout', () => req.destroy(new Error('HTTP deadline.'))); req.on('error', reject); req.end();
    });
    const upgrade = (host: string, token: string) => new Promise<number>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: address.port, path: `/?token=${token}`, headers: {
        host, origin: `https://${host}`, connection: 'Upgrade', upgrade: 'websocket',
        'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', 'sec-websocket-protocol': 'vite-hmr',
      }, timeout: 5000 });
      req.on('upgrade', (response, socket) => { socket.destroy(); resolve(response.statusCode!); });
      req.on('response', (response) => { response.resume(); resolve(response.statusCode!); });
      req.on('error', (error: NodeJS.ErrnoException) => error.code === 'ECONNRESET' ? resolve(0) : reject(error));
      req.on('timeout', () => req.destroy(new Error('Websocket deadline.'))); req.end();
    });
    const host = 'dynamic.example.test';
    assert.equal((await get(host, '/@vite/client')).status, 403);
    hosts.add(host);
    assert.equal((await get(host, '/@vite/client')).status, 200);
    assert.match((await get(host, '/sample.css')).body, /color: red/u);
    assert.equal(await upgrade(host, vite.config.webSocketToken), 101);
    t.diagnostic('Registered host serves assets and upgrades HMR.');
    assert.notEqual(await upgrade(host, 'wrong-token'), 101);
    hosts.delete(host);
    assert.equal((await get(host, '/sample.css')).status, 403);
    assert.notEqual(await upgrade(host, vite.config.webSocketToken), 101);
    hosts.add(host); offline = true;
    const unavailable = await get(host, '/@vite/client');
    assert.equal(unavailable.status, 503); assert.doesNotMatch(unavailable.body, /private/u);
    offline = false;
    assert.equal((await get(host, '/@vite/client')).status, 200);
    assert.equal(upgrades.server.listening, false);
    assert.equal(vite.httpServer, null);
    t.diagnostic('Revocation, token denial and offline/reconnect checks passed.');
  } finally {
    upgrades.close();
    await vite?.close();
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
