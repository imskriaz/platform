/**
 * Small, dependency-free outbound HTTP boundary for Core and extensions.
 *
 * The client deliberately fails fast when its bulkhead is full. A bounded
 * deadline, retries only for idempotent methods, and a consecutive-failure
 * circuit keep a failing dependency from consuming the monolith's resources.
 */

const RETRYABLE_STATUSES = new Set([408, 425, 429]);
const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_MAX_CONCURRENT = 16;
const DEFAULT_FAILURE_THRESHOLD = 5;
const DEFAULT_COOLDOWN_MS = 10_000;

export type OutboundHttpClientOptions = Readonly<{
  timeoutMs?: number;
  maxRetries?: number;
  maxConcurrent?: number;
  failureThreshold?: number;
  cooldownMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (delayMs: number) => Promise<void>;
  now?: () => number;
}>;

export type OutboundHttpSnapshot = Readonly<{
  active: number;
  maxConcurrent: number;
  consecutiveFailures: number;
  circuit: 'closed' | 'open' | 'half-open';
  openedAtMs: number | null;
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

function boundedInteger(value: number | undefined, fallback: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value as number)));
}

function methodIsIdempotent(method: string): boolean {
  return new Set(['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE']).has(method.toUpperCase());
}

function statusIsRetryable(status: number): boolean {
  return RETRYABLE_STATUSES.has(status) || status >= 500;
}

function sleepWithSignal(delayMs: number, signal: AbortSignal | null, sleep: (ms: number) => Promise<void>): Promise<void> {
  if (signal?.aborted) return Promise.reject(signal.reason ?? new Error('aborted'));
  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      reject(signal?.reason ?? new Error('aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    sleep(delayMs).then(() => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, reject);
  });
}

function combinedSignal(caller: AbortSignal | null | undefined, timeoutMs: number): { signal: AbortSignal; timedOut: () => boolean; cancel: () => void } {
  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const abortFromCaller = () => controller.abort(caller?.reason);
  if (caller) {
    if (caller.aborted) controller.abort(caller.reason);
    else caller.addEventListener('abort', abortFromCaller, { once: true });
  }
  timer = setTimeout(() => {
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
  readonly #sleep: (delayMs: number) => Promise<void>;
  readonly #now: () => number;
  #active = 0;
  #consecutiveFailures = 0;
  #openedAtMs: number | null = null;
  #halfOpenProbe = false;

  constructor(options: OutboundHttpClientOptions = {}) {
    this.#timeoutMs = boundedInteger(options.timeoutMs, DEFAULT_TIMEOUT_MS, 50, 60_000);
    this.#maxRetries = boundedInteger(options.maxRetries, DEFAULT_MAX_RETRIES, 0, 5);
    this.#maxConcurrent = boundedInteger(options.maxConcurrent, DEFAULT_MAX_CONCURRENT, 1, 256);
    this.#failureThreshold = boundedInteger(options.failureThreshold, DEFAULT_FAILURE_THRESHOLD, 1, 100);
    this.#cooldownMs = boundedInteger(options.cooldownMs, DEFAULT_COOLDOWN_MS, 100, 300_000);
    this.#fetch = options.fetchImpl ?? fetch;
    this.#sleep = options.sleep ?? ((delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs)));
    this.#now = options.now ?? Date.now;
  }

  snapshot(): OutboundHttpSnapshot {
    const circuit = this.#openedAtMs === null ? 'closed' : (this.#halfOpenProbe ? 'half-open' : 'open');
    return Object.freeze({
      active: this.#active,
      maxConcurrent: this.#maxConcurrent,
      consecutiveFailures: this.#consecutiveFailures,
      circuit,
      openedAtMs: this.#openedAtMs,
    });
  }

  async request(url: string, init: RequestInit = {}): Promise<Response> {
    const method = (init.method ?? 'GET').toUpperCase();
    const idempotent = methodIsIdempotent(method);
    const halfOpenProbe = this.#assertCircuit();
    if (this.#active >= this.#maxConcurrent) throw new OutboundBulkheadError();
    if (halfOpenProbe) this.#halfOpenProbe = true;
    this.#active += 1;
    try {
      const deadline = this.#now() + this.#timeoutMs;
      let attempt = 0;
      let lastError: unknown;
      while (true) {
        const remainingMs = Math.max(1, deadline - this.#now());
        const combined = combinedSignal(init.signal, remainingMs);
        try {
          const response = await this.#fetch(url, { ...init, method, signal: combined.signal });
          combined.cancel();
          if (statusIsRetryable(response.status)) {
            this.#recordFailure();
            if (idempotent && attempt < this.#maxRetries && this.#now() < deadline) {
              await response.body?.cancel();
              await sleepWithSignal(Math.min(250 * (2 ** attempt), Math.max(1, deadline - this.#now())), init.signal ?? null, this.#sleep);
              attempt += 1;
              continue;
            }
          } else {
            this.#recordSuccess();
          }
          return response;
        } catch (error) {
          combined.cancel();
          lastError = error;
          const callerAborted = init.signal?.aborted;
          if (combined.timedOut() && !callerAborted) lastError = new OutboundTimeoutError();
          this.#recordFailure();
          if (!idempotent || attempt >= this.#maxRetries || this.#now() >= deadline || callerAborted) throw lastError;
          await sleepWithSignal(
            Math.min(250 * (2 ** attempt), Math.max(1, deadline - this.#now())),
            init.signal ?? null,
            this.#sleep,
          );
          attempt += 1;
        }
      }
    } finally {
      this.#active -= 1;
      if (this.#halfOpenProbe) this.#halfOpenProbe = false;
    }
  }

  #assertCircuit(): boolean {
    if (this.#openedAtMs === null) return false;
    if (this.#now() - this.#openedAtMs < this.#cooldownMs) throw new OutboundCircuitOpenError();
    if (this.#halfOpenProbe) throw new OutboundCircuitOpenError();
    return true;
  }

  #recordFailure(): void {
    this.#consecutiveFailures += 1;
    if (this.#consecutiveFailures >= this.#failureThreshold && this.#openedAtMs === null) this.#openedAtMs = this.#now();
  }

  #recordSuccess(): void {
    this.#consecutiveFailures = 0;
    this.#openedAtMs = null;
    this.#halfOpenProbe = false;
  }
}
