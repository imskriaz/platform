/** One timeout authority for the HTTP host and direct API dispatch. */
export function requestLifetimeConfiguration(environment: NodeJS.ProcessEnv = process.env): Readonly<{ timeoutMs: number }> {
  const raw = environment.WEB_REQUEST_TIMEOUT_MS;
  if (raw === undefined) return Object.freeze({ timeoutMs: 30_000 });
  if (!/^\d+$/u.test(raw)) throw new Error('WEB_REQUEST_TIMEOUT_MS must be an integer.');
  const timeoutMs = Number(raw);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120_000) {
    throw new Error('WEB_REQUEST_TIMEOUT_MS is out of range.');
  }
  return Object.freeze({ timeoutMs });
}
