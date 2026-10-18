import assert from 'node:assert/strict';
import test from 'node:test';
import { Writable } from 'node:stream';
import { createDiagnosticLogger, createNodeDiagnosticSink, diagnosticConfiguration, type DiagnosticFields } from './logging.ts';
import { RUNTIME_FAILURE_CODES } from '../platform/runtime-failure.ts';
import { workerStartupFailureCode } from '../platform/worker-startup-failure.ts';

test('worker startup codes survive both projections while malformed and sensitive fields are discarded', async () => {
  const rows: string[] = [];
  const stream = new Writable({ write(chunk, _encoding, callback) { rows.push(String(chunk)); callback(); } });
  const sink = createNodeDiagnosticSink(stream);
  const logger = createDiagnosticLogger(sink.write);
  try {
    logger.record('error', 'worker_failed', { operationId: 'registerWorkerPlugins', durationMs: 123.4,
      startupFailureCode: workerStartupFailureCode(new Error('password', { cause: { code: '08006' } })) });
    logger.record('error', 'worker_failed', { startupFailureCode: 'private-token', error: new Error('secret') } as never);
    logger.record('info', 'worker_ready', { startupFailureCode: 'worker.exited' });
    sink.write('error', { event: 'worker_failed', startup_failure_code: 'worker.start_timeout', url: 'private' } as never);
    sink.write('error', { event: 'worker_failed', startup_failure_code: 'postgres.password' } as never);
    let getters = 0;
    logger.record('error', 'worker_failed', Object.defineProperty({}, 'startupFailureCode', { get() { getters++; throw new Error('private'); } }));
    sink.write('error', Object.defineProperty({ event: 'worker_failed' as const }, 'startup_failure_code', { get() { getters++; throw new Error('private'); } }));
    assert.equal(getters, 0);
    assert.deepEqual(rows.map((row) => JSON.parse(row)), [
      { level: 'error', event: 'worker_failed', operation_id: 'registerWorkerPlugins', startup_failure_code: 'postgres.08006', duration_ms: 123 },
      { level: 'error', event: 'worker_failed' }, { level: 'info', event: 'worker_ready' },
      { level: 'error', event: 'worker_failed', startup_failure_code: 'worker.start_timeout' },
      ...Array.from({ length: 3 }, () => ({ level: 'error', event: 'worker_failed' })),
    ]);
    assert.doesNotMatch(rows.join(''), /password|secret|private|url|stack/u);
    assert.ok(rows.every((row) => Buffer.byteLength(row) < 512));
  } finally { sink.close(); await new Promise<void>((resolve) => setImmediate(resolve)); stream.destroy(); }
});

test('fatal runtime diagnostics retain only declared failure codes through logger and sink projection', async () => {
  const rows: string[] = [];
  const stream = new Writable({ write(chunk, _encoding, callback) { rows.push(String(chunk)); callback(); } });
  const sink = createNodeDiagnosticSink(stream);
  const logger = createDiagnosticLogger(sink.write);
  try {
    for (const failureCode of RUNTIME_FAILURE_CODES) logger.record('error', 'provider_unresponsive', { failureCode });
    sink.write('error', { event: 'provider_unresponsive', failure_code: 'private-token', error: 'secret' } as never);
    assert.deepEqual(rows.map((row) => JSON.parse(row)), [
      ...RUNTIME_FAILURE_CODES.map((failure_code) => ({ level: 'error', event: 'provider_unresponsive', failure_code })),
      { level: 'error', event: 'provider_unresponsive' },
    ]);
    assert.doesNotMatch(rows.join(''), /private-token|secret/u);
  } finally {
    sink.close(); await new Promise<void>((resolve) => setImmediate(resolve)); stream.destroy();
  }
});

test('projects bounded identifiers and numbers without arbitrary fields or sensitive failures', () => {
  const records: unknown[] = [];
  const logger = createDiagnosticLogger((level, record) => { records.push({ level, ...record }); }, diagnosticConfiguration({}));
  logger.record('error', 'request_failed', { requestId: 'b9a370f7-402d-466a-8861-130d8a533840', operationId: 'getApiInfo', status: 503,
    durationMs: 1_000_000, error: new Error('secret-token'), url: '/users/personal@email.test', body: 'private' } as DiagnosticFields);
  logger.record('warn', 'worker_retry', { requestId: 'secret-token', operationId: '/users/private', durationMs: Number.POSITIVE_INFINITY, status: 600 });
  assert.deepEqual(records, [
    { level: 'error', event: 'request_failed', request_id: 'b9a370f7-402d-466a-8861-130d8a533840', operation_id: 'getApiInfo', status: 503, duration_ms: 120_000 },
    { level: 'warn', event: 'worker_retry' },
  ]);
});

test('diagnostic storms and throwing/full sinks never stop work, and rates recover', () => {
  let now = 0;
  let mode: 'fail' | 'full' | 'ok' = 'fail';
  const logger = createDiagnosticLogger(() => { if (mode === 'fail') throw new Error('protected storage failure'); return mode === 'ok'; },
    diagnosticConfiguration({ LOG_MAX_EVENTS_PER_SECOND: '2' }), () => now);
  logger.record('error', 'worker_failed');
  mode = 'full'; logger.record('warn', 'worker_retry');
  mode = 'ok'; logger.record('info', 'worker_ready');
  assert.deepEqual(logger.snapshot(), { written: 0, dropped: 3, sinkFailures: 1 });
  now = 1000; logger.record('info', 'worker_ready');
  assert.deepEqual(logger.snapshot(), { written: 1, dropped: 3, sinkFailures: 1 });
});

test('typed diagnostic configuration rejects malformed, missing bounds and unknown levels', () => {
  for (const environment of [{ LOG_LEVEL: 'debug' }, { LOG_MAX_EVENTS_PER_SECOND: '0' }, { LOG_MAX_EVENTS_PER_SECOND: '4097' },
    { LOG_MAX_BUFFERED_BYTES: '1023' }, { LOG_MAX_BUFFERED_BYTES: '1048577' }, { LOG_MAX_BUFFERED_BYTES: 'NaN' }]) {
    assert.throws(() => diagnosticConfiguration(environment));
  }
  let calls = 0;
  const logger = createDiagnosticLogger(() => { calls += 1; }, diagnosticConfiguration({ LOG_LEVEL: 'error' }));
  logger.record('info', 'worker_ready'); logger.record('error', 'worker_failed');
  assert.equal(calls, 1);
});

test('a saturated Node sink drops output without adding an unbounded queue and removes owned listeners', async () => {
  const callbacks: (() => void)[] = [];
  const stream = new Writable({ write(_chunk, _encoding, callback) { callbacks.push(callback); } });
  const before = stream.listenerCount('error');
  const sink = createNodeDiagnosticSink(stream, diagnosticConfiguration({ LOG_MAX_BUFFERED_BYTES: '1024' }));
  const logger = createDiagnosticLogger(sink.write, diagnosticConfiguration({ LOG_MAX_EVENTS_PER_SECOND: '4096' }));
  for (let index = 0; index < 100; index += 1) logger.record('info', 'request_completed', { requestId: 'b9a370f7-402d-466a-8861-130d8a533840' });
  assert.ok(stream.writableLength <= 1024);
  assert.ok(sink.snapshot().dropped > 0);
  sink.close(); sink.close();
  while (callbacks.length) callbacks.shift()!();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(stream.listenerCount('error'), before);
  stream.destroy();
});

test('asynchronous broken output remains safe and cannot leak raw diagnostic fields', async () => {
  const rows: string[] = [];
  const stream = new Writable({ write(chunk, _encoding, callback) { rows.push(String(chunk)); callback(new Error('protected disk failure')); } });
  const sink = createNodeDiagnosticSink(stream, diagnosticConfiguration({}));
  assert.equal(sink.write('warn', { event: 'worker_retry', body: 'private' } as never), true);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(sink.snapshot().failures, 1);
  assert.equal(sink.write('warn', { event: 'worker_retry' }), false);
  assert.doesNotMatch(rows.join(''), /private|protected/);
  sink.close();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(stream.listenerCount('error'), 0);
});
