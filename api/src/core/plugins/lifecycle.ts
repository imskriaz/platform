import type { ExtensionIdentity } from '@platform/extensions';

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_MIGRATIONS = 128;
const MIGRATION_ID = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$/u;

export type PluginLifecyclePhase = 'install' | 'activate' | 'deactivate' | 'upgrade' | 'uninstall';

export type PluginLifecycleContext = Readonly<{
  owner: string;
  version: string;
  previousVersion?: string;
  signal: AbortSignal;
}>;

export type PluginLifecycleCallback = (context: PluginLifecycleContext) => void | Promise<void>;
export type PluginMigration = Readonly<{ id: string; run: PluginLifecycleCallback }>;

export type PluginLifecycleRegistration = Readonly<{
  install?: PluginLifecycleCallback;
  activate?: PluginLifecycleCallback;
  deactivate?: PluginLifecycleCallback;
  upgrade?: PluginLifecycleCallback;
  uninstall?: PluginLifecycleCallback;
  migrations?: readonly PluginMigration[];
}>;

type OwnedRegistration = Readonly<{ owner: string; registration: PluginLifecycleRegistration }>;

/**
 * The sole lifecycle authority for compiled Plugins. Registrations are immutable,
 * owner-bound, and every callback is cancellation/timeout bounded.
 */
export class PluginLifecycleRegistry {
  readonly #registrations: ReadonlyMap<string, PluginLifecycleRegistration>;
  readonly #timeoutMs: number;

  constructor(
    manifests: readonly ExtensionIdentity[],
    registrations: readonly OwnedRegistration[] = [],
    timeoutMs = DEFAULT_TIMEOUT_MS,
  ) {
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 120_000) {
      throw new Error('Plugin lifecycle timeout must be between 100 and 120000 milliseconds.');
    }
    const known = new Set(manifests.map(({ key }) => key));
    const byOwner = new Map<string, PluginLifecycleRegistration>();
    for (const entry of registrations) {
      if (!entry || !known.has(entry.owner) || byOwner.has(entry.owner)) {
        throw new Error(`Plugin lifecycle owner ${JSON.stringify(entry?.owner)} is invalid or duplicated.`);
      }
      validateRegistration(entry.owner, entry.registration);
      byOwner.set(entry.owner, freezeRegistration(entry.registration));
    }
    this.#registrations = byOwner;
    this.#timeoutMs = timeoutMs;
  }

  owners(): readonly string[] { return Object.freeze([...this.#registrations.keys()]); }

  async run(
    phase: PluginLifecyclePhase,
    owner: string,
    version: string,
    options: Readonly<{ previousVersion?: string; signal?: AbortSignal }> = {},
  ): Promise<void> {
    const registration = this.#registrations.get(owner);
    if (!registration) return;
    const controller = new AbortController();
    if (options.signal) {
      if (options.signal.aborted) controller.abort();
      else options.signal.addEventListener('abort', () => controller.abort(), { once: true });
    }
    const signal = controller.signal;
    const context = Object.freeze({
      owner,
      version,
      ...(options.previousVersion === undefined ? {} : { previousVersion: options.previousVersion }),
      signal,
    });
    const callback = phase === 'install' ? registration.install
      : phase === 'activate' ? registration.activate
        : phase === 'deactivate' ? registration.deactivate
          : phase === 'upgrade' ? registration.upgrade : registration.uninstall;
    if (phase === 'upgrade') {
      for (const migration of registration.migrations ?? []) await bounded(migration.run, context, this.#timeoutMs, controller);
    }
    if (callback) await bounded(callback, context, this.#timeoutMs, controller);
  }
}

function validateRegistration(owner: string, registration: PluginLifecycleRegistration): void {
  if (!registration || typeof registration !== 'object' || Array.isArray(registration)) {
    throw new TypeError(`Plugin ${JSON.stringify(owner)} lifecycle registration is invalid.`);
  }
  for (const callback of [registration.install, registration.activate, registration.deactivate, registration.upgrade, registration.uninstall]) {
    if (callback !== undefined && typeof callback !== 'function') throw new TypeError(`Plugin ${JSON.stringify(owner)} lifecycle callback is invalid.`);
  }
  const migrations = registration.migrations ?? [];
  if (!Array.isArray(migrations) || migrations.length > MAX_MIGRATIONS) throw new Error(`Plugin ${JSON.stringify(owner)} has too many migrations.`);
  const ids = new Set<string>();
  for (const migration of migrations) {
    if (!migration || typeof migration.id !== 'string' || !MIGRATION_ID.test(migration.id)
      || ids.has(migration.id) || typeof migration.run !== 'function') {
      throw new Error(`Plugin ${JSON.stringify(owner)} has an invalid migration.`);
    }
    ids.add(migration.id);
  }
}

function freezeRegistration(registration: PluginLifecycleRegistration): PluginLifecycleRegistration {
  return Object.freeze({
    ...registration,
    ...(registration.migrations ? { migrations: Object.freeze(registration.migrations.map((migration) => Object.freeze({ ...migration }))) } : {}),
  });
}

async function bounded(
  callback: PluginLifecycleCallback,
  context: PluginLifecycleContext,
  timeoutMs: number,
  controller: AbortController,
): Promise<void> {
  if (context.signal.aborted) throw new PluginLifecycleError('cancelled');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve(callback(context)),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new PluginLifecycleError('timeout'));
        }, timeoutMs);
      }),
    ]);
  } catch (error) {
    if (error instanceof PluginLifecycleError) throw error;
    throw new PluginLifecycleError('callback_failed', { cause: error });
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export class PluginLifecycleError extends Error {
  readonly code: 'cancelled' | 'timeout' | 'callback_failed';
  constructor(code: 'cancelled' | 'timeout' | 'callback_failed', options?: ErrorOptions) {
    super(`Plugin lifecycle ${code.replace('_', ' ')}.`, options);
    this.code = code;
  }
}
