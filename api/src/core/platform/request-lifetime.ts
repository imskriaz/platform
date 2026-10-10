import { randomUUID } from 'node:crypto';
import type { DiagnosticLogger } from '../observability/logging.ts';
import { requestLifetimeConfiguration } from './request-configuration.ts';

export type RequestLifetime = Readonly<{
  requestId: string;
  signal: AbortSignal;
  deadlineAt: number;
  diagnostics?: Pick<DiagnosticLogger, 'record'>;
  assertActive(): void;
  expireAt(deadlineAt: number): void;
}>;

export class RequestExpiredError extends Error {}

/** The host owns this lifetime; credentials and actors never enter process state. */
export function createRequestLifetime(request: Request, options: {
  timeoutMs?: number; diagnostics?: Pick<DiagnosticLogger, 'record'>;
} = {}): RequestLifetime & { close(): void } {
  const timeoutMs = options.timeoutMs ?? requestLifetimeConfiguration().timeoutMs;
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000) throw new TypeError('Request timeout is invalid.');
  const controller = new AbortController();
  let deadlineAt = Date.now() + timeoutMs;
  const abort = () => controller.abort(request.signal.reason);
  if (request.signal.aborted) abort();
  else request.signal.addEventListener('abort', abort, { once: true });
  let timer = setTimeout(() => controller.abort(new RequestExpiredError('The request expired.')), timeoutMs);
  timer.unref();
  let closed = false;
  return Object.freeze({
    requestId: randomUUID(), signal: controller.signal, get deadlineAt() { return deadlineAt; },
    ...(options.diagnostics ? { diagnostics: options.diagnostics } : {}),
    assertActive() {
      if (closed || Date.now() >= deadlineAt) throw new RequestExpiredError('The request expired.');
      controller.signal.throwIfAborted();
    },
    expireAt(expiry: number) {
      if (!Number.isFinite(expiry)) throw new RequestExpiredError('The request expiry is invalid.');
      if (expiry >= deadlineAt) return;
      deadlineAt = expiry;
      clearTimeout(timer);
      if (closed || expiry <= Date.now()) controller.abort(new RequestExpiredError('The request expired.'));
      else {
        timer = setTimeout(() => controller.abort(new RequestExpiredError('The request expired.')), expiry - Date.now());
        timer.unref();
      }
    },
    close() {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      request.signal.removeEventListener('abort', abort);
      controller.abort(new RequestExpiredError('The request finished.'));
    },
  });
}

export type ResponseLifetimeOutcome = 'completed' | 'failed' | 'cancelled';

/** The body owns completion; cancellation never waits for an upstream provider. */
export function responseWithLifetime(response: Response, lifetime: RequestLifetime & { close(): void },
  onOutcome?: (outcome: ResponseLifetimeOutcome) => void): Response {
  let finished = false;
  let controller: ReadableStreamDefaultController<Uint8Array>;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const notify = (outcome: ResponseLifetimeOutcome) => {
    try { void Promise.resolve(onOutcome?.(outcome)).catch(() => {}); } catch { /* diagnostics cannot fail delivery */ }
  };
  const finish = (outcome: ResponseLifetimeOutcome, cancelUpstream = false, reason?: unknown) => {
    if (finished) return;
    finished = true;
    lifetime.signal.removeEventListener('abort', abort);
    if (cancelUpstream) void reader?.cancel(reason).catch(() => {});
    // Releasing rejects pending reads; a hanging provider cancel cannot hold this lock.
    reader?.releaseLock();
    reader = undefined;
    lifetime.close();
    notify(outcome);
  };
  const abortOutcome = (): ResponseLifetimeOutcome => lifetime.signal.reason instanceof RequestExpiredError
    || lifetime.signal.reason instanceof DOMException && lifetime.signal.reason.name === 'TimeoutError' ? 'failed' : 'cancelled';
  const abort = () => {
    if (finished) return;
    controller.error(lifetime.signal.reason);
    finish(abortOutcome(), true, lifetime.signal.reason);
  };
  if (!response.body) { finish(lifetime.signal.aborted ? abortOutcome() : 'completed'); return response; }
  try { reader = response.body.getReader(); }
  catch (error) { finish('failed'); throw error; }
  const body = new ReadableStream<Uint8Array>({
    start(value) {
      controller = value;
      lifetime.signal.addEventListener('abort', abort, { once: true });
      if (lifetime.signal.aborted) abort();
    },
    async pull(value) {
      if (finished) return;
      try {
        lifetime.assertActive();
        const chunk = await reader!.read();
        if (finished) return;
        lifetime.assertActive();
        if (chunk.done) { value.close(); finish('completed'); }
        else value.enqueue(chunk.value);
      } catch (error) {
        if (!finished) { value.error(error); finish('failed', true, error); }
      }
    },
    cancel(reason) {
      finish('cancelled', true, reason);
    },
  }, { highWaterMark: 0 });
  if (!finished) void reader!.closed.catch((error: unknown) => {
    if (!finished) { controller.error(error); finish('failed', true, error); }
  });
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
}
