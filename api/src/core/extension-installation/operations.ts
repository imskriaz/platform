import { reportRuntimeFailure, runtimeFailed } from '../platform/runtime-failure.ts';
import type { InstallationResourceConfiguration } from './configuration.ts';
import { MarketplaceInstallBusyError, MarketplaceInstallationTimeoutError, MarketplaceInstallationUnresponsiveError } from './errors.ts';

export type InstallationOperation = Readonly<{ signal: AbortSignal; assertActive: () => void }>;
type Entry = { releaseId: string; promise: Promise<unknown> };

/** One owning admission map, no queue. Public deadlines never return physical
 * capacity while a file, provider or database operation is still executing. */
export class InstallationOperations {
  readonly #configuration: InstallationResourceConfiguration;
  readonly #onUnresponsive: () => void;
  readonly #now: () => number;
  readonly #inFlight = new Map<string, Entry>();
  #unresponsive = false;

  constructor(configuration: InstallationResourceConfiguration, options: Readonly<{ onUnresponsive?: () => void; now?: () => number }> = {}) {
    this.#configuration = configuration;
    this.#onUnresponsive = options.onUnresponsive ?? (() => reportRuntimeFailure('extension_installation_unresponsive'));
    this.#now = options.now ?? (() => performance.now());
  }

  snapshot(): Readonly<{ active: number; maxConcurrent: number; unresponsive: boolean }> {
    return Object.freeze({ active: this.#inFlight.size, maxConcurrent: this.#configuration.maxConcurrent, unresponsive: this.#unresponsive });
  }

  run<T>(family: 'plugin' | 'theme' | 'language', key: string, releaseId: string, execute: (operation: InstallationOperation) => Promise<T>): Promise<T> {
    if (this.#unresponsive || runtimeFailed()) return Promise.reject(new MarketplaceInstallationUnresponsiveError());
    const identity = `${family}:${key}`;
    const existing = this.#inFlight.get(identity);
    if (existing) return existing.releaseId === releaseId ? existing.promise as Promise<T> : Promise.reject(new MarketplaceInstallBusyError());
    if (this.#inFlight.size >= this.#configuration.maxConcurrent) return Promise.reject(new MarketplaceInstallBusyError());
    const controller = new AbortController();
    const timeout = new MarketplaceInstallationTimeoutError();
    const deadline = this.#now() + this.#configuration.timeoutMs;
    const operation: InstallationOperation = Object.freeze({ signal: controller.signal, assertActive: () => {
      if (this.#now() >= deadline && !controller.signal.aborted) controller.abort(timeout);
      controller.signal.throwIfAborted();
    } });
    let deadlineTimer: ReturnType<typeof setTimeout> | undefined;
    let graceTimer: ReturnType<typeof setTimeout> | undefined;
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((done, failed) => { resolve = done; reject = failed; });
    const entry: Entry = { releaseId, promise };
    this.#inFlight.set(identity, entry);
    const abort = () => {
      if (graceTimer) return;
      graceTimer = setTimeout(() => {
        if (!this.#unresponsive) {
          this.#unresponsive = true;
          try { this.#onUnresponsive(); } catch { /* admission remains closed */ }
        }
        reject(timeout);
      }, this.#configuration.settlementGraceMs);
    };
    controller.signal.addEventListener('abort', abort, { once: true });
    deadlineTimer = setTimeout(() => controller.abort(timeout), this.#configuration.timeoutMs);
    const work = Promise.resolve().then(() => { operation.assertActive(); return execute(operation); });
    const settled = () => {
      if (deadlineTimer) clearTimeout(deadlineTimer);
      if (graceTimer) clearTimeout(graceTimer);
      controller.signal.removeEventListener('abort', abort);
      if (this.#inFlight.get(identity) === entry) this.#inFlight.delete(identity);
    };
    work.then((value) => {
      let failure: unknown;
      try { operation.assertActive(); } catch (error) { failure = error; }
      settled(); if (failure) reject(failure); else resolve(value);
    }, (error: unknown) => {
      try { operation.assertActive(); } catch (failure) { error = failure; }
      settled(); reject(error);
    });
    return promise;
  }
}
