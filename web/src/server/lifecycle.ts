export type RuntimeLifecycleOptions<T> = {
  initialize: (signal: AbortSignal) => Promise<T>;
  dispose: readonly (() => void | Promise<void>)[];
  timeoutMs: number;
  onTimeout: () => void;
};

/** Initialization settles before disposal, including a signal received during listen. */
export function createRuntimeLifecycle<T>(options: RuntimeLifecycleOptions<T>) {
  if (!Number.isSafeInteger(options.timeoutMs) || options.timeoutMs < 1 || options.timeoutMs > 120_000) throw new Error('Runtime shutdown timeout is invalid.');
  const controller = new AbortController();
  let initializing: Promise<T> | undefined;
  let starting: Promise<T> | undefined;
  let stopping: Promise<void> | undefined;
  const close = (): Promise<void> => {
    if (stopping) return stopping;
    controller.abort(new Error('Runtime is stopping.'));
    stopping = (async () => {
      let timeout: NodeJS.Timeout | undefined;
      const cleanup = async () => {
        await initializing?.catch(() => {});
        const errors: unknown[] = [];
        for (const dispose of [...options.dispose].reverse()) {
          try { await dispose(); } catch (error) { errors.push(error); }
        }
        if (errors.length) throw new AggregateError(errors, 'Runtime cleanup failed.');
      };
      const deadline = new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => {
          try { options.onTimeout(); } catch { /* deadline rejection still owns failure */ }
          reject(new Error('Runtime shutdown exceeded its deadline.'));
        }, options.timeoutMs);
      });
      try { await Promise.race([cleanup(), deadline]); }
      finally { clearTimeout(timeout); }
    })();
    return stopping;
  };
  const start = (): Promise<T> => {
    if (controller.signal.aborted) return Promise.reject(controller.signal.reason);
    if (starting) return starting;
    initializing = Promise.resolve().then(() => { controller.signal.throwIfAborted(); return options.initialize(controller.signal); }).then((value) => {
      controller.signal.throwIfAborted();
      return value;
    });
    starting = initializing.catch(async (error: unknown) => {
      try { await close(); } catch (cleanupError) {
        throw new AggregateError([error, cleanupError], 'Runtime initialization and cleanup failed.', { cause: cleanupError });
      }
      throw error;
    });
    return starting;
  };
  return Object.freeze({ start, close, signal: controller.signal });
}

type ShutdownSignals = { on(event: 'SIGINT' | 'SIGTERM', listener: () => void): unknown; removeListener(event: 'SIGINT' | 'SIGTERM', listener: () => void): unknown };
export function installRuntimeShutdownSignals(close: () => Promise<void>, onFailure: () => void, signals: ShutdownSignals = process): () => void {
  let stopping = false;
  const remove = () => { signals.removeListener('SIGINT', stop); signals.removeListener('SIGTERM', stop); };
  const stop = () => {
    if (stopping) return;
    stopping = true;
    void close().then(remove, () => { remove(); onFailure(); });
  };
  signals.on('SIGINT', stop); signals.on('SIGTERM', stop);
  return remove;
}
