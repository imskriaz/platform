import type { Writable } from 'node:stream';
import { RUNTIME_FAILURE_CODES, type RuntimeFailureCode } from '../platform/runtime-failure.ts';
import { isWorkerStartupFailureCode, type WorkerStartupFailureCode } from '../platform/worker-startup-failure.ts';

export type DiagnosticLevel = 'info' | 'warn' | 'error';
export const DIAGNOSTIC_EVENTS = Object.freeze([
  'request_completed', 'request_failed', 'request_rejected', 'readiness_failed',
  'runtime_started', 'runtime_stopped', 'runtime_start_failed', 'runtime_stop_failed',
  'runtime_stop_timeout', 'provider_unresponsive', 'worker_ready', 'worker_stopped',
  'worker_failed', 'worker_retry',
] as const);
export type DiagnosticEvent = typeof DIAGNOSTIC_EVENTS[number];
export type DiagnosticFields = Readonly<{ requestId?: string; operationId?: string; status?: number; durationMs?: number; failureCode?: RuntimeFailureCode; startupFailureCode?: WorkerStartupFailureCode }>;
export type DiagnosticRecord = Readonly<{ event: DiagnosticEvent; request_id?: string; operation_id?: string; status?: number; duration_ms?: number; failure_code?: RuntimeFailureCode; startup_failure_code?: WorkerStartupFailureCode }>;
export type DiagnosticSink = (level: DiagnosticLevel, record: DiagnosticRecord) => void | boolean;
export type DiagnosticConfiguration = Readonly<{ level: DiagnosticLevel | 'silent'; maxEventsPerSecond: number; maxBufferedBytes: number }>;
export type DiagnosticLogger = ReturnType<typeof createDiagnosticLogger>;
const levels = { info: 0, warn: 1, error: 2, silent: 3 };

function projectedRecord(event: DiagnosticEvent, fields: DiagnosticFields): DiagnosticRecord {
  let startupCode: unknown;
  try { startupCode = Object.getOwnPropertyDescriptor(fields, 'startupFailureCode')?.value; } catch { /* A malformed diagnostic loses its optional code. */ }
  return Object.freeze({ event,
    ...(typeof fields.requestId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(fields.requestId) ? { request_id: fields.requestId } : {}),
    ...(typeof fields.operationId === 'string' && /^[a-zA-Z][a-zA-Z0-9]{0,119}$/u.test(fields.operationId) ? { operation_id: fields.operationId } : {}),
    ...(RUNTIME_FAILURE_CODES.includes(fields.failureCode!) ? { failure_code: fields.failureCode } : {}),
    ...(event === 'worker_failed' && isWorkerStartupFailureCode(startupCode) ? { startup_failure_code: startupCode } : {}),
    ...(Number.isInteger(fields.status) && fields.status! >= 100 && fields.status! <= 599 ? { status: fields.status } : {}),
    ...(typeof fields.durationMs === 'number' && Number.isFinite(fields.durationMs) ? { duration_ms: Math.round(Math.max(0, Math.min(120_000, fields.durationMs))) } : {}),
  });
}

export function diagnosticConfiguration(environment: Readonly<NodeJS.ProcessEnv> = process.env): DiagnosticConfiguration {
  const level = environment.LOG_LEVEL ?? 'info';
  if (!['info', 'warn', 'error', 'silent'].includes(level)) throw new Error('LOG_LEVEL is invalid.');
  const integer = (name: string, fallback: number, maximum: number, minimum = 1) => {
    const raw = environment[name];
    if (raw !== undefined && !/^[1-9][0-9]{0,7}$/u.test(raw)) throw new Error(`${name} is invalid.`);
    const value = raw === undefined ? fallback : Number(raw);
    if (value < minimum || value > maximum) throw new Error(`${name} is outside its bounds.`);
    return value;
  };
  return Object.freeze({ level: level as DiagnosticConfiguration['level'],
    maxEventsPerSecond: integer('LOG_MAX_EVENTS_PER_SECOND', 256, 4096),
    maxBufferedBytes: integer('LOG_MAX_BUFFERED_BYTES', 65_536, 1_048_576, 1024) });
}

/** Project diagnostics before the sink; runtime inputs never become arbitrary log fields. */
export function createDiagnosticLogger(sink: DiagnosticSink, configuration = diagnosticConfiguration(), clock = performance.now.bind(performance)) {
  let written = 0; let dropped = 0; let sinkFailures = 0;
  let windowStarted = clock(); let count = 0;
  return Object.freeze({
    record(level: DiagnosticLevel, event: DiagnosticEvent, fields: DiagnosticFields = {}): void {
      if (!Object.hasOwn(levels, level) || !DIAGNOSTIC_EVENTS.includes(event) || levels[level] < levels[configuration.level]) return;
      const now = clock();
      if (now - windowStarted >= 1000) { windowStarted = now; count = 0; }
      if (count >= configuration.maxEventsPerSecond) { dropped += 1; return; }
      count += 1;
      const record = projectedRecord(event, fields);
      try { if (sink(level, record) === false) dropped += 1; else written += 1; }
      catch { sinkFailures += 1; dropped += 1; }
    },
    snapshot: () => Object.freeze({ written, dropped, sinkFailures }),
  });
}

/** No queue or retries: saturated/broken output loses diagnostics, never delays work. */
export function createNodeDiagnosticSink(stream: Pick<Writable, 'write' | 'on' | 'removeListener' | 'writableLength' | 'destroyed'> = process.stdout, configuration = diagnosticConfiguration()) {
  let dropped = 0; let failures = 0; let closed = false; let failed = false; let pending = 0;
  const onError = () => { failures += 1; failed = true; };
  const releaseListener = () => { if (closed && pending === 0) setImmediate(() => { if (pending === 0) stream.removeListener('error', onError); }); };
  stream.on('error', onError);
  const write: DiagnosticSink = (level, record) => {
    if (!Object.hasOwn(levels, level) || !DIAGNOSTIC_EVENTS.includes(record.event)) { dropped += 1; return false; }
    let startupCode: unknown;
    try { startupCode = Object.getOwnPropertyDescriptor(record, 'startup_failure_code')?.value; } catch { /* Keep sink input data-only. */ }
    const safe = projectedRecord(record.event, { requestId: record.request_id, operationId: record.operation_id, status: record.status, durationMs: record.duration_ms, failureCode: record.failure_code,
      ...(isWorkerStartupFailureCode(startupCode) ? { startupFailureCode: startupCode } : {}) });
    const payload = `${JSON.stringify({ level, ...safe })}\n`;
    if (closed || failed || stream.destroyed || stream.writableLength + Buffer.byteLength(payload) > configuration.maxBufferedBytes) {
      dropped += 1; return false;
    }
    pending += 1;
    try {
      stream.write(payload, () => { pending -= 1; releaseListener(); });
      return true;
    } catch { pending -= 1; failures += 1; dropped += 1; failed = true; releaseListener(); return false; }
  };
  return Object.freeze({ write, close: () => { if (!closed) { closed = true; releaseListener(); } },
    snapshot: () => Object.freeze({ dropped, failures }) });
}
