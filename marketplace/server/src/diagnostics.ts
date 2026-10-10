const events = Object.freeze({
  request_failed: 'error',
  listener_failed: 'error',
  cleanup_failed: 'error',
  pool_failed: 'error',
  connection_failed: 'error',
  rollback_failed: 'error',
  query_timeout: 'error',
  startup_failed: 'error',
  shutdown_failed: 'error',
  runtime_started: 'info',
} as const);

export type MarketplaceDiagnosticEvent = keyof typeof events;
export type MarketplaceDiagnostics = (event: MarketplaceDiagnosticEvent) => undefined;
export type MarketplaceDiagnosticRecord = Readonly<{
  service: 'platform-marketplace';
  event: MarketplaceDiagnosticEvent;
  level: 'info' | 'error';
}>;

/** Callers also contain failures from explicitly supplied diagnostic ports. */
export function recordMarketplaceDiagnostic(diagnostics: MarketplaceDiagnostics, event: MarketplaceDiagnosticEvent): void {
  try {
    diagnostics(event);
  } catch { /* Failure reporting cannot interrupt cleanup or admission. */ }
}

/** Fixed records, at most 256 per second, with no queue or raw failure fields. */
export function createMarketplaceDiagnostics(
  sink: (record: MarketplaceDiagnosticRecord) => void | Promise<void> = (record) => {
    if (process.stderr.destroyed || !process.stderr.writable || process.stderr.writableNeedDrain) return;
    process.stderr.write(JSON.stringify(record) + '\n');
  },
): MarketplaceDiagnostics {
  let windowStart = Date.now();
  let count = 0;
  let pendingSinks = 0;
  return (event) => {
    try {
      if (!Object.hasOwn(events, event)) return;
      const now = Date.now();
      if (now - windowStart >= 1_000) { windowStart = now; count = 0; }
      if (count >= 256 || pendingSinks >= 16) return;
      count += 1;
      const pending = sink(Object.freeze({ service: 'platform-marketplace', event, level: events[event] }));
      if (pending) {
        pendingSinks += 1;
        void Promise.resolve(pending).then(() => { pendingSinks -= 1; }, () => { pendingSinks -= 1; });
      }
    } catch { /* Diagnostics never replace the owned operation or its cleanup. */ }
  };
}
