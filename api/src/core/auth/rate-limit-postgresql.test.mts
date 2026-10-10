import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import test from 'node:test';
import { Pool, type PoolClient } from 'pg';
import { openPostgreSQLTestDatabase } from '../../database/postgresql-test-database.mts';
import type { TransactionContext } from '../../database/pool.ts';
import { PostgresPasswordAttemptLimiter } from './rate-limit.ts';

// Committed fixtures need distinct sessions. The shared helper creates/drops only
// its fresh UUID database; permanent primary Sites are never deleted individually.
// Never load .env here. Root owns opt-in, migration credentials and serialized runs.
const connectionString = process.env.DATABASE_URL;
const enabled = Boolean(connectionString) && process.env.PLATFORM_RATE_LIMIT_TEST_DISPOSABLE === '1';
const skip = enabled ? false : 'DATABASE_URL and PLATFORM_RATE_LIMIT_TEST_DISPOSABLE=1 are required for a fresh disposable database.';
const digest = (value: string) => createHash('sha256').update(`platform-rate-limit:${value}`).digest('hex');

test('disposable PostgreSQL limiter proves atomic multi-session admission and forced RLS', {
  skip, timeout: 90_000,
}, async (suite) => {
  const fixture = await openPostgreSQLTestDatabase();
  const pool = new Pool({ connectionString: fixture.runtimeConnectionString, max: 4, connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000, lock_timeout: 2_000, idle_in_transaction_session_timeout: 5_000,
    idleTimeoutMillis: 1_000, allowExitOnIdle: true, application_name: 'platform-rate-limit-disposable-test' });
  let poolFailure: Error | undefined;
  pool.on('error', (error) => { poolFailure ??= error; });
  const failures: unknown[] = [];
  fixture.owner.on('error', error => { failures.push(error); });
  fixture.runtime.on('error', error => { failures.push(error); });
  const suffix = randomUUID().replaceAll('-', '');
  const networkName = `Rate limit disposable ${suffix}`;
  const urls = Array.from({ length: 9 }, (_, index) => `https://rate-limit-${suffix}-${index}.example.test`);
  const expectedNetworkId = '9223372036854775807';
  const expectedSiteIds = ['9007199254740992', '9007199254740993',
    '9223372036854775805', '9223372036854775806', '9223372036854775807',
    '9007199254740994', '9007199254740995', '9007199254740996', '9007199254740997'];
  let networkId: string | undefined;
  let siteIds: string[] = [];
  const backendIds = new Set<number>();

  async function transaction<T>(context: TransactionContext, operation: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    let discard = false;
    let connectionFailure: Error | undefined;
    const onError = (error: Error) => { connectionFailure ??= error; discard = true; };
    client.on('error', onError);
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL ROLE app_runtime');
      await client.query('SET LOCAL search_path = pg_catalog, public');
      await client.query(`SELECT set_config('app.network_id', $1, true), set_config('app.site_id', $2, true),
        set_config('app.user_id', '', true), set_config('app.is_platform_admin', $3, true),
        set_config('app.is_network_admin', 'false', true), set_config('app.is_site_admin', 'false', true),
        set_config('app.is_authentication', $4, true), set_config('app.session_token_hash', '', true)`,
      [context.networkId ?? '', context.siteId ?? '', String(context.platformAdmin ?? false), String(context.authentication ?? false)]);
      const role = await client.query<{ safe: boolean; pid: number }>(`SELECT
        current_user = 'app_runtime' AND NOT rolsuper AND NOT rolbypassrls AS safe,
        pg_backend_pid() AS pid FROM pg_roles WHERE rolname = current_user`);
      assert.equal(role.rows[0]?.safe, true, 'All test work must use the actual non-bypass app_runtime role.');
      backendIds.add(role.rows[0]!.pid);
      const result = await operation(client);
      if (connectionFailure) throw connectionFailure;
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch (rollbackError) {
        discard = true;
        throw new AggregateError([error, rollbackError], 'Rate-limit test transaction and rollback failed.');
      }
      throw error;
    } finally {
      try { client.release(discard); } finally { client.removeListener('error', onError); }
    }
  }

  async function counts(siteId: string): Promise<number[]> {
    return transaction({ networkId, siteId, authentication: true }, async (client) => {
      const result = await client.query<{ request_count: number }>(`SELECT request_count
        FROM public.runtime_rate_limit_buckets WHERE site_id = $1::BIGINT ORDER BY request_count`, [siteId]);
      return result.rows.map((row) => row.request_count);
    });
  }

  // Settle every caller before cleanup if one query fails: no orphaned concurrent
  // transaction may race deletion of committed fixtures.
  async function race<T>(operations: Promise<T>[]): Promise<T[]> {
    const settled = await Promise.allSettled(operations);
    const errors = settled.filter((result) => result.status === 'rejected').map((result) => result.reason);
    if (errors.length) throw new AggregateError(errors, 'PostgreSQL rate-limit race failed.');
    return settled.map((result) => { assert.equal(result.status, 'fulfilled'); return (result as PromiseFulfilledResult<T>).value; });
  }

  try {
    await transaction({ platformAdmin: true }, async (client) => {
      const rls = await client.query<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>(`SELECT
        relrowsecurity, relforcerowsecurity FROM pg_class WHERE oid = 'public.runtime_rate_limit_buckets'::regclass`);
      assert.deepEqual(rls.rows, [{ relrowsecurity: true, relforcerowsecurity: true }], 'The production bucket authority must enforce FORCE RLS.');
      networkId = (await client.query<{ id: string }>('INSERT INTO public.networks (id, name) VALUES ($1::BIGINT, $2) RETURNING id::TEXT',
        [expectedNetworkId, networkName])).rows[0]!.id;
      for (const [index, url] of urls.entries()) {
        const site = await client.query<{ id: string }>(`INSERT INTO public.sites (id, network_id, name, url, is_primary, status)
          VALUES ($1::BIGINT, $2::BIGINT, $3, $4, $5, 'public') RETURNING id::TEXT`,
        [expectedSiteIds[index], networkId, `Rate limit ${index}`, url, index === 0]);
        siteIds.push(site.rows[0]!.id);
      }
    });
    assert.equal(networkId, expectedNetworkId);
    assert.deepEqual(siteIds, expectedSiteIds);
    const [site, clientSite, siteRace, clientRace, capacitySite] = siteIds as [string, string, string, string, string];
    const [storageSite, cleanupSite, legacySite, rollbackSite] = siteIds.slice(5) as [string, string, string, string];
    const seedClients = (siteId: string, count: number, timestamp: number, retained?: string) =>
      transaction({ networkId, siteId, authentication: true }, async client => {
        const keys = Array.from({ length: count }, (_, index) => digest(`client:${index === 0 && retained ? retained : `stored-${index}`}`));
        await client.query(`INSERT INTO public.runtime_rate_limit_buckets (site_id, bucket_key, window_started_at, request_count)
          SELECT $1::BIGINT, key, $3::TIMESTAMPTZ, 1 FROM unnest($2::TEXT[]) AS key`, [siteId, keys, new Date(timestamp).toISOString()]);
      });
    const rowCount = async (siteId: string) => (await counts(siteId)).length;

    await suite.test('exact site limit, sustained denial, reset and no client writes after site rejection', async () => {
      let now = 100_000;
      const limiter = new PostgresPasswordAttemptLimiter(transaction, 3, 2_500, 100, 2_500, { now: () => now });
      for (let attempt = 0; attempt < 3; attempt += 1) assert.deepEqual(await limiter.consume(site, '192.0.2.1', networkId), { allowed: true, retryAfterSeconds: 0 });
      for (let attempt = 0; attempt < 10; attempt += 1) assert.deepEqual(await limiter.consume(site, '192.0.2.1', networkId), { allowed: false, retryAfterSeconds: 3 });
      assert.deepEqual(await counts(site), [3, 4]);
      now = 102_499;
      assert.deepEqual(await limiter.consume(site, '192.0.2.1', networkId), { allowed: false, retryAfterSeconds: 1 });
      now = 102_500;
      assert.deepEqual(await limiter.consume(site, '192.0.2.1', networkId), { allowed: true, retryAfterSeconds: 0 });
      assert.deepEqual(await counts(site), [1, 1]);
    });

    await suite.test('client denial persists across site reset and expires at the exact client boundary', async () => {
      let now = 200_000;
      const limiter = new PostgresPasswordAttemptLimiter(transaction, 100, 1_000, 2, 5_000, { now: () => now });
      for (let attempt = 0; attempt < 2; attempt += 1) assert.equal((await limiter.consume(clientSite, '192.0.2.2', networkId)).allowed, true);
      for (let attempt = 0; attempt < 10; attempt += 1) assert.deepEqual(await limiter.consume(clientSite, '192.0.2.2', networkId), { allowed: false, retryAfterSeconds: 5 });
      assert.deepEqual(await counts(clientSite), [3, 12]);
      assert.equal((await limiter.consume(clientSite, '192.0.2.3', networkId)).allowed, true, 'A different client has an independent partition.');
      now = 201_000;
      assert.deepEqual(await limiter.consume(clientSite, '192.0.2.2', networkId), { allowed: false, retryAfterSeconds: 4 });
      now = 204_999;
      assert.deepEqual(await limiter.consume(clientSite, '192.0.2.2', networkId), { allowed: false, retryAfterSeconds: 1 });
      now = 205_000;
      assert.deepEqual(await limiter.consume(clientSite, '192.0.2.2', networkId), { allowed: true, retryAfterSeconds: 0 });
    });

    await suite.test('two limiter instances share exact site capacity across real PostgreSQL sessions', async () => {
      const clock = { now: () => 300_000 };
      const limiters = [new PostgresPasswordAttemptLimiter(transaction, 7, 5_000, 100, 5_000, clock),
        new PostgresPasswordAttemptLimiter(transaction, 7, 5_000, 100, 5_000, clock)];
      backendIds.clear();
      const admissions = await race(Array.from({ length: 30 }, (_, index) => limiters[index % 2]!.consume(siteRace, `client-${index}`, networkId)));
      assert.ok(backendIds.size >= 2, 'Concurrency proof requires distinct server sessions, not one serialized client.');
      assert.equal(admissions.filter((admission) => admission.allowed).length, 7);
      assert.ok(admissions.filter((admission) => !admission.allowed).every((admission) => admission.retryAfterSeconds === 5));
      assert.deepEqual(await counts(siteRace), [...Array<number>(7).fill(1), 8]);
    });

    await suite.test('two limiter instances share exact client capacity and partition other Sites', async () => {
      const clock = { now: () => 400_000 };
      const limiters = [new PostgresPasswordAttemptLimiter(transaction, 100, 5_000, 4, 5_000, clock),
        new PostgresPasswordAttemptLimiter(transaction, 100, 5_000, 4, 5_000, clock)];
      backendIds.clear();
      const admissions = await race(Array.from({ length: 30 }, (_, index) => limiters[index % 2]!.consume(clientRace, '192.0.2.4', networkId)));
      assert.ok(backendIds.size >= 2);
      assert.equal(admissions.filter((admission) => admission.allowed).length, 4);
      assert.ok(admissions.filter((admission) => !admission.allowed).every((admission) => admission.retryAfterSeconds === 5));
      assert.deepEqual(await counts(clientRace), [5, 30]);
      assert.equal((await limiters[0]!.consume(site, '192.0.2.4', networkId)).allowed, true, 'The same client on a different Site must not inherit denial.');
    });

    await suite.test('schema ceiling retains rejection sentinel without overflow or reopening admission', async () => {
      const now = 500_000;
      await transaction({ networkId, siteId: capacitySite, authentication: true }, (client) => client.query(`INSERT INTO public.runtime_rate_limit_buckets
        (site_id, bucket_key, window_started_at, request_count) VALUES ($1::BIGINT, $2, $3::TIMESTAMPTZ, 99999)`, [capacitySite, digest('site'), new Date(now).toISOString()]));
      const limiter = new PostgresPasswordAttemptLimiter(transaction, 99_999, 5_000, 99_999, 5_000, { now: () => now });
      for (let attempt = 0; attempt < 5; attempt += 1) assert.deepEqual(await limiter.consume(capacitySite, 'capacity-client', networkId), { allowed: false, retryAfterSeconds: 5 });
      assert.deepEqual(await counts(capacitySite), [100_000]);
    });

    await suite.test('full client storage preserves active clients, denies new keys and recovers at expiry', async () => {
      let now = 1_000_000;
      await seedClients(storageSite, 4096, now, 'retained-client');
      const limiter = new PostgresPasswordAttemptLimiter(transaction, undefined, undefined, undefined, undefined, { now: () => now });
      assert.deepEqual(await limiter.consume(storageSite, 'new-client', networkId), { allowed: false, retryAfterSeconds: 300 });
      assert.equal(await rowCount(storageSite), 4097);
      for (let attempt = 0; attempt < 19; attempt++) assert.equal((await limiter.consume(storageSite, 'retained-client', networkId)).allowed, true);
      assert.deepEqual(await limiter.consume(storageSite, 'retained-client', networkId), { allowed: false, retryAfterSeconds: 300 });
      now -= 60_000;
      assert.equal((await limiter.consume(storageSite, 'retained-client', networkId)).allowed, false, 'Clock regression cannot delete or revive an active rejection.');
      assert.equal(await rowCount(storageSite), 4097);
      now = 1_299_999;
      assert.equal((await limiter.consume(storageSite, 'new-client', networkId)).allowed, false);
      now++;
      assert.equal((await limiter.consume(storageSite, 'new-client', networkId)).allowed, true);
      assert.equal(await rowCount(storageSite), 4034, 'One request deletes at most64 clients, then adds one.');
      assert.equal((await limiter.consume(storageSite, 'retained-client', networkId)).allowed, true);
    });

    await suite.test('concurrent PostgreSQL instances share the last storage slot without active eviction', async () => {
      const now = 2_000_000;
      const foreignRows = await rowCount(storageSite);
      await seedClients(cleanupSite, 4095, now);
      const limiters = [0, 1].map(() => new PostgresPasswordAttemptLimiter(transaction, undefined, undefined, undefined, undefined, { now: () => now }));
      backendIds.clear();
      const admissions = await race(Array.from({ length: 30 }, (_, index) => limiters[index % 2]!.consume(cleanupSite, `last-slot-${index}`, networkId)));
      assert.ok(backendIds.size >= 2);
      assert.equal(admissions.filter(admission => admission.allowed).length, 1);
      assert.equal(await rowCount(cleanupSite), 4097);
      assert.equal((await limiters[0]!.consume(cleanupSite, 'stored-0', networkId)).allowed, true);
      assert.equal(await rowCount(storageSite), foreignRows, 'Storage recovery remains independent across Sites.');
      const script = `
        import assert from 'node:assert/strict';
        assert.match(new URL(process.env.DATABASE_URL).pathname, /^\\/platform_acceptance_[a-f0-9]{32}$/u);
        const { withTransaction, closeDatabasePool } = await import(${JSON.stringify(new URL('../../database/pool.ts', import.meta.url).href)});
        const { PostgresPasswordAttemptLimiter } = await import(${JSON.stringify(new URL('./rate-limit.ts', import.meta.url).href)});
        const runner = (context, operation) => withTransaction(context, async client => {
          await client.query('SET LOCAL ROLE app_runtime'); return operation(client);
        });
        try {
          const limiter = new PostgresPasswordAttemptLimiter(runner, undefined, undefined, undefined, undefined, { now: () => ${now} });
          assert.deepEqual(await limiter.consume('${cleanupSite}', 'restart-new-client', '${networkId}'), { allowed: false, retryAfterSeconds: 300 });
          assert.equal((await limiter.consume('${cleanupSite}', 'stored-0', '${networkId}')).allowed, true);
          console.log(JSON.stringify({ pid: process.pid, preserved: true }));
        } finally { await closeDatabasePool(); }
      `;
      const child = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], {
        env: { ...process.env, DATABASE_URL: fixture.runtimeConnectionString }, timeout: 30_000, maxBuffer: 64 * 1024, windowsHide: true,
      });
      assert.equal(child.stderr, '');
      const restart = JSON.parse(child.stdout);
      assert.notEqual(restart.pid, process.pid); assert.equal(restart.preserved, true);
      assert.equal(await rowCount(cleanupSite), 4097, 'A fresh Node process must retain capacity and existing-client admission.');
    });

    await suite.test('legacy overflow drains in bounded batches while existing keys reset and indexed discovery stays bounded', async () => {
      let now = 3_000_000;
      await seedClients(legacySite, 20_000, now, 'legacy-retained');
      let cleanup: { sql: string; values: readonly unknown[] } | undefined;
      let capacity: { sql: string; values: readonly unknown[] } | undefined;
      const observe = async <T,>(context: TransactionContext, operation: (client: PoolClient) => Promise<T>): Promise<T> => transaction(context, async client => {
        const original = client.query;
        client.query = function (this: PoolClient, sql: string, values: readonly unknown[]) {
          if (sql.includes('WITH candidates')) cleanup = { sql, values };
          if (sql.includes('AS available')) capacity = { sql, values };
          return (original as unknown as (sql: string, values: readonly unknown[]) => Promise<unknown>).call(this, sql, values);
        } as typeof client.query;
        try { return await operation(client); } finally { client.query = original; }
      });
      const limiter = new PostgresPasswordAttemptLimiter(observe, undefined, undefined, undefined, undefined, { now: () => now });
      assert.equal((await limiter.consume(legacySite, 'new-legacy-client', networkId)).allowed, false);
      assert.equal(await rowCount(legacySite), 20_001, 'Existing active overflow must be preserved.');
      assert.ok(cleanup && capacity);
      const activeCleanup = cleanup;
      const fullCapacity = capacity;
      now += 300_000;
      assert.equal((await limiter.consume(legacySite, 'legacy-retained', networkId)).allowed, true, 'An existing expired client resets in place even during legacy overflow.');
      assert.equal(await rowCount(legacySite), 19_937);
      assert.ok(cleanup);
      await fixture.owner.query('ANALYZE public.runtime_rate_limit_buckets');
      await transaction({ networkId, siteId: legacySite, authentication: true }, async client => {
        const explain = async (query: { sql: string; values: readonly unknown[] }) => {
          await client.query('SAVEPOINT retention_plan');
          const plan = (await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query.sql}`, query.values as unknown[])).rows[0]['QUERY PLAN'][0];
          await client.query('ROLLBACK TO SAVEPOINT retention_plan');
          await client.query('RELEASE SAVEPOINT retention_plan');
          return plan;
        };
        const activePlan = await explain(activeCleanup!);
        const capacityPlan = await explain(fullCapacity!);
        const plan = await explain(cleanup!);
        const nodes: Record<string, unknown>[] = [];
        const walk = (node: Record<string, unknown>) => { nodes.push(node); if (Array.isArray(node.Plans)) for (const child of node.Plans) walk(child); };
        walk(plan.Plan);
        assert.ok(nodes.some(node => node['Node Type'] === 'Tid Scan'), 'Deletion must target only selected tuple IDs, never scan the oversized table.');
        assert.ok(nodes.some(node => node['Node Type'] === 'Index Scan' && node['Index Name'] === 'runtime_rate_limit_buckets_pkey'));
        const candidatePage = nodes.find(node => node['Subplan Name'] === 'CTE candidates');
        const candidateRows = candidatePage?.['Actual Rows'];
        assert.ok(typeof candidateRows === 'number' && candidateRows > 0 && candidateRows <= 4097);
        const activeNodes: Record<string, unknown>[] = [];
        const collect = (node: Record<string, unknown>, result: Record<string, unknown>[]) => {
          result.push(node); if (Array.isArray(node.Plans)) for (const child of node.Plans) collect(child, result);
        };
        collect(activePlan.Plan, activeNodes);
        assert.equal(activeNodes.find(node => node['Subplan Name'] === 'CTE candidates')?.['Actual Rows'], 4097);
        const capacityNodes: Record<string, unknown>[] = [];
        collect(capacityPlan.Plan, capacityNodes);
        assert.ok(capacityNodes.some(node => node['Node Type'] === 'Limit' && node['Actual Rows'] === 4097));
        assert.ok(capacityNodes.some(node => node['Index Name'] === 'runtime_rate_limit_buckets_pkey'));
        assert.ok([...nodes, ...activeNodes, ...capacityNodes].every(node => node['Node Type'] !== 'Seq Scan'));
        assert.ok([plan, activePlan, capacityPlan].every(result => result['Execution Time'] < 250));
        assert.ok(nodes.every(node => !node['Temp Read Blocks'] && !node['Temp Written Blocks']));
        console.log(JSON.stringify({ retentionPlan: plan, activePlan, capacityPlan, fixtureRows: 19_937, role: 'app_runtime', rolledBack: true }));
      });
      assert.equal(await rowCount(legacySite), 19_937, 'EXPLAIN mutation must be rolled back.');
    });

    await suite.test('dependency failure rolls back cleanup, Site counters and client admission before retry', async () => {
      const now = 4_000_000;
      await seedClients(rollbackSite, 100, now - 300_000);
      const failing = async <T,>(context: TransactionContext, operation: (client: PoolClient) => Promise<T>): Promise<T> => transaction(context, async client => {
        await operation(client);
        throw new Error('owned retention failure');
      });
      await assert.rejects(new PostgresPasswordAttemptLimiter(failing, undefined, undefined, undefined, undefined, { now: () => now })
        .consume(rollbackSite, 'retry-client', networkId), /owned retention failure/u);
      assert.equal(await rowCount(rollbackSite), 100);
      assert.equal((await new PostgresPasswordAttemptLimiter(transaction, undefined, undefined, undefined, undefined, { now: () => now })
        .consume(rollbackSite, 'retry-client', networkId)).allowed, true);
      assert.equal(await rowCount(rollbackSite), 38);
    });

    await suite.test('FORCE RLS denies foreign Site and unauthenticated reads, inserts and upserts', async () => {
      const isRlsViolation = (error: unknown) => Boolean(error && typeof error === 'object' && 'code' in error && error.code === '42501');
      const insert = `INSERT INTO public.runtime_rate_limit_buckets (site_id, bucket_key, window_started_at, request_count)
        VALUES ($1::BIGINT, $2, NOW(), 1)`;
      for (const authority of [{ networkId, siteId: site, authentication: true }, { networkId, siteId: clientRace, authentication: false }]) {
        await transaction(authority, async (client) => {
          assert.equal((await client.query('SELECT site_id FROM public.runtime_rate_limit_buckets WHERE site_id=$1::BIGINT', [clientRace])).rowCount, 0);
          assert.equal((await client.query('UPDATE public.runtime_rate_limit_buckets SET request_count=request_count WHERE site_id=$1::BIGINT', [clientRace])).rowCount, 0);
          assert.equal((await client.query('DELETE FROM public.runtime_rate_limit_buckets WHERE site_id=$1::BIGINT', [clientRace])).rowCount, 0);
          for (const [index, sql] of [insert, `${insert} ON CONFLICT (site_id, bucket_key) DO UPDATE SET request_count=runtime_rate_limit_buckets.request_count+1`].entries()) {
            await client.query('SAVEPOINT denied_bucket');
            try {
              await assert.rejects(client.query(sql, [clientRace, index === 0 ? digest(`forbidden:${suffix}`) : digest('site')]), isRlsViolation);
            } finally {
              await client.query('ROLLBACK TO SAVEPOINT denied_bucket');
              await client.query('RELEASE SAVEPOINT denied_bucket');
            }
          }
        });
      }
      assert.deepEqual(await counts(clientRace), [5, 30], 'Rejected operations must not mutate foreign buckets; pooled authority must recover.');
    });
  } catch (error) {
    failures.push(error);
  } finally {
    try { await pool.end(); } catch (error) { failures.push(error); }
    try { await fixture.close(); } catch (error) { failures.push(error); }
  }
  if (poolFailure) failures.push(poolFailure);
  if (failures.length) throw new AggregateError(failures, 'Rate-limit PostgreSQL acceptance or cleanup failed.');
});
