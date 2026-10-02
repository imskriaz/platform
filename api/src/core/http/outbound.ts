/**
 * Small, dependency-free outbound HTTP boundary for Core and extensions.
 *
 * The client deliberately fails fast when its bulkhead is full. A bounded
 * deadline, retries only for idempotent methods, and a consecutive-failure
 * circuit keep a failing dependency from consuming the monolith's resources.
 */
import { reportRuntimeFailure } from '../platform/runtime-failure.ts';

const RETRYABLE_STATUSES = new Set([408, 425, 429]);
const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_MAX_CONCURRENT = 16;
const DEFAULT_FAILURE_THRESHOLD = 5;
const DEFAULT_COOLDOWN_MS = 10_000;
export const OUTBOUND_SETTLEMENT_DEFAULT_MS = 1_000;

export type OutboundHttpClientOptions = Readonly<{
  timeoutMs?: number;
  maxRetries?: number;
  maxConcurrent?: number;
  failureThreshold?: number;
  cooldownMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (delayMs: number, signal: AbortSignal) => Promise<void>;
  now?: () => number;
  settlementGraceMs?: number;
  onUnresponsive?: () => void;
}>;

export type OutboundHttpSnapshot = Readonly<{
  active: number;
  maxConcurrent: number;
  consecutiveFailures: number;
  circuit: 'closed' | 'open' | 'half-open';
  openedAtMs: number | null;
  unresponsive: boolean;
}>;

export class OutboundBulkheadError extends Error {
  readonly code = 'OUTBOUND_BULKHEAD_FULL';
  constructor() {
    super('Outbound dependency capacity is temporarily exhausted');
    this.name = 'OutboundBulkheadError';
  }
}

export class OutboundCircuitOpenError extends Error {
  readonly code = 'OUTBOUND_CIRCUIT_OPEN';
  constructor() {
    super('Outbound dependency is temporarily unavailable');
    this.name = 'OutboundCircuitOpenError';
  }
}

export class OutboundTimeoutError extends Error {
  readonly code = 'OUTBOUND_TIMEOUT';
  constructor() {
    super('Outbound dependency request timed out');
    this.name = 'OutboundTimeoutError';
  }
}
export class OutboundUnresponsiveError extends Error {
  readonly code = 'OUTBOUND_UNRESPONSIVE';
  constructor() { super('Outbound dependency did not settle after cancellation'); this.name = 'OutboundUnresponsiveError'; }
}

function boundedInteger(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new TypeError('The outbound resource configuration is invalid.');
  return value;
}

function methodIsIdempotent(method: string): boolean {
  return new Set(['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']).has(method.toUpperCase());
}

function statusIsRetryable(status: number): boolean {
  return RETRYABLE_STATUSES.has(status) || status >= 500;
}

function sleepWithSignal(delayMs: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function combinedSignal(caller: AbortSignal | null | undefined, timeoutMs: number): { signal: AbortSignal; timedOut: () => boolean; cancel: () => void } {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const abortFromCaller = () => {
    if (timer) clearTimeout(timer);
    controller.abort(caller?.reason);
  };
  if (caller) {
    if (caller.aborted) controller.abort(caller.reason);
    else caller.addEventListener('abort', abortFromCaller, { once: true });
  }
  timer = setTimeout(() => {
    if (controller.signal.aborted) return;
    timedOut = true;
    controller.abort(new OutboundTimeoutError());
  }, timeoutMs);
  return {
    signal: controller.signal,
    timedOut: () => timedOut,
    cancel: () => {
      if (timer) clearTimeout(timer);
      caller?.removeEventListener('abort', abortFromCaller);
    },
  };
}

export class OutboundHttpClient {
  readonly #timeoutMs: number;
  readonly #maxRetries: number;
  readonly #maxConcurrent: number;
  readonly #failureThreshold: number;
  readonly #cooldownMs: number;
  readonly #fetch: typeof fetch;
  readonly #sleep: (delayMs: number, signal: AbortSignal) => Promise<void>;
  readonly #now: () => number;
  #active = 0;
  #consecutiveFailures = 0;
  #openedAtMs: number | null = null;
  #halfOpenProbe = false;
  #unresponsive = false;
  readonly #settlementGraceMs: number;
  readonly #onUnresponsive: () => void;

  constructor(options: OutboundHttpClientOptions = {}) {
    this.#timeoutMs = boundedInteger(options.timeoutMs, DEFAULT_TIMEOUT_MS, 50, 60_000);
    this.#maxRetries = boundedInteger(options.maxRetries, DEFAULT_MAX_RETRIES, 0, 5);
    this.#maxConcurrent = boundedInteger(options.maxConcurrent, DEFAULT_MAX_CONCURRENT, 1, 256);
    this.#failureThreshold = boundedInteger(options.failureThreshold, DEFAULT_FAILURE_THRESHOLD, 1, 100);
    this.#cooldownMs = boundedInteger(options.cooldownMs, DEFAULT_COOLDOWN_MS, 100, 300_000);
    this.#fetch = options.fetchImpl ?? fetch;
    this.#sleep = options.sleep ?? sleepWithSignal;
    this.#now = options.now ?? Date.now;
    this.#settlementGraceMs = boundedInteger(options.settlementGraceMs, OUTBOUND_SETTLEMENT_DEFAULT_MS, 50, 5_000);
    this.#onUnresponsive = options.onUnresponsive ?? (() => reportRuntimeFailure('outbound_request_unresponsive'));
  }

  snapshot(): OutboundHttpSnapshot {
    const circuit = this.#halfOpenProbe ? 'half-open' : (this.#openedAtMs === null ? 'closed' : 'open');
    return Object.freeze({
      active: this.#active,
      maxConcurrent: this.#maxConcurrent,
      consecutiveFailures: this.#consecutiveFailures,
      circuit,
      openedAtMs: this.#openedAtMs,
      unresponsive: this.#unresponsive,
    });
  }

  async request(url: string, init: RequestInit = {}): Promise<Response> {
    return this.#execute(url, init, async (response) => response);
  }

  /** A trusted bounded body reader shares the transport deadline and admission.
   * It must release its reader and observe the supplied cancellation signal.
   * An outer operation with its own deadline may await physical settlement;
   * HTTP cleanup grace still fails readiness for unresponsive provider work. */
  async requestBody<T>(url: string, init: RequestInit, consume: (response: Response, signal: AbortSignal) => Promise<T>, options: Readonly<{ waitForSettlement?: boolean }> = {}): Promise<T> {
    return this.#execute(url, init, consume, options.waitForSettlement === true);
  }

  async #execute<T>(url: string, init: RequestInit, consume: (response: Response, signal: AbortSignal) => Promise<T>, waitForSettlement = false): Promise<T> {
    init.signal?.throwIfAborted();
    if (this.#unresponsive) throw new OutboundUnresponsiveError();
    const method = (init.method ?? 'GET').toUpperCase();
    const halfOpenProbe = this.#assertCircuit();
    if (this.#active >= this.#maxConcurrent) throw new OutboundBulkheadError();
    if (halfOpenProbe) this.#halfOpenProbe = true;
    this.#active += 1;
    const lifetime = combinedSignal(init.signal, this.#timeoutMs);
    let grace: ReturnType<typeof setTimeout> | undefined;
    const abortReason = () => lifetime.timedOut() ? new OutboundTimeoutError() : lifetime.signal.reason ?? new Error('Outbound request cancelled');
    const work = this.#perform(url, { ...init, method }, lifetime.signal, this.#now() + this.#timeoutMs, consume, halfOpenProbe);
    return new Promise<T>((resolve, reject) => {
      const aborted = () => {
        if (grace) return;
        // Neither a public timeout nor a caller abort returns physical capacity
        // before the provider/body reader actually settles.
        grace = setTimeout(() => {
          if (!this.#unresponsive) {
            this.#unresponsive = true;
            try { this.#onUnresponsive(); } catch { /* the client remains unavailable */ }
          }
          if (!waitForSettlement) reject(abortReason());
        }, this.#settlementGraceMs);
      };
      lifetime.signal.addEventListener('abort', aborted, { once: true });
      if (lifetime.signal.aborted) aborted();
      const settled = () => {
        if (grace) clearTimeout(grace);
        lifetime.signal.removeEventListener('abort', aborted);
        lifetime.cancel(); this.#active -= 1;
        if (halfOpenProbe) this.#halfOpenProbe = false;
      };
      work.then((result) => {
        const error = lifetime.signal.aborted ? abortReason() : undefined;
        settled(); if (error) reject(error); else resolve(result);
      }, (error: unknown) => {
        const failure = lifetime.signal.aborted ? abortReason() : error;
        settled(); reject(failure);
      });
    });
  }

  async #perform<T>(url: string, init: RequestInit, signal: AbortSignal, deadline: number,
    consume: (response: Response, signal: AbortSignal) => Promise<T>, halfOpenProbe: boolean): Promise<T> {
    const idempotent = methodIsIdempotent(init.method ?? 'GET'); let attempt = 0;
    const assertDeadline = () => {
      signal.throwIfAborted();
      if (this.#now() >= deadline) throw new OutboundTimeoutError();
    };
    const backoff = async () => {
      const remaining = deadline - this.#now();
      const delay = 250 * (2 ** attempt);
      await this.#sleep(Math.min(delay, Math.max(1, remaining)), signal);
      signal.throwIfAborted();
      // A timer may fire fractionally early. Waiting out the entire remaining
      // budget cannot grant another attempt before the deadline timer runs.
      if (remaining <= delay) throw new OutboundTimeoutError();
      assertDeadline();
    };
    while (true) {
      assertDeadline();
      let response: Response;
      try { response = await this.#fetch(url, { ...init, signal }); }
      catch (error) {
        this.#recordFailure(halfOpenProbe);
        assertDeadline();
        if (!idempotent || attempt >= this.#maxRetries || this.#now() >= deadline || signal.aborted) throw error;
        await backoff(); attempt += 1; continue;
      }
      if (signal.aborted || this.#now() >= deadline) {
        try { await response.body?.cancel(); } catch { /* cancellation remains authoritative */ }
        assertDeadline();
      }
      const retryable = statusIsRetryable(response.status);
      if (retryable) {
        this.#recordFailure(halfOpenProbe);
        if (idempotent && attempt < this.#maxRetries && this.#now() < deadline) {
          await response.body?.cancel(); await backoff(); attempt += 1; continue;
        }
      }
      try {
        const result = await consume(response, signal); assertDeadline();
        if (!retryable && (!this.#halfOpenProbe || halfOpenProbe)) this.#recordSuccess();
        return result;
      } catch (error) {
        if (!retryable) this.#recordFailure(halfOpenProbe);
        if (response.body && !response.body.locked) {
          try { await response.body.cancel(); } catch { /* preserve the owning failure */ }
        }
        throw error;
      }
    }
  }

  #assertCircuit(): boolean {
    if (this.#halfOpenProbe) throw new OutboundCircuitOpenError();
    if (this.#openedAtMs === null) return false;
    if (this.#now() - this.#openedAtMs < this.#cooldownMs) throw new OutboundCircuitOpenError();
    return true;
  }

  #recordFailure(halfOpenProbe: boolean): void {
    this.#consecutiveFailures += 1;
    if (this.#consecutiveFailures >= this.#failureThreshold && (this.#openedAtMs === null || halfOpenProbe)) this.#openedAtMs = this.#now();
  }

  #recordSuccess(): void {
    this.#consecutiveFailures = 0;
    this.#openedAtMs = null;
  }
}
