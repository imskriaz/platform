/**
 * Race an operation against a bounded timeout and always release the timer.
 *
 * Callers provide the error because delivery and administration paths expose
 * different public failure semantics while sharing the same timer lifecycle.
 */
export function withTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number,
  timeoutError: () => Error,
): Promise<T> {
  let timeout: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => reject(timeoutError()), timeoutMs);
    timeout.unref();
  });
  return Promise.race([operation, expired]).finally(() => {
    if (timeout) clearTimeout(timeout);
  });
}
