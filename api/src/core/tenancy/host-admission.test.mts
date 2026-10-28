import assert from 'node:assert/strict';
import test from 'node:test';
import { activeSiteHost } from './host-admission.ts';

test('host admission reads one current boolean from the active routing authority with exact hostname boundaries', async () => {
  let allowed = true;
  const queries: { text: string; values: unknown[]; query_timeout: number }[] = [];
  const pool = { query: async (query: typeof queries[number]) => { queries.push(query); return { rows: [{ allowed }] }; } } as never;
  assert.equal(await activeSiteHost('tenant.example.test', pool), true);
  allowed = false;
  assert.equal(await activeSiteHost('tenant.example.test', pool), false);
  assert.equal(queries.length, 2);
  assert.match(queries[0]!.text, /SELECT EXISTS \(SELECT 1 FROM active_site_resolution/u);
  assert.deepEqual(queries[0]!.values, [['http://tenant.example.test', 'https://tenant.example.test'], 'http://tenant.example.test:', 'https://tenant.example.test:']);
  assert.equal(queries[0]!.query_timeout, 5000);
});

test('malformed hosts, partial database replies and dependency failures never allow admission', async () => {
  let calls = 0;
  const pool = { query: async () => { calls++; return { rows: [] }; } } as never;
  for (const host of ['', 'tenant.example.test:443', 'tenant.example.test/path', 'user@tenant.example.test', '.example.test', 'example.test?evil', 'EXAMPLE.test', 'example.test.']) await assert.rejects(activeSiteHost(host, pool));
  assert.equal(calls, 0);
  await assert.rejects(activeSiteHost('tenant.example.test', pool));
  for (const allowed of ['true', null, undefined]) await assert.rejects(activeSiteHost('tenant.example.test', { query: async () => ({ rows: [{ allowed }] }) } as never));
  const failure = new Error('database unavailable');
  await assert.rejects(activeSiteHost('tenant.example.test', { query: async () => { throw failure; } } as never), (error) => error === failure);
});
