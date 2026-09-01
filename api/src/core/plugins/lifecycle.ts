import type { ExtensionIdentity } from '@platform/extensions';
import type { AdminScope } from '../admin-control/types.ts';
import { resolveEffectiveLifecycle, type LifecycleRow } from '../scoped-lifecycle/resolve.ts';
import type { LifecycleStateChange } from '../scoped-lifecycle/admin.ts';

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_MIGRATIONS = 128;
const MIGRATION_ID = /^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$/u;

export type PluginLifecyclePhase = 'install' | 'activate' | 'deactivate' | 'upgrade' | 'uninstall';

export type PluginLifecycleContext = Readonly<{
  owner: string;
  version: string;
  previousVersion?: string;
  scope?: AdminScope;
  migrationId?: string;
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

  migrationIds(owner: string): readonly string[] {
    return Object.freeze((this.#registrations.get(owner)?.migrations ?? []).map(({ id }) => id));
  }

  async run(
    phase: PluginLifecyclePhase,
    owner: string,
    version: string,
    options: Readonly<{
      previousVersion?: string;
      signal?: AbortSignal;
      scope?: AdminScope;
      appliedMigrationIds?: readonly string[];
      migrationApplied?: (id: string, order: number) => void | Promise<void>;
    }> = {},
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
      ...(options.scope === undefined ? {} : { scope: Object.freeze({ ...options.scope }) }),
      signal,
    });
    const callback = phase === 'install' ? registration.install
      : phase === 'activate' ? registration.activate
        : phase === 'deactivate' ? registration.deactivate
          : phase === 'upgrade' ? registration.upgrade : registration.uninstall;
    if (phase === 'install' || phase === 'upgrade') {
      const migrations = registration.migrations ?? [];
      const applied = options.appliedMigrationIds ?? [];
      if (applied.length > migrations.length
        || applied.some((id, index) => migrations[index]?.id !== id)) {
        throw new PluginLifecycleError('migration_ledger_conflict');
      }
      for (let index = applied.length; index < migrations.length; index += 1) {
        const migration = migrations[index]!;
        await bounded(migration.run, Object.freeze({ ...context, migrationId: migration.id }), this.#timeoutMs, controller);
        await options.migrationApplied?.(migration.id, index);
      }
    }
    if (callback) await bounded(callback, context, this.#timeoutMs, controller);
  }
}

/**
 * Coordinates scoped Plugin state changes with compiled lifecycle callbacks.
 * Dependency activations retain the dependency-first order produced by the
 * shared scoped lifecycle planner. A failed multi-Plugin transition is
 * compensated in reverse order before the repository transaction is aborted.
 */
export class PluginLifecycleStateCoordinator {
  readonly #manifests: ReadonlyMap<string, ExtensionIdentity>;
  readonly #lifecycle: PluginLifecycleRegistry;

  constructor(manifests: readonly ExtensionIdentity[], lifecycle: PluginLifecycleRegistry) {
    this.#manifests = new Map(manifests.map((manifest) => [manifest.key, manifest]));
    this.#lifecycle = lifecycle;
  }

  async run(changes: readonly LifecycleStateChange[], expectedRows: readonly LifecycleRow[]): Promise<() => Promise<void>> {
    let rows = [...expectedRows];
    const completed: Array<Readonly<{ phase: 'activate' | 'deactivate'; manifest: ExtensionIdentity; scope: AdminScope }>> = [];
    try {
      for (const change of changes) {
        const manifest = this.#manifests.get(change.key);
        if (!manifest) continue;
        const before = resolveEffectiveLifecycle(change.scope, rows, manifest, this.#manifests).state;
        rows = rowsAfterChange(rows, change);
        const after = resolveEffectiveLifecycle(change.scope, rows, manifest, this.#manifests).state;
        if (before === after) continue;
        const phase = after === 'enabled' ? 'activate' : 'deactivate';
        await this.#lifecycle.run(phase, manifest.key, manifest.version, { scope: change.scope });
        completed.push({ phase, manifest, scope: change.scope });
      }
    } catch (error) {
      await compensateTransitions(this.#lifecycle, completed);
      throw error;
    }
    return () => compensateTransitions(this.#lifecycle, completed);
  }
}

async function compensateTransitions(
  lifecycle: PluginLifecycleRegistry,
  completed: readonly Readonly<{ phase: 'activate' | 'deactivate'; manifest: ExtensionIdentity; scope: AdminScope }>[],
): Promise<void> {
  for (const transition of [...completed].reverse()) {
    try {
      await lifecycle.run(
        transition.phase === 'activate' ? 'deactivate' : 'activate',
        transition.manifest.key,
        transition.manifest.version,
        { scope: transition.scope },
      );
    } catch {
      // Preserve the state-write or original callback failure. Compensation is
      // bounded by the same lifecycle authority and the repository aborts.
    }
  }
}

function rowsAfterChange(rows: readonly LifecycleRow[], change: LifecycleStateChange): LifecycleRow[] {
  const retained = rows.filter((row) => !(row.key === change.key
    && row.networkId === (change.scope.networkId ?? null)
    && row.siteId === (change.scope.siteId ?? null)));
  if (change.desiredState === 'inherit') return retained;
  return [...retained, {
    key: change.key,
    networkId: change.scope.networkId ?? null,
    siteId: change.scope.siteId ?? null,
    status: change.desiredState,
  }];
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
    if (!migration || typeof migration.id !== 'string' || migration.id.length > 160 || !MIGRATION_ID.test(migration.id)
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
  readonly code: 'cancelled' | 'timeout' | 'callback_failed' | 'migration_ledger_conflict' | 'downgrade_not_supported' | 'uninstall_required';
  constructor(code: 'cancelled' | 'timeout' | 'callback_failed' | 'migration_ledger_conflict' | 'downgrade_not_supported' | 'uninstall_required', options?: ErrorOptions) {
    super(`Plugin lifecycle ${code.replace('_', ' ')}.`, options);
    this.code = code;
  }
}
