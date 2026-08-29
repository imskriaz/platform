export type AdmissionSnapshot = {
  active: number;
  limit: number;
  draining: boolean;
};

export type DrainResult = AdmissionSnapshot & {
  drained: boolean;
};

export class AdmissionLimitError extends Error {}
export class AdmissionDrainingError extends Error {}
export class AdmissionCancelledError extends Error {}

export type AdmissionLease = {
  signal: AbortSignal;
  release(): void;
};

type ActiveLease = {
  controller: AbortController;
  release: () => void;
};

/**
 * Bounded process-local admission for work that must not outlive shutdown.
 * Database queues remain the durable authority; this controller only limits
 * active runtime work and propagates cancellation to its callers.
 */
export class AdmissionController {
  readonly #limit: number;
  readonly #active = new Map<number, ActiveLease>();
  readonly #waiters = new Set<() => void>();
  #draining = false;
  #nextId = 1;

  constructor(limit: number) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 10_000) throw new RangeError('Admission limit must be between 1 and 10000.');
    this.#limit = limit;
  }

  snapshot(): AdmissionSnapshot {
    return { active: this.#active.size, limit: this.#limit, draining: this.#draining };
  }

  admit(signal?: AbortSignal): AdmissionLease {
    if (this.#draining) throw new AdmissionDrainingError('The service is shutting down.');
    if (signal?.aborted) throw new AdmissionCancelledError('The request was cancelled.');
    if (this.#active.size >= this.#limit) throw new AdmissionLimitError('The service is busy.');

    const controller = new AbortController();
    const id = this.#nextId++;
    const release = () => {
      if (!this.#active.delete(id)) return;
      if (signal && onAbort) signal.removeEventListener('abort', onAbort);
      for (const wake of this.#waiters) wake();
    };
    const onAbort = () => controller.abort(signal?.reason);
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    this.#active.set(id, { controller, release });
    return Object.freeze({ signal: controller.signal, release });
  }

  async drain(timeoutMs = 10_000): Promise<DrainResult> {
    if (!Number.isInteger(timeoutMs) || timeoutMs < 0 || timeoutMs > 120_000) throw new RangeError('Drain timeout is out of bounds.');
    this.#draining = true;
    for (const active of this.#active.values()) active.controller.abort(new Error('Service shutdown requested.'));
    if (this.#active.size === 0) return { ...this.snapshot(), drained: true };

    const deadline = Date.now() + timeoutMs;
    while (this.#active.size > 0) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, remaining);
        this.#waiters.add(() => { clearTimeout(timer); resolve(); });
      });
    }
    return { ...this.snapshot(), drained: this.#active.size === 0 };
  }
}

