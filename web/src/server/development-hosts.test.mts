import assert from 'node:assert/strict';
import test from 'node:test';
import { developmentAllowedHosts, developmentMiddleware } from './development-hosts.ts';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import middie from '@fastify/middie';
import { createApplication } from './application.ts';

test('development permits exactly the canonical deployment hostname without a wildcard', () => {
  assert.deepEqual(developmentAllowedHosts('https://platform.example.com'), ['platform.example.com']);
  assert.deepEqual(developmentAllowedHosts('http://platform.localhost:3000'), ['platform.localhost']);
});

test('development refuses missing and malformed deployment host authority', () => {
  for (const value of ['', 'https://user:password@platform.example.com', 'https://platform.example.com/path', 'https://platform.example.com?host=unknown.example.com']) {
    assert.throws(() => developmentAllowedHosts(value));
  }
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
  }));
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

test('development middleware leaves missing URLs with Vite and forwards middleware failures unchanged', (t) => {
  const socket = new Socket();
  const request = new IncomingMessage(socket);
  const response = new ServerResponse(request);
  t.after(() => { request.destroy(); socket.destroy(); });
  const failure = new Error('Middleware failed.');
  let visited = 0;
  const middleware = developmentMiddleware(() => { visited++; throw failure; });
  for (const url of [undefined, '/src/%bad', '/api/v1evil']) {
    request.url = url;
    middleware(request, response, (error) => { assert.equal(error, failure); });
  }
  assert.equal(visited, 3);
  for (const url of ['/api/v1', '/api/v1/%bad', '/ready?probe=1', '/health']) {
    request.url = url;
    middleware(request, response, (error) => { assert.equal(error, undefined); });
  }
  assert.equal(visited, 3);
});
