import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { createMarketplaceDiagnostics, recordMarketplaceDiagnostic, type MarketplaceDiagnosticRecord } from './diagnostics.ts';

test('publisher diagnostics allow only immutable fixed records and bound bursts without a queue', (context) => {
  let now = 1_000;
  context.mock.method(Date, 'now', () => now);
  const records: MarketplaceDiagnosticRecord[] = [];
  const record = createMarketplaceDiagnostics((value) => { records.push(value); });
  Reflect.apply(record, undefined, ['postgres://private:secret@host/account']);
  Reflect.apply(record, undefined, ['toString']);
  record('runtime_started');
  assert.deepEqual(records[0], { service: 'platform-marketplace', event: 'runtime_started', level: 'info' });
  assert.equal(Reflect.set(records[0]!, 'event', 'injected'), false);
  for (let index = 0; index < 300; index += 1) record('pool_failed');
  assert.equal(records.length, 256);
  now = 999;
  record('pool_failed');
  assert.equal(records.length, 256);
  now = 2_000;
  record('pool_failed');
  assert.equal(records.length, 257);
  assert.ok(records.every((value) => Object.keys(value).sort().join(',') === 'event,level,service'));
  assert.ok(!JSON.stringify(records).includes('secret'));
});

test('throwing and rejected sinks cannot escape failure reporting or prevent later records', async () => {
  let calls = 0;
  const record = createMarketplaceDiagnostics(() => {
    calls += 1;
    if (calls === 1) throw new Error('private sink failure');
    if (calls === 2) return Promise.reject(new Error('private asynchronous failure'));
  });
  assert.doesNotThrow(() => record('request_failed'));
  record('cleanup_failed');
  record('runtime_started');
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(calls, 3);
  assert.doesNotThrow(() => recordMarketplaceDiagnostic(() => { throw new Error('private port failure'); }, 'shutdown_failed'));
});

test('uncooperative asynchronous sinks have bounded admission and recover only after actual settlement', async (context) => {
  let now = 0;
  context.mock.method(Date, 'now', () => now);
  const pending: (() => void)[] = [];
  const record = createMarketplaceDiagnostics(() => new Promise<void>((resolve) => { pending.push(resolve); }));
  for (let index = 0; index < 1_000; index += 1) { now += 1_000; record('pool_failed'); }
  assert.equal(pending.length, 16);
  pending.shift()!();
  await Promise.resolve();
  record('pool_failed');
  assert.equal(pending.length, 16);
  for (const resolve of pending) resolve();
  await Promise.resolve();
});

test('default stderr diagnostics drop under backpressure instead of accumulating stream writes', () => {
  const moduleURL = new URL('./diagnostics.ts', import.meta.url).href;
  const environment = { ...process.env };
  delete environment.NODE_TEST_CONTEXT;
  // Stream instrumentation stays outside the node:test protocol process.
  const script = `
    import assert from 'node:assert/strict';
    const { createMarketplaceDiagnostics } = await import(${JSON.stringify(moduleURL)});
    const stream = process.stderr;
    const descriptor = Object.getOwnPropertyDescriptor(stream, 'writableNeedDrain');
    const originalWrite = stream.write;
    const writes = [];
    let blocked = true;
    try {
      Object.defineProperty(stream, 'writableNeedDrain', { configurable: true, get: () => blocked });
      stream.write = (value, encoding, callback) => {
        writes.push(value);
        const done = typeof encoding === 'function' ? encoding : callback;
        if (done) process.nextTick(done);
        return true;
      };
      const record = createMarketplaceDiagnostics();
      record('pool_failed');
      assert.equal(writes.length, 0);
      blocked = false;
      record('pool_failed');
      assert.equal(writes.length, 1);
      assert.deepEqual(JSON.parse(writes[0]), { service: 'platform-marketplace', event: 'pool_failed', level: 'error' });
    } finally {
      stream.write = originalWrite;
      if (descriptor) Object.defineProperty(stream, 'writableNeedDrain', descriptor);
      else delete stream.writableNeedDrain;
    }
  `;
  assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    timeout: 5_000, maxBuffer: 64 * 1_024, windowsHide: true, encoding: 'utf8', env: environment,
  }), '');
});
