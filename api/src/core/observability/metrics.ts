const MAX_OPERATION_SERIES = 256;

export type ApiRequestMetric = Readonly<{
  operationId: string;
  requests: number;
  failures: number;
  totalDurationMs: number;
  maxDurationMs: number;
  statuses: Readonly<Record<'2xx' | '3xx' | '4xx' | '5xx', number>>;
}>;

type MutableMetric = {
  requests: number;
  failures: number;
  totalDurationMs: number;
  maxDurationMs: number;
  statuses: Record<'2xx' | '3xx' | '4xx' | '5xx', number>;
};

type MetricsState = typeof globalThis & {
  platformApiRequestMetrics?: ApiRequestMetrics;
};

/**
 * Keeps only bounded, low-cardinality request diagnostics in process memory.
 * Values intentionally exclude URLs, tenant IDs, bodies, credentials, and errors.
 */
export class ApiRequestMetrics {
  readonly #metrics = new Map<string, MutableMetric>();

  record(operationId: string | undefined, status: number, durationMs: number): void {
    const key = operationId && operationId.length <= 120 ? operationId : 'unknown';
    let metric = this.#metrics.get(key);
    if (!metric) {
      if (this.#metrics.size >= MAX_OPERATION_SERIES) return;
      metric = {
        requests: 0,
        failures: 0,
        totalDurationMs: 0,
        maxDurationMs: 0,
        statuses: { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 },
      };
      this.#metrics.set(key, metric);
    }

    const boundedDuration = Number.isFinite(durationMs) ? Math.max(0, Math.min(durationMs, 60_000)) : 60_000;
    const className = status >= 500 ? '5xx' : status >= 400 ? '4xx' : status >= 300 ? '3xx' : '2xx';
    metric.requests += 1;
    metric.failures += status >= 500 ? 1 : 0;
    metric.totalDurationMs += boundedDuration;
    metric.maxDurationMs = Math.max(metric.maxDurationMs, boundedDuration);
    metric.statuses[className] += 1;
  }

  snapshot(): readonly ApiRequestMetric[] {
    return Object.freeze([...this.#metrics.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([operationId, metric]) => Object.freeze({
      operationId,
      requests: metric.requests,
      failures: metric.failures,
      totalDurationMs: metric.totalDurationMs,
      maxDurationMs: metric.maxDurationMs,
      statuses: Object.freeze({ ...metric.statuses }),
    })));
  }

  reset(): void {
    this.#metrics.clear();
  }
}

export function apiRequestMetrics(): ApiRequestMetrics {
  const state = globalThis as MetricsState;
  state.platformApiRequestMetrics ??= new ApiRequestMetrics();
  return state.platformApiRequestMetrics;
}
