import assert from 'node:assert/strict';
import { request, type IncomingMessage, type ServerResponse } from 'node:http';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMarketDatabase, type MarketDatabase } from './database.ts';
import { createMarketplaceDiagnostics, type MarketplaceDiagnosticRecord } from './diagnostics.ts';
import { createMarketplaceServer, createMarketTenantResolver, createMarketplaceServerLifecycle, installMarketplaceShutdownSignals } from './server.ts';
import { loadEnvironment } from '../../../tools/load-env.mjs';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

function address(lifecycle: ReturnType<typeof createMarketplaceServerLifecycle>): string {
  const target = lifecycle.server.address();
  assert.ok(target && typeof target !== 'string');
  return `http://127.0.0.1:${target.port}`;
}

function get(url: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const outgoing = request(url, { agent: false }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      response.once('end', () => resolve({ status: response.statusCode!, body: Buffer.concat(chunks).toString() }));
      response.once('error', reject);
    });
    outgoing.once('error', reject);
    outgoing.end();
  });
}

test('importing the publisher has no configuration/listener side effects; unused owner disposal is safe', async () => {
  const database = createMarketDatabase({});
  const closed = database.close();
  assert.equal(database.close(), closed);
  await closed;
  assert.throws(() => database.pool(), /closed/u);
});

test('pool disposal coalesces and rejects admission until the owned pool closes', async (context) => {
  const database = createMarketDatabase({ DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused' });
  // Pool construction is lazy; this test never connects to PostgreSQL.
  const pool = database.pool();
  const finish = deferred<void>();
  let closes = 0;
  context.mock.method(pool, 'end', () => { closes += 1; return finish.promise; });
  const stopped = database.close();
  assert.equal(database.close(), stopped);
  assert.throws(() => database.pool(), /closed/u);
  await Promise.resolve();
  assert.equal(closes, 1);
  finish.resolve();
  await stopped;
  assert.throws(() => database.pool(), /closed/u);
});

test('signal ownership removes both listeners after idempotent shutdown', async () => {
  const signals = new EventEmitter();
  const disposed = deferred<void>();
  let disposals = 0;
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0 }, async () => {}, async () => {
    disposals += 1;
    disposed.resolve();
  });
  const failures: unknown[] = [];
  installMarketplaceShutdownSignals(lifecycle, (error) => { failures.push(error); }, signals);
  signals.emit('SIGINT');
  signals.emit('SIGTERM');
  await disposed.promise;
  await lifecycle.close();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(disposals, 1);
  assert.equal(signals.listenerCount('SIGINT'), 0);
  assert.equal(signals.listenerCount('SIGTERM'), 0);
  assert.deepEqual(failures, []);
});

test('signal disposal failure reports failure and still unregisters listeners', async () => {
  const signals = new EventEmitter();
  const failed = deferred<unknown>();
  const failure = new Error('pool disposal failed');
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0 }, async () => {}, async () => { throw failure; });
  let failures = 0;
  installMarketplaceShutdownSignals(lifecycle, (error) => { failures += 1; failed.resolve(error); }, signals);
  signals.emit('SIGTERM');
  signals.emit('SIGINT');
  signals.emit('SIGTERM');
  assert.equal(await failed.promise, failure);
  assert.equal(failures, 1);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(signals.listenerCount('SIGINT'), 0);
  assert.equal(signals.listenerCount('SIGTERM'), 0);
  await assert.rejects(lifecycle.close(), /pool disposal failed/u);
});

test('explicit start coalesces and close disposes once, including before start', async () => {
  let disposed = 0;
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0 }, async (_request, response) => {
    response.end('healthy');
  }, async () => { disposed += 1; });
  assert.equal(lifecycle.server.listening, false);
  const first = lifecycle.start();
  assert.equal(lifecycle.start(), first);
  await first;
  assert.deepEqual(await get(address(lifecycle)), { status: 200, body: 'healthy' });
  const stopped = lifecycle.close();
  assert.equal(lifecycle.close(), stopped);
  await stopped;
  assert.equal(disposed, 1);
  assert.equal(lifecycle.server.listening, false);
  await assert.rejects(lifecycle.start(), /closed/u);

  const unstarted = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0 }, async () => {}, async () => { disposed += 1; });
  await unstarted.close();
  assert.equal(disposed, 2);
});

test('graceful close drains admitted handlers before disposing resources', async () => {
  const admitted = deferred<void>();
  const finish = deferred<void>();
  let disposed = false;
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0 }, async (_request, response) => {
    admitted.resolve();
    await finish.promise;
    assert.equal(disposed, false);
    response.end('completed');
  }, async () => { disposed = true; });
  await lifecycle.start();
  const result = get(address(lifecycle));
  await admitted.promise;
  const stopped = lifecycle.close();
  assert.equal(disposed, false);
  finish.resolve();
  assert.deepEqual(await result, { status: 200, body: 'completed' });
  await stopped;
  assert.equal(disposed, true);
});

test('listen failure cleans partial resources exactly once', async () => {
  const occupying = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0 }, async () => {}, async () => {});
  await occupying.start();
  const target = occupying.server.address();
  assert.ok(target && typeof target !== 'string');
  let disposed = 0;
  const failing = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: target.port }, async () => {}, async () => { disposed += 1; });
  try {
    await assert.rejects(failing.start(), { code: 'EADDRINUSE' });
    await failing.close();
    assert.equal(disposed, 1);
    assert.equal(failing.server.listening, false);
  } finally {
    await occupying.close();
  }
});

test('close racing start does not leave a listener behind', async () => {
  let disposed = 0;
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0 }, async () => {}, async () => { disposed += 1; });
  const starting = lifecycle.start();
  const stopping = lifecycle.close();
  await assert.rejects(starting, /cancelled/u);
  await stopping;
  assert.equal(lifecycle.server.listening, false);
  assert.equal(disposed, 1);
});

test('close aborts a delayed listen without waiting for DNS or allowing a late bind', async (context) => {
  let options: { signal?: AbortSignal } | undefined;
  let disposed = 0;
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0, shutdownTimeoutMs: 50 }, async () => {}, async () => { disposed += 1; });
  context.mock.method(lifecycle.server, 'listen', (value: { signal?: AbortSignal }) => {
    options = value;
    // Simulate hostname resolution which has not yet produced a listener.
    return lifecycle.server;
  });
  const starting = lifecycle.start();
  const stopping = lifecycle.close();
  assert.equal(options?.signal?.aborted, true);
  await assert.rejects(starting, /cancelled/u);
  await stopping;
  assert.equal(disposed, 1);
  assert.equal(lifecycle.server.listening, false);
});

test('shutdown deadline destroys active sockets and reports a stuck handler', async () => {
  const admitted = deferred<void>();
  const finish = deferred<void>();
  const disposed = deferred<void>();
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0, shutdownTimeoutMs: 30 }, async () => {
    admitted.resolve();
    await finish.promise;
  }, async () => { disposed.resolve(); });
  await lifecycle.start();
  const result = get(address(lifecycle)).catch((error: unknown) => error);
  await admitted.promise;
  await assert.rejects(lifecycle.close(), /deadline/u);
  assert.ok(await result instanceof Error);
  finish.resolve();
  await disposed.promise;
  assert.equal(lifecycle.server.listening, false);
});

test('shutdown deadline also bounds a stuck disposer', async () => {
  const finish = deferred<void>();
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0, shutdownTimeoutMs: 10 }, async () => {}, () => finish.promise);
  await assert.rejects(lifecycle.close(), /deadline/u);
  finish.resolve();
});

test('tenant lookup coalesces concurrent requests and recovers after a rejected lookup', async () => {
  let calls = 0;
  const tenant = { network_id: '7', site_id: '11' };
  const resolve = createMarketTenantResolver(async () => {
    calls += 1;
    if (calls === 1) throw new Error('database temporarily unavailable');
    return tenant;
  });
  const first = resolve();
  assert.equal(resolve(), first);
  await assert.rejects(first, /temporarily unavailable/u);
  const retry = resolve();
  assert.equal(resolve(), retry);
  assert.deepEqual(await retry, tenant);
  assert.equal(await resolve(), tenant);
  assert.equal(calls, 3);
});

test('successful tenant revalidation observes remapping and fails closed on removal, then recovers', async () => {
  let tenant: { network_id: string; site_id: string } | undefined = { network_id: '2', site_id: '3' };
  const resolve = createMarketTenantResolver(async () => {
    if (!tenant) throw new Error('No active Platform Site is available.');
    return tenant;
  });
  assert.deepEqual(await resolve(), { network_id: '2', site_id: '3' });
  tenant = { network_id: '5', site_id: '8' };
  assert.deepEqual(await resolve(), tenant);
  tenant = undefined;
  await assert.rejects(resolve(), /No active/u);
  tenant = { network_id: '11', site_id: '13' };
  assert.deepEqual(await resolve(), tenant);
});

function factoryEnvironment(): NodeJS.ProcessEnv {
  const { privateKey } = generateKeyPairSync('ed25519');
  return {
    MARKETPLACE_URL: 'https://market.example.test',
    PLATFORM_URL: 'https://central.example.test',
    MARKETPLACE_STORAGE_ROOT: process.cwd(),
    MARKETPLACE_SIGNING_KEY_ID: 'test-key',
    MARKETPLACE_SIGNING_PRIVATE_KEY_BASE64: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  };
}

test('publisher factories own independent database lifecycles, including an unstarted close', async (context) => {
  const environment = { ...factoryEnvironment(), DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused' };
  const owners: MarketDatabase[] = [];
  const databaseFactory = () => {
    const owner = createMarketDatabase(environment);
    owners.push(owner);
    return owner;
  };
  const first = await createMarketplaceServer(environment, databaseFactory);
  const second = await createMarketplaceServer(environment, databaseFactory);
  const firstPool = owners[0]!.pool();
  await second.close();
  assert.throws(() => owners[1]!.pool(), /closed/u);
  assert.equal(owners[0]!.pool(), firstPool);
  context.mock.method(firstPool, 'end', async () => {});
  await first.close();
  assert.throws(() => owners[0]!.pool(), /closed/u);
});

test('publisher binding queries only primary addresses, independently of central origin, and revalidates', async (context) => {
  const owner = createMarketDatabase({ DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused' });
  const pool = owner.pool();
  const environment = factoryEnvironment();
  const tenantIds: string[] = [];
  const lookupSQL: string[] = [];
  let remapped = false;
  context.mock.method(pool, 'query', async (sql: string, values?: unknown[]) => {
    lookupSQL.push(sql);
    assert.equal(values, undefined);
    return { rows: [{ network_id: remapped ? '5' : '2', site_id: remapped ? '8' : '3' }] };
  });
  const database: MarketDatabase = {
    pool: owner.pool,
    close: owner.close,
    transaction: async (tenant, operation) => {
      tenantIds.push(tenant.siteId!);
      return operation({ query: async <Row,>() => ({ rows: [] as Row[] }) });
    },
  };
  const lifecycle = await createMarketplaceServer(environment, () => database);
  // Dispatch the composed route with an unknown session. Auth still fails
  // closed after capturing the revalidated trusted tenant context.
  async function dispatch(): Promise<void> {
    const outgoing = { headers: { host: 'market.example.test', cookie: `platform_session=${'a'.repeat(64)}` }, url: '/api/v1/admin/platform/marketplace/plugins', method: 'GET' };
    const done = deferred<void>();
    const response = { headersSent: false, destroyed: false, writeHead: () => {}, end: () => done.resolve() };
    lifecycle.server.emit('request', outgoing as IncomingMessage, response as unknown as ServerResponse);
    await done.promise;
  }
  try {
    await dispatch();
    remapped = true;
    await dispatch();
    assert.equal(lookupSQL.length, 2);
    for (const sql of lookupSQL) {
      assert.match(sql, /WHERE address_type = 'primary'/u);
      assert.match(sql, /ORDER BY site_id::BIGINT/u);
      assert.doesNotMatch(sql, /WHERE url|is_primary/u);
    }
    assert.deepEqual(tenantIds, ['3', '8']);
  } finally { await lifecycle.close(); }
});

test('all family submission-access routes authenticate then use trusted eligibility, never public detail', async (context) => {
  const owner = createMarketDatabase({ DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused' });
  const pool = owner.pool();
  context.mock.method(pool, 'query', async () => ({ rows: [{ network_id: '2', site_id: '3' }] }));
  const contexts: { userId?: string; networkId?: string; siteId?: string; authentication?: boolean }[] = [];
  const database: MarketDatabase = {
    pool: owner.pool,
    close: owner.close,
    transaction: async (tenant, operation) => {
      contexts.push(tenant);
      return operation({ query: async <Row,>(sql: string) => {
        if (sql.includes('FROM user_session')) return { rows: [{ id: '7', platform_admin: false, network_admin: false }] as Row[] };
        if (sql.includes('AS eligible')) return { rows: [{ eligible: true }] as Row[] };
        assert.fail('Submission access dispatched a public listing/detail query.');
      } });
    },
  };
  const lifecycle = await createMarketplaceServer(factoryEnvironment(), () => database);
  try {
    for (const family of ['plugins', 'themes', 'languages']) {
      const done = deferred<void>();
      let status = 0;
      let body = '';
      const request = { headers: { host: 'market.example.test', cookie: `platform_session=${'a'.repeat(64)}` }, url: `/api/v1/marketplace/${family}/submission-access`, method: 'GET' };
      const response = { headersSent: false, destroyed: false, writeHead: (code: number) => { status = code; }, end: (value: string) => { body = value; done.resolve(); } };
      lifecycle.server.emit('request', request as IncomingMessage, response as unknown as ServerResponse);
      await done.promise;
      assert.equal(status, 200);
      assert.deepEqual(JSON.parse(body), { eligible: true });
    }
    assert.equal(contexts.length, 6);
    for (let index = 0; index < contexts.length; index += 2) {
      assert.equal(contexts[index]!.authentication, true);
      assert.equal(contexts[index]!.siteId, '3');
      assert.equal(contexts[index + 1]!.userId, '7');
      assert.equal(contexts[index + 1]!.networkId, '2');
      assert.equal(contexts[index + 1]!.siteId, '3');
    }
  } finally { await lifecycle.close(); }
});

test('factory construction failure closes its acquired owner and retains cleanup failure', async () => {
  const environment = { ...factoryEnvironment(), MARKETPLACE_SUBMITTER_MEMBER_TYPE_KEY: 'INVALID KEY' };
  let closes = 0;
  const databaseFactory = (): MarketDatabase => ({
    pool: () => { throw new Error('must not acquire a pool'); },
    transaction: async () => { throw new Error('must not run a transaction'); },
    close: async () => { closes += 1; },
  });
  await assert.rejects(createMarketplaceServer(environment, databaseFactory), /MEMBER_TYPE_KEY/u);
  assert.equal(closes, 1);
  await assert.rejects(createMarketplaceServer(environment, () => ({ ...databaseFactory(), close: async () => { throw new Error('cleanup failed'); } })),
    (error: unknown) => error instanceof AggregateError && error.errors.length === 2);
});

test('tenant lookup also retries synchronous failures and never returns another resolver scope', async () => {
  let calls = 0;
  const resolve = createMarketTenantResolver(() => {
    if (++calls === 1) throw new Error('pool closing');
    return Promise.resolve({ network_id: '2', site_id: '3' });
  });
  await assert.rejects(resolve(), /pool closing/u);
  assert.deepEqual(await resolve(), { network_id: '2', site_id: '3' });
  const other = createMarketTenantResolver(async () => ({ network_id: '5', site_id: '8' }));
  assert.deepEqual(await other(), { network_id: '5', site_id: '8' });
});

function dispatch(
  lifecycle: ReturnType<typeof createMarketplaceServerLifecycle>,
  path: string,
  headers: IncomingMessage['headers'] = { host: 'market.example.test' },
): Promise<{ status: number; body: string; headers: Record<string, unknown> }> {
  return new Promise((resolve) => {
    const outgoing = { headers, url: path, method: 'GET' };
    let status = 0;
    const responseHeaders: Record<string, unknown> = {};
    const response = {
      headersSent: false, destroyed: false, writableEnded: false,
      setHeader: (name: string, value: unknown) => { responseHeaders[name] = value; },
      writeHead: (code: number, values: Record<string, unknown>) => { status = code; response.headersSent = true; Object.assign(responseHeaders, values); },
      end: (body: string) => { response.writableEnded = true; resolve({ status, body, headers: responseHeaders }); },
    };
    lifecycle.server.emit('request', outgoing as IncomingMessage, response as unknown as ServerResponse);
  });
}

test('failed requests return safe diagnostics and a safe unavailable response even when the sink throws', async (context) => {
  let disposals = 0;
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0 }, async () => {
    throw new Error('postgres://private:secret@host/private_account');
  }, async () => { disposals += 1; }, () => { throw new Error('private sink failure'); });
  context.after(() => lifecycle.close());
  await lifecycle.start();
  const result = await get(address(lifecycle));
  assert.equal(result.status, 503);
  assert.deepEqual(JSON.parse(result.body), { error: { code: 'marketplace_unavailable', message: 'The Marketplace is temporarily unavailable.' } });
  await lifecycle.close();
  assert.equal(disposals, 1);
});

test('a partial response failure closes its transport without appending an error body and still disposes once', async (context) => {
  const fail = deferred<void>();
  const received = deferred<void>();
  const records: MarketplaceDiagnosticRecord[] = [];
  let disposals = 0;
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0 }, async (_request, response) => {
    response.writeHead(200);
    response.write('partial');
    await fail.promise;
    throw new Error('private artifact read failure');
  }, async () => { disposals += 1; }, createMarketplaceDiagnostics((record) => { records.push(record); }));
  context.after(() => lifecycle.close());
  await lifecycle.start();
  let body = '';
  const result = new Promise<void>((resolve, reject) => {
    const outgoing = request(address(lifecycle), { agent: false }, (response) => {
      assert.equal(response.statusCode, 200);
      response.on('data', (chunk) => { body += Buffer.from(chunk).toString(); received.resolve(); });
      response.once('end', resolve);
      response.once('error', reject);
    });
    outgoing.once('error', reject);
    outgoing.end();
  });
  const rejected = assert.rejects(result, { code: 'ECONNRESET' });
  await received.promise;
  fail.resolve();
  await rejected;
  assert.equal(body, 'partial');
  await lifecycle.close();
  assert.equal(disposals, 1);
  assert.deepEqual(records, [{ service: 'platform-marketplace', event: 'request_failed', level: 'error' }]);
});

test('completed responses survive late handler failure while shutdown drains the pending operation', async (context) => {
  const finish = deferred<void>();
  const records: MarketplaceDiagnosticRecord[] = [];
  let disposals = 0;
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0 }, async (_request, response) => {
    response.end('completed');
    await finish.promise;
    throw new Error('private post-response cleanup failure');
  }, async () => { disposals += 1; }, createMarketplaceDiagnostics((record) => { records.push(record); }));
  context.after(() => lifecycle.close());
  await lifecycle.start();
  assert.deepEqual(await get(address(lifecycle)), { status: 200, body: 'completed' });
  const stopped = lifecycle.close();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(disposals, 0);
  finish.resolve();
  await stopped;
  assert.equal(disposals, 1);
  assert.deepEqual(records, [{ service: 'platform-marketplace', event: 'request_failed', level: 'error' }]);
});

test('shutdown refuses new request admission while an existing operation drains', async () => {
  const admitted = deferred<void>();
  const finish = deferred<void>();
  let operations = 0;
  let disposed = false;
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0 }, async (_request, response) => {
    operations += 1;
    admitted.resolve();
    await finish.promise;
    response.end('drained');
  }, async () => { disposed = true; });
  const first = dispatch(lifecycle, '/admitted');
  await admitted.promise;
  const stopped = lifecycle.close();
  const refused = await dispatch(lifecycle, '/refused');
  assert.equal(refused.status, 503);
  assert.equal(refused.headers.Connection, 'close');
  assert.equal(operations, 1);
  assert.equal(disposed, false);
  finish.resolve();
  assert.equal((await first).body, 'drained');
  await stopped;
  assert.equal(disposed, true);
});

test('running listener errors are observed safely without preventing terminal cleanup', async (context) => {
  let calls = 0;
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0 }, async (_request, response) => { response.end('still healthy'); }, async () => {}, (event) => {
    assert.equal(event, 'listener_failed');
    calls += 1;
    throw new Error('private sink failure');
  });
  context.after(() => lifecycle.close());
  await lifecycle.start();
  assert.doesNotThrow(() => lifecycle.server.emit('error', new Error('private listener failure')));
  assert.equal(calls, 1);
  assert.deepEqual(await get(address(lifecycle)), { status: 200, body: 'still healthy' });
  await lifecycle.close();
});

test('authenticated submission lists for all families use current trusted actors and owner-filtered queries', async (context) => {
  const owner = createMarketDatabase({ DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused' });
  context.mock.method(owner.pool(), 'query', async () => ({ rows: [{ network_id: '2', site_id: '3' }] }));
  const scopes: { networkId?: string; siteId?: string; userId?: string; authentication?: boolean }[] = [];
  const listingQueries: { sql: string; values?: readonly unknown[] }[] = [];
  const database: MarketDatabase = {
    pool: owner.pool, close: owner.close,
    transaction: async (scope, operation) => {
      scopes.push(scope);
      return operation({ query: async <Row,>(sql: string, values?: readonly unknown[]) => {
        if (sql.includes('FROM user_session')) return { rows: [{ id: '7', platform_admin: false, network_admin: false }] as Row[] };
        if (sql.includes('AS eligible')) return { rows: [{ eligible: true }] as Row[] };
        listingQueries.push({ sql, values });
        assert.match(sql, /entry\.owner_user_id/u);
        assert.ok(values?.includes('7'));
        assert.doesNotMatch(sql, /WHERE entry\.slug =/u);
        return { rows: (sql.includes('COUNT(*)') ? [{ total: '0' }] : []) as Row[] };
      } });
    },
  };
  const lifecycle = await createMarketplaceServer(factoryEnvironment(), () => database);
  try {
    for (const family of ['plugins', 'themes', 'languages']) {
      const path = `/api/v1/marketplace/${family}/submissions?status=draft&limit=5&offset=0`;
      const priorScopes = scopes.length;
      const unauthenticated = await dispatch(lifecycle, path);
      assert.equal(unauthenticated.status, 401, family);
      assert.equal(scopes.length, priorScopes);
      const result = await dispatch(lifecycle, path, { host: 'market.example.test', cookie: `platform_session=${'a'.repeat(64)}` });
      assert.equal(result.status, 200, family);
      assert.deepEqual(JSON.parse(result.body), { items: [], page: { limit: 5, offset: 0, total: 0 } });
    }
    assert.equal(scopes.length, 9);
    assert.equal(listingQueries.length, 6);
    for (let index = 0; index < scopes.length; index += 3) {
      assert.equal(scopes[index]!.authentication, true);
      assert.equal(scopes[index]!.networkId, '2');
      assert.equal(scopes[index]!.siteId, '3');
      for (const scope of scopes.slice(index + 1, index + 3)) {
        assert.equal(scope.userId, '7');
        assert.equal(scope.networkId, '2');
        assert.equal(scope.siteId, '3');
      }
    }
  } finally { await lifecycle.close(); }
});

test('unknown and duplicate list parameters fail at the HTTP boundary before any database dependency', async () => {
  let databaseCalls = 0;
  const lifecycle = await createMarketplaceServer(factoryEnvironment(), () => ({
    pool: () => { databaseCalls += 1; throw new Error('must not acquire a pool'); },
    transaction: async () => { databaseCalls += 1; throw new Error('must not start a transaction'); },
    close: async () => {},
  }), () => {});
  try {
    for (const family of ['plugins', 'themes', 'languages']) {
      for (const query of ['unknown=1', 'limit=2&limit=3', 'search=a&search=b', 'offset=0&offset=1']) {
        for (const prefix of [`/api/v1/marketplace/${family}`, `/api/v1/marketplace/${family}/submissions`, `/api/v1/admin/platform/marketplace/${family}`, `/marketplace/${family}`]) {
          const result = await dispatch(lifecycle, `${prefix}?${query}`);
          assert.equal(result.status, 400, `${prefix}?${query}`);
          assert.equal(JSON.parse(result.body).error.code, 'invalid_marketplace_request');
        }
      }
      for (const suffix of ['', '/submissions']) {
        const query = suffix ? 'status=draft&status=pending' : 'status=draft';
        assert.equal((await dispatch(lifecycle, `/api/v1/marketplace/${family}${suffix}?${query}`)).status, 400);
      }
    }
    assert.equal(databaseCalls, 0);
  } finally { await lifecycle.close(); }
});

test('all administrator lists retain current authorization and reject a revoked session after successful access', async (context) => {
  const owner = createMarketDatabase({ DATABASE_URL: 'postgresql://unused:unused@127.0.0.1:1/unused' });
  context.mock.method(owner.pool(), 'query', async () => ({ rows: [{ network_id: '2', site_id: '3' }] }));
  let state: 'member' | 'administrator' | 'revoked' = 'member';
  let listingQueries = 0;
  const database: MarketDatabase = {
    pool: owner.pool, close: owner.close,
    transaction: async (scope, operation) => operation({ query: async <Row,>(sql: string) => {
      if (sql.includes('FROM user_session')) {
        assert.equal(scope.authentication, true);
        return { rows: (state === 'revoked' ? [] : [{ id: '7', platform_admin: state === 'administrator', network_admin: false }]) as Row[] };
      }
      assert.equal(state, 'administrator');
      assert.equal(scope.userId, '7');
      assert.equal(scope.platformAdmin, true);
      assert.equal(scope.networkId, '2');
      assert.equal(scope.siteId, '3');
      listingQueries += 1;
      return { rows: (sql.includes('COUNT(*)') ? [{ total: '0' }] : []) as Row[] };
    } }),
  };
  const lifecycle = await createMarketplaceServer(factoryEnvironment(), () => database);
  const headers = { host: 'market.example.test', cookie: `platform_session=${'a'.repeat(64)}` };
  try {
    for (const family of ['plugins', 'themes', 'languages']) {
      const path = `/api/v1/admin/platform/marketplace/${family}?status=draft&limit=5`;
      const priorQueries = listingQueries;
      state = 'member';
      assert.equal((await dispatch(lifecycle, path, headers)).status, 403);
      assert.equal(listingQueries, priorQueries);
      state = 'administrator';
      const result = await dispatch(lifecycle, path, headers);
      assert.equal(result.status, 200);
      assert.deepEqual(JSON.parse(result.body), { items: [], page: { limit: 5, offset: 0, total: 0 } });
      assert.equal(listingQueries, priorQueries + 2);
      state = 'revoked';
      assert.equal((await dispatch(lifecycle, path, headers)).status, 401);
      assert.equal(listingQueries, priorQueries + 2);
    }
  } finally { await lifecycle.close(); }
});

test('publisher central configuration uses the canonical Site URL authority before acquiring resources', async () => {
  const environment = factoryEnvironment();
  let owners = 0;
  const databaseFactory = (): MarketDatabase => {
    owners += 1;
    return { pool: () => { throw new Error('must not acquire a pool'); }, transaction: async () => { throw new Error('must not transact'); }, close: async () => {} };
  };
  for (const PLATFORM_URL of ['http://public.example.test', 'https://CENTRAL.example.test', 'https://central.example.test/', 'https://central.example.test/path', 'https://central.example.test?query', 'https://user:secret@central.example.test', ' https://central.example.test', 'https://central.example.test:443']) {
    await assert.rejects(createMarketplaceServer({ ...environment, PLATFORM_URL }, databaseFactory), (error: unknown) => error instanceof Error && error.message === 'PLATFORM_URL must be a canonical central administration origin.');
  }
  assert.equal(owners, 0);
  for (const PLATFORM_URL of ['https://central.example.test', 'http://localhost:3000', 'http://127.0.0.1:3000', 'http://192.168.1.2:3000', 'http://[::1]:3000']) {
    const lifecycle = await createMarketplaceServer({ ...environment, PLATFORM_URL }, databaseFactory);
    assert.equal(lifecycle.server.listening, false);
    await lifecycle.close();
  }
  assert.equal(owners, 5);
});

test('canonical environment loading composes file configuration with exported overrides for the publisher factory', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'marketplace-publisher-env-'));
  const environment = factoryEnvironment();
  let captured: Readonly<NodeJS.ProcessEnv> | undefined;
  try {
    await writeFile(join(directory, '.env'), Object.entries({ ...environment, PLATFORM_URL: 'https://file.example.test', MARKETPLACE_PORT: '3020' }).map(([key, value]) => `${key}=${value}`).join('\n'));
    const loaded = loadEnvironment({ cwd: directory, environment: { PLATFORM_URL: 'http://localhost:3000', MARKETPLACE_PORT: '3021' } });
    assert.equal(loaded.PLATFORM_URL, 'http://localhost:3000');
    assert.equal(loaded.MARKETPLACE_PORT, '3021');
    assert.equal(loaded.MARKETPLACE_URL, environment.MARKETPLACE_URL);
    assert.equal(loaded.PLATFORM_ENV_FILE, join(directory, '.env'));
    const lifecycle = await createMarketplaceServer(loaded, (configuration) => {
      captured = configuration;
      return { pool: () => { throw new Error('must not acquire a pool'); }, transaction: async () => { throw new Error('must not transact'); }, close: async () => {} };
    });
    assert.equal(captured, loaded);
    assert.equal(lifecycle.server.listening, false);
    await lifecycle.close();
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('listener-close failure still drains pending work and retains the subsequent disposal failure', async (context) => {
  const finish = deferred<void>();
  const listenerFailure = new Error('private close failure');
  const disposalFailure = new Error('private pool failure');
  let disposals = 0;
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0 }, async (_request, response) => {
    response.end('completed');
    await finish.promise;
  }, async () => { disposals += 1; throw disposalFailure; }, () => {});
  await lifecycle.start();
  assert.deepEqual(await get(address(lifecycle)), { status: 200, body: 'completed' });
  const close = lifecycle.server.close.bind(lifecycle.server);
  context.mock.method(lifecycle.server, 'close', (callback: (error?: Error) => void) => close((error) => callback(error ?? listenerFailure)));
  const stopped = lifecycle.close();
  const rejected = assert.rejects(stopped, (error: unknown) => error instanceof AggregateError
    && error.cause === listenerFailure && error.errors[0] === listenerFailure && error.errors[1] === disposalFailure);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(disposals, 0);
  finish.resolve();
  await rejected;
  assert.equal(disposals, 1);
  assert.equal(lifecycle.server.listening, false);
  assert.equal(lifecycle.close(), stopped);
});

test('deadline failure survives failed diagnostics and late disposal while duplicate shutdown stays terminal', async () => {
  const admitted = deferred<void>();
  const finish = deferred<void>();
  let disposals = 0;
  const lifecycle = createMarketplaceServerLifecycle({ host: '127.0.0.1', port: 0, shutdownTimeoutMs: 10 }, async (_request, response) => {
    admitted.resolve();
    await finish.promise;
    response.end('late');
  }, async () => { disposals += 1; throw new Error('private failed disposer'); }, () => { throw new Error('private failed sink'); });
  const operation = dispatch(lifecycle, '/pending');
  await admitted.promise;
  const stopped = lifecycle.close();
  assert.equal(lifecycle.close(), stopped);
  await assert.rejects(stopped, /deadline/u);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(disposals, 1);
  assert.equal((await dispatch(lifecycle, '/late-admission')).status, 503);
  finish.resolve();
  assert.equal((await operation).body, 'late');
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(disposals, 1);
  await assert.rejects(lifecycle.start(), /closed/u);
});
