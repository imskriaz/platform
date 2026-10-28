import assert from 'node:assert/strict';
import test from 'node:test';
import { developmentHostAdmission, developmentMiddleware, developmentUpgrades } from './development-hosts.ts';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import middie from '@fastify/middie';
import { createApplication } from './application.ts';

test('development rechecks registered hosts, removals and outage recovery without restart or hostname exceptions', async () => {
  const hosts = new Set(['tenant.example.test']);
  let offline = false;
  const read: string[] = [];
  const admit = developmentHostAdmission(2, async (host) => { read.push(host); if (offline) throw new Error('private failure'); return hosts.has(host); });
  assert.equal(await admit('TENANT.example.test:443'), true);
  hosts.delete('tenant.example.test');
  assert.equal(await admit('tenant.example.test'), false);
  hosts.add('added.example.test');
  assert.equal(await admit('added.example.test:3000'), true);
  assert.equal(await admit('unregistered.example.test'), false);
  offline = true;
  await assert.rejects(admit('added.example.test'));
  offline = false;
  assert.equal(await admit('added.example.test'), true);
  const calls = read.length;
  for (const host of ['localhost', 'test.localhost:3000', '127.0.0.1:80', '[::1]:3000']) assert.equal(await admit(host), true);
  for (const host of [undefined, '', 'test/evil', 'user@test', 'test?x=1', 'test#x', 'test\\evil', 'test%00', 'test:65536', 'test:', '127.1', 'test\n', 'test'.repeat(100)]) assert.equal(await admit(host), false);
  assert.equal(read.length, calls);
});

test('pending host reads coalesce, reject excess work, retain physical capacity and release after failure', async () => {
  let settle!: (allowed: boolean) => void;
  let calls = 0;
  const admit = developmentHostAdmission(1, () => { calls++; return new Promise<boolean>((resolve) => { settle = resolve; }); });
  const first = admit('tenant.example.test');
  assert.equal(admit('TENANT.example.test:3000'), first);
  await assert.rejects(admit('other.example.test'), /capacity/u);
  await Promise.resolve();
  assert.equal(calls, 1);
  settle(true);
  assert.equal(await first, true);
  const retry = admit('other.example.test');
  await Promise.resolve();
  settle(false);
  assert.equal(await retry, false);
  let failure = true;
  const recovering = developmentHostAdmission(1, () => { if (failure) throw new Error('offline'); return Promise.resolve(true); });
  await assert.rejects(recovering('tenant.example.test'));
  failure = false;
  assert.equal(await recovering('tenant.example.test'), true);
  for (const value of [0, -1, 4097, NaN, 1.5]) assert.throws(() => developmentHostAdmission(value));
});

test('documents and assets follow current DB host admission while API and health retain Fastify ownership', async (t) => {
  let allowed = false;
  let offline = false;
  const app = await createApplication({ ready: async () => true,
    dispatch: async () => Response.json({ ok: true }), render: async () => { throw new Error('Must reach Vite.'); }, diagnosticSink: () => true });
  t.after(() => app.close());
  await app.register(middie);
  const admit = developmentHostAdmission(2, async () => { if (offline) throw new Error('secret'); return allowed; });
  app.use(developmentMiddleware((_request, response) => { response.end('Vite'); }, admit, 1000));
  for (const route of ['/api/v1/info', '/ready', '/health']) assert.equal((await app.inject({ url: route, headers: { host: 'tenant.example.test' } })).statusCode, 200);
  for (const route of ['/login', '/src/app.css', '/api/v10/info']) {
    const response = await app.inject({ url: route, headers: { host: 'tenant.example.test' } });
    assert.equal(response.statusCode, 403);
    assert.equal(response.headers['cache-control'], 'no-store');
  }
  allowed = true;
  assert.equal((await app.inject({ url: '/login', headers: { host: 'tenant.example.test' } })).body, 'Vite');
  offline = true;
  const response = await app.inject({ url: '/login', headers: { host: 'tenant.example.test' } });
  assert.equal(response.statusCode, 503);
  assert.doesNotMatch(response.body, /secret/u);
  offline = false;
  assert.equal((await app.inject({ url: '/login', headers: { host: 'tenant.example.test' } })).statusCode, 200);
});

test('expired or disconnected requests cannot invoke Vite late and retain DB admission until settlement', async (t) => {
  let settle!: (allowed: boolean) => void;
  const admit = developmentHostAdmission(1, () => new Promise<boolean>((resolve) => { settle = resolve; }));
  let visits = 0;
  const app = await createApplication({ ready: async () => true, dispatch: async () => Response.json({}), render: async () => { throw new Error('late'); }, diagnosticSink: () => true });
  t.after(() => app.close());
  await app.register(middie);
  app.use(developmentMiddleware((_request, response) => { visits++; response.end('late'); }, admit, 10));
  assert.equal((await app.inject({ url: '/login', headers: { host: 'tenant.example.test' } })).statusCode, 503);
  await assert.rejects(admit('other.example.test'), /capacity/u);
  settle(true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(visits, 0);
  const socket = new Socket();
  const request = new IncomingMessage(socket);
  request.url = '/login'; request.headers.host = 'other.example.test';
  const response = new ServerResponse(request);
  developmentMiddleware(() => { visits++; }, admit, 1000)(request, response, () => {});
  await Promise.resolve();
  response.destroy(); socket.destroy();
  settle(true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(visits, 0);
});

test('Vite websocket admission is bounded, refreshed and closed without creating another listener', async () => {
  let settle!: (allowed: boolean) => void;
  const admit = developmentHostAdmission(1, () => new Promise<boolean>((resolve) => { settle = resolve; }));
  const upgrades = developmentUpgrades(admit, 1, 1000);
  assert.equal(upgrades.server.listening, false);
  let visits = 0;
  upgrades.server.on('upgrade', () => { visits++; });
  const socket = new Socket();
  const request = new IncomingMessage(socket);
  request.headers.host = 'tenant.example.test'; request.headers['sec-websocket-protocol'] = 'vite-hmr';
  upgrades.handle(request, socket, Buffer.alloc(0));
  const excess = new Socket();
  upgrades.handle(request, excess, Buffer.alloc(0));
  assert.equal(excess.destroyed, true);
  await Promise.resolve(); settle(true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(visits, 1);
  socket.destroy();
  const denied = new Socket();
  upgrades.handle(request, denied, Buffer.alloc(0));
  await Promise.resolve(); settle(false);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(denied.destroyed, true);
  const pending = new Socket();
  upgrades.handle(request, pending, Buffer.alloc(0));
  await Promise.resolve(); upgrades.close(); settle(true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(pending.destroyed, true);
  assert.equal(visits, 1);
  const afterClose = new Socket();
  upgrades.handle(request, afterClose, Buffer.alloc(0));
  assert.equal(afterClose.destroyed, true);
});

test('websocket verification timeout and database failure never upgrade a socket', async () => {
  const upgrades = developmentUpgrades(developmentHostAdmission(1, async () => { throw new Error('offline'); }), 1, 10);
  const request = new IncomingMessage(new Socket());
  request.headers.host = 'tenant.example.test'; request.headers['sec-websocket-protocol'] = 'vite-ping';
  const failed = new Socket();
  upgrades.handle(request, failed, Buffer.alloc(0));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(failed.destroyed, true);
  upgrades.close();
  let settle!: (allowed: boolean) => void;
  const stalled = developmentUpgrades(developmentHostAdmission(1, () => new Promise<boolean>((resolve) => { settle = resolve; })), 1, 10);
  let visits = 0;
  stalled.server.on('upgrade', () => { visits++; });
  const socket = new Socket();
  stalled.handle(request, socket, Buffer.alloc(0));
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(socket.destroyed, true);
  settle(true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(visits, 0);
  stalled.close(); request.destroy();
});

test('development middleware leaves malformed URLs to admitted Vite and forwards middleware failures unchanged', async (t) => {
  const socket = new Socket();
  const request = new IncomingMessage(socket);
  request.headers.host = 'localhost';
  const response = new ServerResponse(request);
  t.after(() => { request.destroy(); socket.destroy(); });
  const failure = new Error('Middleware failed.');
  let visited = 0;
  const middleware = developmentMiddleware(() => { visited++; throw failure; }, developmentHostAdmission(1), 1000);
  for (const url of [undefined, '/src/%bad', '/api/v1evil']) {
    request.url = url;
    await new Promise<void>((resolve) => middleware(request, response, (error) => { assert.equal(error, failure); resolve(); }));
  }
  assert.equal(visited, 3);
});

test('development middleware lets Fastify own API and health for a stored host while Vite still rejects assets and documents', async (t) => {
  const app = await createApplication({ ready: async () => true,
    dispatch: async (request) => Response.json({ host: request.headers.get('host'), path: new URL(request.url).pathname }),
    render: async () => { throw new Error('Denied documents must remain with Vite.'); }, diagnosticSink: () => true });
  t.after(() => app.close());
  await app.register(middie);
  const viteUrls: (string | undefined)[] = [];
  app.use(developmentMiddleware((request, response) => {
    viteUrls.push(request.url);
    response.statusCode = 403;
    response.end('Host is not allowed.');
  }, developmentHostAdmission(1, async () => true), 1000));
  for (const route of ['/api/v1/info?check=1', '/ready', '/health']) {
    const response = await app.inject({ url: route, headers: { host: 'stored-site.example.test' } });
    assert.equal(response.statusCode, 200);
    assert.match(String(response.headers['x-request-id']), /^[0-9a-f-]{36}$/u);
    if (route.startsWith('/api/')) assert.equal(response.json().host, 'stored-site.example.test');
  }
  assert.deepEqual(viteUrls, []);
  for (const route of ['/src/entry-client.tsx', '/assets/source.js', '/login', '/api/v10/info']) {
    assert.equal((await app.inject({ url: route, headers: { host: 'stored-site.example.test' } })).statusCode, 403);
  }
  assert.equal(viteUrls.length, 4);
});

test('development middleware leaves missing URLs with Vite and forwards middleware failures unchanged', async (t) => {
  const socket = new Socket();
  const request = new IncomingMessage(socket);
  request.headers.host = 'localhost';
  const response = new ServerResponse(request);
  t.after(() => { request.destroy(); socket.destroy(); });
  const failure = new Error('Middleware failed.');
  let visited = 0;
  const middleware = developmentMiddleware(() => { visited++; throw failure; }, developmentHostAdmission(1), 1000);
  for (const url of [undefined, '/src/%bad', '/api/v1evil']) {
    request.url = url;
    await new Promise<void>((resolve) => middleware(request, response, (error) => { assert.equal(error, failure); resolve(); }));
  }
  assert.equal(visited, 3);
  for (const url of ['/api/v1', '/api/v1/%bad', '/ready?probe=1', '/health']) {
    request.url = url;
    middleware(request, response, (error) => { assert.equal(error, undefined); });
  }
  assert.equal(visited, 3);
});
